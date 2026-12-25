"""
Haalkhata — Authoritative Inventory & FEFO Sales Transaction Service
====================================================================

Provides single-source-of-truth SQLite persistence for:
- Product catalog listing, creation, and updates (`products` + `outlet_products`)
- Batch stock intake (`inventory_batches`)
- Atomic FEFO (First Expired, First Out) sales deduction with idempotency (`sales`)
"""

import uuid
import logging
from datetime import date, datetime, timezone
from typing import Optional, List, Dict, Tuple

from fastapi import HTTPException, status
from sqlalchemy import select, func, and_, or_
from sqlalchemy.orm import Session

from backend.models import Outlet, Product, OutletProduct, InventoryBatch, Sale
from backend.schemas.business import (
    InventoryBatchDetail,
    OutletInventoryItem,
    OutletInventoryResponse,
    ProductCreateRequest,
    ProductUpdateRequest,
    ProductWriteResponse,
    BatchCreateRequest,
    BatchWriteResponse,
    SaleCreateRequest,
    SaleBatchDeduction,
    SaleLineResult,
    SaleCreateResponse,
    SaleRecordItem,
    OutletSalesListResponse,
)

logger = logging.getLogger("bazarbondhu.inventory_service")


def _bdt_to_poisha(amount_bdt: float) -> int:
    return int(round(float(amount_bdt) * 100))


def _parse_iso_date(val: Optional[str], default: date) -> date:
    if not val or not val.strip():
        return default
    try:
        return date.fromisoformat(val.strip())
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid date format '{val}'. Expected YYYY-MM-DD.",
        )


def _load_batches_for_products(
    db: Session,
    outlet_id: str,
    product_ids: List[str],
    include_depleted: bool = False,
) -> Dict[str, List[InventoryBatchDetail]]:
    if not product_ids:
        return {}

    stmt = (
        select(InventoryBatch)
        .where(InventoryBatch.outlet_id == outlet_id)
        .where(InventoryBatch.product_id.in_(product_ids))
    )
    if not include_depleted:
        stmt = stmt.where(InventoryBatch.batch_status == "In stock").where(
            InventoryBatch.remaining_quantity > 0
        )
    stmt = stmt.order_by(InventoryBatch.expiry_date.asc(), InventoryBatch.batch_received_date.asc())

    grouped: Dict[str, List[InventoryBatchDetail]] = {}
    for b in db.execute(stmt).scalars().all():
        grouped.setdefault(b.product_id, []).append(
            InventoryBatchDetail(
                batch_id=b.batch_id,
                remaining_quantity=int(b.remaining_quantity),
                initial_quantity=int(b.initial_quantity),
                batch_received_date=b.batch_received_date.isoformat(),
                expiry_date=b.expiry_date.isoformat(),
                batch_status=b.batch_status,
                purchase_cost_per_unit_bdt=round(b.purchase_cost_per_unit_poisha / 100.0, 2),
                selling_price_per_unit_bdt=round(b.selling_price_per_unit_poisha / 100.0, 2),
            )
        )
    return grouped


def get_single_outlet_inventory_item(
    db: Session, outlet_id: str, product_id: str
) -> Optional[OutletInventoryItem]:
    row = db.execute(
        select(Product, OutletProduct)
        .join(
            OutletProduct,
            and_(
                OutletProduct.product_id == Product.product_id,
                OutletProduct.outlet_id == outlet_id,
            ),
        )
        .where(Product.product_id == product_id)
    ).first()
    if not row:
        return None
    prod, op = row
    batches_map = _load_batches_for_products(db, outlet_id, [product_id])
    prod_batches = batches_map.get(product_id, [])
    avail_qty = float(sum(b.remaining_quantity for b in prod_batches))
    nearest_exp = min((b.expiry_date for b in prod_batches), default=None)
    reorder_pt = int(op.reorder_point if op.reorder_point is not None else 5)
    return OutletInventoryItem(
        product_id=prod.product_id,
        product_name=prod.product_name,
        product_name_bn=prod.product_name_bn,
        category=prod.category,
        unit=prod.unit,
        available_quantity=avail_qty,
        active_batch_count=len(prod_batches),
        selling_price_bdt=round(op.selling_price_poisha / 100.0, 2),
        purchase_cost_bdt=round(op.purchase_cost_poisha / 100.0, 2),
        reorder_point=reorder_pt,
        minimum_stock_level=int(op.minimum_stock_level if op.minimum_stock_level is not None else 1),
        maximum_stock_level=int(op.maximum_stock_level if op.maximum_stock_level is not None else 50),
        is_low_stock=(avail_qty <= reorder_pt),
        nearest_expiry_date=nearest_exp,
        batches=prod_batches,
    )


