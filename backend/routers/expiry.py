"""
BazarBondhu AI — Expiry Batches Router
======================================

Exposes batch-level expiration tracking and financial exposure analytics.
Strictly separates upcoming clearance candidates from already expired stock.
Never recommends selling expired goods.
"""

from datetime import date, timedelta
import uuid
from typing import Optional, List
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Outlet, Product, InventoryBatch, WastageRecord
from backend.security import verify_outlet_access
from backend.schemas.business import (
    ExpiryBatchesResponse,
    ExpiryBatchItem,
    ExpirySummary,
)

router = APIRouter(prefix="/api/v1/expiry", tags=["Business — Expiry & Spoilage"])


@router.get(
    "/batches",
    response_model=ExpiryBatchesResponse,
    summary="Outlet Expiry Batches",
    description="Lists batches approaching expiration within lookahead window and batches past expiration. Separates upcoming from expired."
)
def get_expiry_batches(
    days: int = Query(default=30, ge=1, le=365, description="Lookahead window in days"),
    reference_date: Optional[str] = Query(default=None, description="Reference date (YYYY-MM-DD); defaults to today"),
    status_filter: str = Query(default="all", description="Filter batches: 'all', 'upcoming', or 'expired'"),
    limit: int = Query(default=100, ge=1, le=500, description="Page limit for batch lists"),
    offset: int = Query(default=0, ge=0, description="Page offset"),
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> ExpiryBatchesResponse:
    """
    Audits perishable batch stock:
    - Calculates calendar days remaining or days elapsed since expiration.
    - Computes financial cost exposure = remaining_quantity * purchase_cost_per_unit.
    - Safely excludes zero-stock batches.
    - Cleanly separates upcoming clearance candidates from expired losses.
    """
    clean_outlet = outlet.outlet_id

    # 2. Parse Reference Date (defaults to today)
    try:
        ref_d = date.fromisoformat(reference_date.strip()) if reference_date else date.today()
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid reference_date format '{reference_date}'. Expected YYYY-MM-DD."
        )

    clean_status = status_filter.lower().strip()
    if clean_status not in ("all", "upcoming", "expired"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid status_filter '{status_filter}'. Must be one of ['all', 'upcoming', 'expired']."
        )

    threshold_d = ref_d + timedelta(days=days)

    # 3. Query Upcoming Batches (in stock, remaining > 0, expiry in [ref_d, threshold_d])
    upcoming_items: List[ExpiryBatchItem] = []
    total_upcoming_count = 0
    total_upcoming_cost_poisha = 0

    if clean_status in ("all", "upcoming"):
        q_upcoming = (
            select(
                InventoryBatch.batch_id,
                InventoryBatch.product_id,
                Product.product_name,
                Product.product_name_bn,
                Product.category,
                Product.unit,
                InventoryBatch.remaining_quantity,
                InventoryBatch.batch_received_date,
                InventoryBatch.expiry_date,
                InventoryBatch.purchase_cost_per_unit_poisha,
                InventoryBatch.selling_price_per_unit_poisha,
            )
            .join(Product, InventoryBatch.product_id == Product.product_id)
            .where(InventoryBatch.outlet_id == clean_outlet)
            .where(InventoryBatch.batch_status == "In stock")
            .where(InventoryBatch.remaining_quantity > 0)
            .where(InventoryBatch.expiry_date.isnot(None))
            .where(InventoryBatch.expiry_date >= ref_d)
            .where(InventoryBatch.expiry_date <= threshold_d)
            .order_by(InventoryBatch.expiry_date.asc())
        )
        all_upcoming = db.execute(q_upcoming).all()
        total_upcoming_count = len(all_upcoming)
        total_upcoming_cost_poisha = sum(
            r.remaining_quantity * r.purchase_cost_per_unit_poisha for r in all_upcoming
        )

        for r in all_upcoming[offset : offset + limit]:
            days_rem = (r.expiry_date - ref_d).days if r.expiry_date else 0
            unit_cost = r.purchase_cost_per_unit_poisha / 100.0
            exposure = (r.remaining_quantity * r.purchase_cost_per_unit_poisha) / 100.0
            upcoming_items.append(
                ExpiryBatchItem(
                    batch_id=r.batch_id,
                    product_id=r.product_id,
                    product_name=r.product_name,
                    product_name_bn=r.product_name_bn,
                    category=r.category,
                    unit=r.unit,
                    remaining_quantity=float(r.remaining_quantity),
                    batch_received_date=r.batch_received_date.isoformat() if r.batch_received_date else None,
                    expiry_date=r.expiry_date.isoformat() if r.expiry_date else "N/A",
                    days_remaining=days_rem,
                    unit_cost_bdt=round(unit_cost, 2),
                    selling_price_bdt=round(r.selling_price_per_unit_poisha / 100.0, 2) if r.selling_price_per_unit_poisha else None,
                    total_cost_exposure_bdt=round(exposure, 2),
                    status="upcoming",
                )
            )

    # 4. Query Expired Batches (remaining > 0, expiry < ref_d)
    expired_items: List[ExpiryBatchItem] = []
    total_expired_count = 0
    total_expired_cost_poisha = 0

    if clean_status in ("all", "expired"):
        q_expired = (
            select(
                InventoryBatch.batch_id,
                InventoryBatch.product_id,
                Product.product_name,
                Product.product_name_bn,
                Product.category,
                Product.unit,
                InventoryBatch.remaining_quantity,
                InventoryBatch.batch_received_date,
                InventoryBatch.expiry_date,
                InventoryBatch.purchase_cost_per_unit_poisha,
                InventoryBatch.selling_price_per_unit_poisha,
            )
            .join(Product, InventoryBatch.product_id == Product.product_id)
            .where(InventoryBatch.outlet_id == clean_outlet)
            .where(InventoryBatch.remaining_quantity > 0)
            .where(InventoryBatch.expiry_date.isnot(None))
            .where(InventoryBatch.expiry_date < ref_d)
            .order_by(InventoryBatch.expiry_date.desc())
        )
        all_expired = db.execute(q_expired).all()
        total_expired_count = len(all_expired)
        total_expired_cost_poisha = sum(
            r.remaining_quantity * r.purchase_cost_per_unit_poisha for r in all_expired
        )

        for r in all_expired[offset : offset + limit]:
            days_rem = (r.expiry_date - ref_d).days if r.expiry_date else 0
            unit_cost = r.purchase_cost_per_unit_poisha / 100.0
            exposure = (r.remaining_quantity * r.purchase_cost_per_unit_poisha) / 100.0
            expired_items.append(
                ExpiryBatchItem(
                    batch_id=r.batch_id,
                    product_id=r.product_id,
                    product_name=r.product_name,
                    product_name_bn=r.product_name_bn,
                    category=r.category,
                    unit=r.unit,
                    remaining_quantity=float(r.remaining_quantity),
                    batch_received_date=r.batch_received_date.isoformat() if r.batch_received_date else None,
                    expiry_date=r.expiry_date.isoformat() if r.expiry_date else "N/A",
                    days_remaining=days_rem,
                    unit_cost_bdt=round(unit_cost, 2),
                    selling_price_bdt=round(r.selling_price_per_unit_poisha / 100.0, 2) if r.selling_price_per_unit_poisha else None,
                    total_cost_exposure_bdt=round(exposure, 2),
                    status="expired",
                )
            )

    return ExpiryBatchesResponse(
        outlet_id=clean_outlet,
        outlet_name=outlet.outlet_name,
        reference_date=ref_d.isoformat(),
        window_days=days,
        summary=ExpirySummary(
            upcoming_batches_count=total_upcoming_count,
            upcoming_cost_exposure_bdt=round(total_upcoming_cost_poisha / 100.0, 2),
            expired_batches_count=total_expired_count,
            expired_cost_exposure_bdt=round(total_expired_cost_poisha / 100.0, 2),
        ),
        upcoming_batches=upcoming_items,
        expired_batches=expired_items,
    )