def list_outlet_inventory(
    db: Session,
    outlet: Outlet,
    category: Optional[str] = None,
    search: Optional[str] = None,
    include_out_of_stock: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> OutletInventoryResponse:
    """
    Lists products for an outlet with exact SQLite batch stock totals,
    reorder thresholds, low-stock flags, and nested FEFO batches.
    """
    stock_subq = (
        select(
            InventoryBatch.product_id,
            func.coalesce(func.sum(InventoryBatch.remaining_quantity), 0).label("available_quantity"),
            func.count(InventoryBatch.batch_id).label("active_batch_count"),
            func.min(InventoryBatch.expiry_date).label("nearest_expiry_date"),
        )
        .where(InventoryBatch.outlet_id == outlet.outlet_id)
        .where(InventoryBatch.batch_status == "In stock")
        .where(InventoryBatch.remaining_quantity > 0)
        .group_by(InventoryBatch.product_id)
        .subquery()
    )

    stmt = (
        select(
            Product.product_id,
            Product.product_name,
            Product.product_name_bn,
            Product.category,
            Product.unit,
            func.coalesce(stock_subq.c.available_quantity, 0).label("available_quantity"),
            func.coalesce(stock_subq.c.active_batch_count, 0).label("active_batch_count"),
            stock_subq.c.nearest_expiry_date,
            OutletProduct.selling_price_poisha,
            OutletProduct.purchase_cost_poisha,
            OutletProduct.reorder_point,
            OutletProduct.minimum_stock_level,
            OutletProduct.maximum_stock_level,
            Product.average_selling_price_poisha,
            Product.average_cost_price_poisha,
        )
        .join(
            OutletProduct,
            and_(
                OutletProduct.product_id == Product.product_id,
                OutletProduct.outlet_id == outlet.outlet_id,
                OutletProduct.is_active == True,  # noqa: E712
            ),
        )
        .outerjoin(stock_subq, stock_subq.c.product_id == Product.product_id)
    )

    if not include_out_of_stock:
        stmt = stmt.where(func.coalesce(stock_subq.c.available_quantity, 0) > 0)

    if category and category.strip():
        stmt = stmt.where(Product.category == category.strip())

    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Product.product_name.ilike(term),
                Product.product_name_bn.ilike(term),
                Product.product_id.ilike(term),
            )
        )

    total_matching = db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one() or 0

    rows = db.execute(stmt.order_by(Product.product_id.asc()).offset(offset).limit(limit)).all()
    product_ids = [r.product_id for r in rows]
    batches_map = _load_batches_for_products(db, outlet.outlet_id, product_ids)

    items: List[OutletInventoryItem] = []
    for r in rows:
        sell_poisha = (
            r.selling_price_poisha
            if r.selling_price_poisha is not None
            else r.average_selling_price_poisha
        )
        cost_poisha = (
            r.purchase_cost_poisha
            if r.purchase_cost_poisha is not None
            else r.average_cost_price_poisha
        )
        avail_qty = float(r.available_quantity or 0)
        reorder_pt = int(r.reorder_point if r.reorder_point is not None else 5)
        items.append(
            OutletInventoryItem(
                product_id=r.product_id,
                product_name=r.product_name,
                product_name_bn=r.product_name_bn,
                category=r.category,
                unit=r.unit,
                available_quantity=avail_qty,
                active_batch_count=int(r.active_batch_count or 0),
                selling_price_bdt=round(sell_poisha / 100.0, 2) if sell_poisha is not None else None,
                purchase_cost_bdt=round(cost_poisha / 100.0, 2) if cost_poisha is not None else None,
                reorder_point=reorder_pt,
                minimum_stock_level=int(r.minimum_stock_level if r.minimum_stock_level is not None else 1),
                maximum_stock_level=int(r.maximum_stock_level if r.maximum_stock_level is not None else 50),
                is_low_stock=(avail_qty <= reorder_pt),
                nearest_expiry_date=(
                    r.nearest_expiry_date.isoformat() if r.nearest_expiry_date else None
                ),
                batches=batches_map.get(r.product_id, []),
            )
        )

    return OutletInventoryResponse(
        outlet_id=outlet.outlet_id,
        outlet_name=outlet.outlet_name,
        total_matching_products=total_matching,
        limit=limit,
        offset=offset,
        category_filter=category,
        items=items,
    )


def create_outlet_product(
    db: Session,
    outlet: Outlet,
    req: ProductCreateRequest,
) -> ProductWriteResponse:
    """
    Creates a new product (or links an existing catalog product by exact name/unit)
    to `outlet_products`, optionally creating an initial inventory batch.
    """
    clean_name = req.product_name.strip()
    clean_name_bn = req.product_name_bn.strip() if req.product_name_bn else clean_name
    clean_cat = req.category.strip()
    clean_unit = req.unit.strip()

    sell_poisha = _bdt_to_poisha(req.selling_price_bdt)
    cost_poisha = _bdt_to_poisha(req.purchase_cost_bdt)

    # Check if product already exists in global catalog by case-insensitive name + unit
    existing_prod = db.execute(
        select(Product)
        .where(func.lower(Product.product_name) == clean_name.lower())
        .where(func.lower(Product.unit) == clean_unit.lower())
        .limit(1)
    ).scalar_one_or_none()

    if existing_prod:
        product = existing_prod
        existing_link = db.execute(
            select(OutletProduct)
            .where(OutletProduct.outlet_id == outlet.outlet_id)
            .where(OutletProduct.product_id == product.product_id)
        ).scalar_one_or_none()
        if existing_link:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Product '{clean_name}' ({product.product_id}) is already registered at outlet '{outlet.outlet_id}'.",
            )
    else:
        product_id = f"PRD-USR-{uuid.uuid4().hex[:8].upper()}"
        product = Product(
            product_id=product_id,
            product_name=clean_name,
            product_name_bn=clean_name_bn,
            category=clean_cat,
            subcategory=clean_cat,
            brand="Local",
            unit=clean_unit,
            package_size=f"1 {clean_unit}",
            perishable_status="Perishable" if req.initial_expiry_date else "Non-perishable",
            typical_shelf_life_days=90,
            storage_type="Ambient",
            average_cost_price_poisha=cost_poisha,
            average_selling_price_poisha=sell_poisha,
            is_essential_item=False,
        )
        db.add(product)
        db.flush()

    op_id = f"OP-USR-{uuid.uuid4().hex[:10].upper()}"
    outlet_product = OutletProduct(
        outlet_product_id=op_id,
        outlet_id=outlet.outlet_id,
        product_id=product.product_id,
        selling_price_poisha=sell_poisha,
        purchase_cost_poisha=cost_poisha,
        minimum_stock_level=req.minimum_stock_level,
        maximum_stock_level=max(req.maximum_stock_level, req.reorder_point + 1),
        reorder_point=req.reorder_point,
        average_daily_demand=0.0,
        is_active=True,
    )
    db.add(outlet_product)
    db.flush()

    created_batch_id: Optional[str] = None
    if req.initial_quantity > 0:
        today = date.today()
        default_exp = today.replace(year=today.year + 1)
        exp_date = _parse_iso_date(req.initial_expiry_date, default_exp)
        created_batch_id = f"BAT-USR-{uuid.uuid4().hex[:10].upper()}"
        db.add(
            InventoryBatch(
                batch_id=created_batch_id,
                outlet_id=outlet.outlet_id,
                product_id=product.product_id,
                batch_received_date=today,
                manufacturing_date=today,
                expiry_date=exp_date,
                initial_quantity=req.initial_quantity,
                remaining_quantity=req.initial_quantity,
                purchase_cost_per_unit_poisha=cost_poisha,
                selling_price_per_unit_poisha=sell_poisha,
                storage_condition="Ambient",
                batch_status="In stock" if exp_date >= today else "Expired",
            )
        )

    db.commit()
    item = get_single_outlet_inventory_item(db, outlet.outlet_id, product.product_id)
    assert item is not None
    return ProductWriteResponse(
        success=True,
        outlet_id=outlet.outlet_id,
        product_id=product.product_id,
        outlet_product_id=op_id,
        batch_id=created_batch_id,
        item=item,
    )