@router.post(
    "/batches/{batch_id}/quarantine",
    summary="Quarantine Expired Batch & Log Wastage",
    description="Quarantines an expired or expiring-today batch, zeroing sellable stock and recording wastage in SQLite.",
)
def quarantine_expired_batch(
    batch_id: str,
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
):
    batch = db.execute(
        select(InventoryBatch)
        .where(InventoryBatch.batch_id == batch_id.strip())
        .where(InventoryBatch.outlet_id == outlet.outlet_id)
    ).scalar_one_or_none()
    if not batch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch '{batch_id}' not found for outlet '{outlet.outlet_id}'.",
        )
    if batch.remaining_quantity <= 0:
        return {
            "success": True,
            "batch_id": batch.batch_id,
            "outlet_id": outlet.outlet_id,
            "wasted_quantity": 0,
            "batch_status": batch.batch_status,
        }

    wasted_qty = int(batch.remaining_quantity)
    unit_cost = int(batch.purchase_cost_per_unit_poisha)
    db.add(WastageRecord(
        wastage_id=f"WST-{uuid.uuid4().hex[:12].upper()}",
        outlet_id=outlet.outlet_id,
        product_id=batch.product_id,
        batch_id=batch.batch_id,
        wastage_date=date.today(),
        wasted_quantity=wasted_qty,
        wastage_reason="Expired stock quarantined",
        unit_cost_poisha=unit_cost,
        total_wastage_value_poisha=wasted_qty * unit_cost,
    ))
    batch.remaining_quantity = 0
    batch.batch_status = "Quarantined"
    db.commit()
    return {
        "success": True,
        "batch_id": batch.batch_id,
        "outlet_id": outlet.outlet_id,
        "wasted_quantity": wasted_qty,
        "wastage_value_bdt": round((wasted_qty * unit_cost) / 100.0, 2),
        "batch_status": batch.batch_status,
    }