def update_outlet_product(
    db: Session,
    outlet: Outlet,
    product_id: str,
    req: ProductUpdateRequest,
) -> ProductWriteResponse:
    row = db.execute(
        select(Product, OutletProduct)
        .join(
            OutletProduct,
            and_(
                OutletProduct.product_id == Product.product_id,
                OutletProduct.outlet_id == outlet.outlet_id,
            ),
        )
        .where(Product.product_id == product_id)
    ).first()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{product_id}' is not registered for outlet '{outlet.outlet_id}'.",
        )
    prod, op = row

    if req.selling_price_bdt is not None:
        op.selling_price_poisha = _bdt_to_poisha(req.selling_price_bdt)
    if req.purchase_cost_bdt is not None:
        op.purchase_cost_poisha = _bdt_to_poisha(req.purchase_cost_bdt)
    if req.reorder_point is not None:
        op.reorder_point = req.reorder_point
    if req.minimum_stock_level is not None:
        op.minimum_stock_level = req.minimum_stock_level
    if req.maximum_stock_level is not None:
        op.maximum_stock_level = req.maximum_stock_level

    # Only allow renaming user-created products so shared canonical catalog names remain intact
    if prod.product_id.startswith("PRD-USR-"):
        if req.product_name is not None:
            prod.product_name = req.product_name.strip()
        if req.product_name_bn is not None:
            prod.product_name_bn = req.product_name_bn.strip()
        if req.category is not None:
            prod.category = req.category.strip()
        if req.unit is not None:
            prod.unit = req.unit.strip()

    db.commit()
    item = get_single_outlet_inventory_item(db, outlet.outlet_id, product_id)
    assert item is not None
    return ProductWriteResponse(
        success=True,
        outlet_id=outlet.outlet_id,
        product_id=product_id,
        outlet_product_id=op.outlet_product_id,
        item=item,
    )


def create_inventory_batch(
    db: Session,
    outlet: Outlet,
    req: BatchCreateRequest,
) -> BatchWriteResponse:
    row = db.execute(
        select(Product, OutletProduct)
        .join(
            OutletProduct,
            and_(
                OutletProduct.product_id == Product.product_id,
                OutletProduct.outlet_id == outlet.outlet_id,
            ),
        )
        .where(Product.product_id == req.product_id.strip())
    ).first()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{req.product_id}' is not registered for outlet '{outlet.outlet_id}'.",
        )
    prod, op = row

    today = date.today()
    recv_date = _parse_iso_date(req.batch_received_date, today)
    exp_date = _parse_iso_date(req.expiry_date, today)
    if exp_date < recv_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Expiry date ({exp_date}) cannot be earlier than received date ({recv_date}).",
        )

    cost_poisha = (
        _bdt_to_poisha(req.purchase_cost_per_unit_bdt)
        if req.purchase_cost_per_unit_bdt is not None
        else op.purchase_cost_poisha
    )
    sell_poisha = (
        _bdt_to_poisha(req.selling_price_per_unit_bdt)
        if req.selling_price_per_unit_bdt is not None
        else op.selling_price_poisha
    )

    batch_id = f"BAT-USR-{uuid.uuid4().hex[:10].upper()}"
    batch_status = "In stock" if exp_date >= today else "Expired"
    batch = InventoryBatch(
        batch_id=batch_id,
        outlet_id=outlet.outlet_id,
        product_id=prod.product_id,
        batch_received_date=recv_date,
        manufacturing_date=recv_date,
        expiry_date=exp_date,
        initial_quantity=req.quantity,
        remaining_quantity=req.quantity,
        purchase_cost_per_unit_poisha=cost_poisha,
        selling_price_per_unit_poisha=sell_poisha,
        storage_condition=prod.storage_type or "Ambient",
        batch_status=batch_status,
    )
    db.add(batch)
    db.commit()

    updated_item = get_single_outlet_inventory_item(db, outlet.outlet_id, prod.product_id)
    new_avail = updated_item.available_quantity if updated_item else float(req.quantity)

    return BatchWriteResponse(
        success=True,
        outlet_id=outlet.outlet_id,
        product_id=prod.product_id,
        batch=InventoryBatchDetail(
            batch_id=batch.batch_id,
            remaining_quantity=batch.remaining_quantity,
            initial_quantity=batch.initial_quantity,
            batch_received_date=batch.batch_received_date.isoformat(),
            expiry_date=batch.expiry_date.isoformat(),
            batch_status=batch.batch_status,
            purchase_cost_per_unit_bdt=round(cost_poisha / 100.0, 2),
            selling_price_per_unit_bdt=round(sell_poisha / 100.0, 2),
        ),
        new_available_quantity=new_avail,
    )


def record_sale_transaction(
    db: Session,
    outlet: Outlet,
    req: SaleCreateRequest,
) -> SaleCreateResponse:
    """
    Atomically records a multi-line POS sale for `outlet`, deducting inventory
    across valid unexpired batches using strict FEFO (First Expired, First Out).
    """
    today = date.today()
    now_time = datetime.now(timezone.utc).strftime("%H:%M:%S")
    tx_id = (
        req.client_transaction_id.strip()[:32]
        if req.client_transaction_id and req.client_transaction_id.strip()
        else f"TX-USR-{uuid.uuid4().hex[:10].upper()}"
    )

    # 1. Idempotency replay check
    existing_sales = db.execute(
        select(Sale, Product.product_name)
        .join(Product, Product.product_id == Sale.product_id)
        .where(Sale.outlet_id == outlet.outlet_id)
        .where(Sale.transaction_id == tx_id)
        .order_by(Sale.sale_id.asc())
    ).all()

    if existing_sales:
        replay_items: List[SaleLineResult] = []
        total_poisha = 0
        total_units = 0
        for s_obj, prod_name in existing_sales:
            total_poisha += s_obj.total_sales_poisha
            total_units += s_obj.quantity_sold
            inv_item = get_single_outlet_inventory_item(db, outlet.outlet_id, s_obj.product_id)
            replay_items.append(
                SaleLineResult(
                    sale_id=s_obj.sale_id,
                    product_id=s_obj.product_id,
                    product_name=prod_name,
                    quantity_sold=s_obj.quantity_sold,
                    unit_selling_price_bdt=round(s_obj.unit_selling_price_poisha / 100.0, 2),
                    total_sales_bdt=round(s_obj.total_sales_poisha / 100.0, 2),
                    new_available_quantity=inv_item.available_quantity if inv_item else 0.0,
                    batch_deductions=[],
                )
            )
        first_sale = existing_sales[0][0]
        return SaleCreateResponse(
            success=True,
            idempotent_replay=True,
            transaction_id=tx_id,
            outlet_id=outlet.outlet_id,
            sale_date=first_sale.sale_date.isoformat(),
            payment_method=first_sale.payment_method,
            total_amount_bdt=round(total_poisha / 100.0, 2),
            total_units_sold=total_units,
            items=replay_items,
        )

    # 2. Validate & execute line items atomically (rollback all on any failure)
    line_results: List[SaleLineResult] = []
    grand_total_poisha = 0
    grand_total_units = 0

    try:
        # Aggregate check if same product appears multiple times in cart
        requested_by_prod: Dict[str, int] = {}
        for line in req.items:
            pid = line.product_id.strip()
            requested_by_prod[pid] = requested_by_prod.get(pid, 0) + line.quantity

        for line in req.items:
            pid = line.product_id.strip()
            row = db.execute(
                select(Product, OutletProduct)
                .join(
                    OutletProduct,
                    and_(
                        OutletProduct.product_id == Product.product_id,
                        OutletProduct.outlet_id == outlet.outlet_id,
                        OutletProduct.is_active == True,  # noqa: E712
                    ),
                )
                .where(Product.product_id == pid)
            ).first()

            if not row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Product '{pid}' does not belong to outlet '{outlet.outlet_id}'.",
                )
            prod, op = row

            # Query sellable unexpired batches in FEFO order
            sellable_batches = db.execute(
                select(InventoryBatch)
                .where(InventoryBatch.outlet_id == outlet.outlet_id)
                .where(InventoryBatch.product_id == pid)
                .where(InventoryBatch.batch_status == "In stock")
                .where(InventoryBatch.remaining_quantity > 0)
                .where(InventoryBatch.expiry_date >= today)
                .order_by(
                    InventoryBatch.expiry_date.asc(),
                    InventoryBatch.batch_received_date.asc(),
                    InventoryBatch.batch_id.asc(),
                )
            ).scalars().all()

            available_total = sum(int(b.remaining_quantity) for b in sellable_batches)
            if available_total < line.quantity:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Insufficient unexpired stock for '{prod.product_name}' ({pid}): "
                        f"requested {line.quantity} {prod.unit}, available {available_total} {prod.unit}."
                    ),
                )

            unit_sell_poisha = (
                _bdt_to_poisha(line.unit_selling_price_bdt)
                if line.unit_selling_price_bdt is not None
                else op.selling_price_poisha
            )
            discount_factor = 1.0 - (float(line.discount_percentage) / 100.0)

            remaining_to_deduct = line.quantity
            deductions: List[SaleBatchDeduction] = []
            primary_sale_id: Optional[str] = None
            line_total_poisha = 0

            for batch in sellable_batches:
                if remaining_to_deduct <= 0:
                    break
                take = min(int(batch.remaining_quantity), remaining_to_deduct)
                batch.remaining_quantity -= take
                if batch.remaining_quantity == 0:
                    batch.batch_status = "Depleted"

                sub_sales_poisha = int(round(take * unit_sell_poisha * discount_factor))
                sale_id = f"SALE-USR-{uuid.uuid4().hex[:10].upper()}"
                if primary_sale_id is None:
                    primary_sale_id = sale_id

                db.add(
                    Sale(
                        sale_id=sale_id,
                        transaction_id=tx_id,
                        outlet_id=outlet.outlet_id,
                        product_id=pid,
                        batch_id=batch.batch_id,
                        sale_date=today,
                        sale_time=now_time,
                        quantity_sold=take,
                        unit_selling_price_poisha=unit_sell_poisha,
                        unit_cost_price_poisha=batch.purchase_cost_per_unit_poisha,
                        discount_percentage=float(line.discount_percentage),
                        total_sales_poisha=sub_sales_poisha,
                        payment_method=req.payment_method.strip(),
                        customer_segment=req.customer_segment,
                    )
                )

                deductions.append(
                    SaleBatchDeduction(
                        batch_id=batch.batch_id,
                        deducted_quantity=take,
                        remaining_quantity=int(batch.remaining_quantity),
                        expiry_date=batch.expiry_date.isoformat(),
                    )
                )
                line_total_poisha += sub_sales_poisha
                remaining_to_deduct -= take

            db.flush()
            new_avail = float(sum(int(b.remaining_quantity) for b in sellable_batches))
            grand_total_poisha += line_total_poisha
            grand_total_units += line.quantity

            line_results.append(
                SaleLineResult(
                    sale_id=primary_sale_id or "",
                    product_id=pid,
                    product_name=prod.product_name,
                    quantity_sold=line.quantity,
                    unit_selling_price_bdt=round(unit_sell_poisha / 100.0, 2),
                    total_sales_bdt=round(line_total_poisha / 100.0, 2),
                    new_available_quantity=new_avail,
                    batch_deductions=deductions,
                )
            )

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        logger.error(f"Unexpected error recording sale for {outlet.outlet_id}: {exc}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to persist sale transaction.",
        )

    return SaleCreateResponse(
        success=True,
        idempotent_replay=False,
        transaction_id=tx_id,
        outlet_id=outlet.outlet_id,
        sale_date=today.isoformat(),
        payment_method=req.payment_method.strip(),
        total_amount_bdt=round(grand_total_poisha / 100.0, 2),
        total_units_sold=grand_total_units,
        items=line_results,
    )


def list_outlet_sales(
    db: Session,
    outlet: Outlet,
    limit: int = 50,
    offset: int = 0,
) -> OutletSalesListResponse:
    base = (
        select(Sale, Product.product_name, Product.product_name_bn)
        .join(Product, Product.product_id == Sale.product_id)
        .where(Sale.outlet_id == outlet.outlet_id)
    )
    total = db.execute(
        select(func.count(Sale.sale_id)).where(Sale.outlet_id == outlet.outlet_id)
    ).scalar_one() or 0

    rows = db.execute(
        base.order_by(Sale.sale_date.desc(), Sale.sale_id.desc()).offset(offset).limit(limit)
    ).all()

    items = [
        SaleRecordItem(
            sale_id=s.sale_id,
            transaction_id=s.transaction_id,
            product_id=s.product_id,
            product_name=pname,
            product_name_bn=pname_bn,
            batch_id=s.batch_id,
            sale_date=s.sale_date.isoformat(),
            sale_time=s.sale_time,
            quantity_sold=s.quantity_sold,
            unit_selling_price_bdt=round(s.unit_selling_price_poisha / 100.0, 2),
            total_sales_bdt=round(s.total_sales_poisha / 100.0, 2),
            payment_method=s.payment_method,
        )
        for s, pname, pname_bn in rows
    ]

    return OutletSalesListResponse(
        outlet_id=outlet.outlet_id,
        total_records=total,
        items=items,
    )
