"""
Haalkhata Phase 3 — Step 2.2B: Transactional Starter-Assortment Apply Service
=============================================================================

Implements deterministic Decimal-to-poisha conversion, strict Mode A SQLite
BEGIN IMMEDIATE transaction orchestration (plus opt-in Mode B SAVEPOINT for
in-process callers with an already-active write transaction), durable
user-bound idempotency, Policy A selling-price validation, catalog creation
(average_daily_demand = 0.0, stock = 0), optional confirmed batch receipt,
atomic Outlet.initial_budget_poisha persistence, and onboarding completion.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Callable, Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy import and_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.models import (
    InventoryBatch,
    Outlet,
    OutletProduct,
    Product,
    StarterAssortmentApplication,
    User,
)
from backend.schemas.cold_start import (
    AppliedProductSummary,
    StarterAssortmentApplyRequest,
    StarterAssortmentApplyResponse,
)
from backend.services.cold_start_snapshot import (
    assert_snapshot_not_expired,
    verify_recommendation_snapshot,
)


def bdt_to_poisha_exact(value: Any, field_name: str = "amount_bdt") -> int:
    """
    Deterministically convert a BDT monetary input (maximum 2 decimal places)
    into strictly positive integer poisha using decimal.Decimal.
    Rejects booleans, None, non-finite values (NaN/Inf), <= 0, and > 2 decimal places.
    """
    if value is None or isinstance(value, bool):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_name} must be a positive monetary value with at most 2 decimal places.",
        )

    raw_str = str(value).strip()
    if not raw_str:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_name} cannot be empty.",
        )

    # Reject >2 decimal digits on string inputs (including trailing zeros like '10.120')
    if isinstance(value, str) and "." in raw_str and not ("e" in raw_str.lower()):
        frac = raw_str.split(".", 1)[1]
        if len(frac) > 2:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field_name} supports at most 2 decimal places (poisha precision).",
            )

    try:
        dec = value if isinstance(value, Decimal) else Decimal(raw_str)
    except (InvalidOperation, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid decimal format for {field_name}: '{value}'.",
        ) from exc

    if not dec.is_finite():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_name} must be a finite numeric value.",
        )

    if dec <= Decimal("0"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_name} must be greater than 0 BDT.",
        )

    exp = dec.as_tuple().exponent
    if isinstance(exp, int) and exp < -2:
        scaled_check = dec * Decimal("100")
        if scaled_check != scaled_check.to_integral_value():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field_name} supports at most 2 decimal places (poisha precision).",
            )
        if isinstance(value, Decimal):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field_name} supports at most 2 decimal places (poisha precision).",
            )

    scaled = dec * Decimal("100")
    if scaled != scaled.to_integral_value():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_name} supports at most 2 decimal places (poisha precision).",
        )

    poisha = int(scaled.to_integral_value())
    if poisha <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field_name} must convert to at least 1 poisha.",
        )
    return poisha


def _parse_iso_date_strict(raw: Optional[str], default_val: date, field_name: str) -> date:
    if raw is None or not str(raw).strip():
        return default_val
    try:
        return date.fromisoformat(str(raw).strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid {field_name} '{raw}'. Expected YYYY-MM-DD.",
        ) from exc


def _replay_or_conflict(
    existing: StarterAssortmentApplication,
    *,
    current_user_id: str,
    request_hash: str,
) -> StarterAssortmentApplyResponse:
    """
    Verify user binding and request_hash on an existing idempotency record.
    Permits replay ONLY when existing.user_id == current_user_id AND hashes match.
    """
    if existing.user_id != current_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Idempotency key belongs to a different authorized user.",
        )
    if existing.request_hash != request_hash:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Idempotency key reused with a different request payload.",
        )
    if existing.status != "COMPLETED" or not existing.response_json:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Starter assortment application is already in progress or incomplete.",
        )
    payload = json.loads(existing.response_json)
    payload["idempotent_replay"] = True
    return StarterAssortmentApplyResponse(**payload)


def apply_starter_assortment(
    db: Session,
    outlet: Outlet,
    current_user: User,
    req: StarterAssortmentApplyRequest,
    *,
    allow_outer_transaction: bool = False,
    _before_commit_hook: Optional[Callable[[], None]] = None,
) -> StarterAssortmentApplyResponse:
    """
    Atomically validate snapshot & budget, enforce user-bound durable idempotency,
    persist OutletProduct catalog rows (average_daily_demand=0.0, stock=0), optionally
    create InventoryBatch rows only upon confirm_stock_received=True, persist
    Outlet.initial_budget_poisha, and complete user onboarding.
    """
    outlet_id = outlet.outlet_id
    user_id = current_user.id

    idem_key = req.idempotency_key.strip()
    if not idem_key or len(idem_key) > 64:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="idempotency_key must be a non-empty string up to 64 characters.",
        )

    if not req.budget_confirmed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Explicit budget_confirmed=true is required to apply starter assortment.",
        )

    raw_budget = (
        req.initial_product_budget_bdt
        if req.initial_product_budget_bdt is not None
        else (
            Decimal(outlet.initial_budget_poisha) / Decimal("100")
            if outlet.initial_budget_poisha is not None
            else None
        )
    )
    if raw_budget is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Confirmed initial_product_budget_bdt (> 0 BDT) is required.",
        )
    budget_poisha = bdt_to_poisha_exact(raw_budget, "initial_product_budget_bdt")

    # Phase 1 snapshot verification (HS256 signature + outlet/user binding; exp checked only if new apply)
    claims = verify_recommendation_snapshot(
        req.recommendation_token,
        expected_outlet_id=outlet_id,
        expected_user_id=user_id,
        verify_exp=False,
    )
    if int(claims["budget_poisha"]) != budget_poisha:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Confirmed budget ({budget_poisha} poisha) does not match snapshot "
                f"approved budget ({claims['budget_poisha']} poisha)."
            ),
        )

    snapshot_items: Dict[str, tuple[int, int]] = claims["items_map"]
    snapshot_id: str = str(claims["snapshot_id"])
    today = date.today()

    seen_pids = set()
    normalized_items: List[Dict[str, Any]] = []
    total_allocated_cost_poisha = 0

    for item in req.items:
        pid = item.product_id.strip()
        if pid in seen_pids:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Duplicate product_id '{pid}' in starter assortment apply request.",
            )
        seen_pids.add(pid)

        if pid not in snapshot_items:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Product '{pid}' is not present in the approved recommendation snapshot.",
            )
        approved_qty, approved_cost_poisha = snapshot_items[pid]
        if item.recommended_qty != approved_qty:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Modified recommended_qty for '{pid}': expected {approved_qty}, "
                    f"got {item.recommended_qty}."
                ),
            )

        if item.unit_cost_bdt is not None:
            parsed_cost = bdt_to_poisha_exact(item.unit_cost_bdt, f"items[{pid}].unit_cost_bdt")
            if parsed_cost != approved_cost_poisha:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=(
                        f"Modified unit_cost_bdt for '{pid}': expected "
                        f"{approved_cost_poisha / 100.0:.2f} BDT, got {parsed_cost / 100.0:.2f} BDT."
                    ),
                )

        sell_poisha_override: Optional[int] = (
            bdt_to_poisha_exact(item.selling_price_bdt, f"items[{pid}].selling_price_bdt")
            if item.selling_price_bdt is not None
            else None
        )

        if not req.confirm_stock_received and item.received_qty > 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"received_qty > 0 for '{pid}' requires confirm_stock_received=true "
                    f"(cannot fabricate inventory without physical receipt confirmation)."
                ),
            )

        recv_date: Optional[date] = None
        exp_date: Optional[date] = None
        if req.confirm_stock_received and item.received_qty > 0:
            recv_date = _parse_iso_date_strict(item.batch_received_date, today, "batch_received_date")
            if recv_date > today:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=(
                        f"batch_received_date ({recv_date.isoformat()}) for '{pid}' cannot be in the future "
                        f"(later than {today.isoformat()})."
                    ),
                )
            if item.expiry_date is not None and str(item.expiry_date).strip():
                exp_date = _parse_iso_date_strict(item.expiry_date, recv_date, "expiry_date")
                if exp_date < recv_date:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"expiry_date ({exp_date}) cannot be earlier than batch_received_date ({recv_date}).",
                    )

        total_allocated_cost_poisha += approved_qty * approved_cost_poisha
        normalized_items.append(
            {
                "product_id": pid,
                "recommended_qty": approved_qty,
                "unit_cost_poisha": approved_cost_poisha,
                "selling_price_poisha": sell_poisha_override,
                "received_qty": int(item.received_qty),
                "batch_received_date": recv_date.isoformat() if recv_date else None,
                "expiry_date": exp_date.isoformat() if exp_date else None,
            }
        )

    if total_allocated_cost_poisha > budget_poisha:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Total allocated cost ({total_allocated_cost_poisha} poisha) exceeds "
                f"confirmed budget ({budget_poisha} poisha)."
            ),
        )

    canonical_request = {
        "user_id": user_id,
        "outlet_id": outlet_id,
        "snapshot_id": snapshot_id,
        "budget_poisha": budget_poisha,
        "confirm_stock_received": bool(req.confirm_stock_received),
        "items": sorted(normalized_items, key=lambda x: x["product_id"]),
    }
    request_hash = hashlib.sha256(
        json.dumps(canonical_request, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()

    # Inspect transaction lifecycle: Mode A (strict HTTP endpoint) vs opt-in Mode B (caller outer DML)
    has_pending_orm = bool(db.new or db.dirty or db.deleted or db.in_nested_transaction())
    is_sqlite = db.bind is not None and db.bind.dialect.name == "sqlite"
    raw_driver_in_tx = False
    if not has_pending_orm and is_sqlite:
        raw_conn = getattr(db.connection().connection, "driver_connection", None)
        raw_driver_in_tx = bool(getattr(raw_conn, "in_transaction", False))

    use_mode_b = has_pending_orm or raw_driver_in_tx
    if use_mode_b and not allow_outer_transaction:
        raise RuntimeError(
            "Clean transaction boundary required: uncommitted writes detected prior to starter-assortment apply."
        )

    def _execute_core() -> StarterAssortmentApplyResponse:
        tx_outlet = db.execute(
            select(Outlet).where(Outlet.outlet_id == outlet_id).execution_options(populate_existing=True)
        ).scalar_one()
        tx_user = db.execute(
            select(User).where(User.id == user_id).execution_options(populate_existing=True)
        ).scalar_one()

        existing_app = db.execute(
            select(StarterAssortmentApplication)
            .where(
                StarterAssortmentApplication.outlet_id == outlet_id,
                StarterAssortmentApplication.idempotency_key == idem_key,
            )
            .execution_options(populate_existing=True)
        ).scalar_one_or_none()

        if existing_app is not None:
            return _replay_or_conflict(
                existing_app, current_user_id=user_id, request_hash=request_hash
            )

        # New application: enforce 24-hour snapshot expiry now
        assert_snapshot_not_expired(claims)

        # Guard duplicate application of the same snapshot with a different idempotency_key
        same_snap = db.execute(
            select(StarterAssortmentApplication).where(
                StarterAssortmentApplication.outlet_id == outlet_id,
                StarterAssortmentApplication.snapshot_id == snapshot_id,
            )
        ).scalar_one_or_none()
        if same_snap is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Recommendation snapshot '{snapshot_id}' has already been applied to outlet '{outlet_id}'.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        app_record = StarterAssortmentApplication(
            outlet_id=outlet_id,
            user_id=user_id,
            idempotency_key=idem_key,
            request_hash=request_hash,
            snapshot_id=snapshot_id,
            status="IN_PROGRESS",
            created_at=now_iso,
        )
        db.add(app_record)
        db.flush()

        # Verify catalog products and L6 safety constraints
        pid_list = [n["product_id"] for n in normalized_items]
        db_prods = {
            p.product_id: p
            for p in db.execute(select(Product).where(Product.product_id.in_(pid_list))).scalars().all()
        }
        missing_catalog = [pid for pid in pid_list if pid not in db_prods]
        if missing_catalog:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Catalog product(s) not found in database: {', '.join(missing_catalog)}",
            )

        existing_ops = {
            op.product_id: op
            for op in db.execute(
                select(OutletProduct).where(
                    OutletProduct.outlet_id == outlet_id,
                    OutletProduct.product_id.in_(pid_list),
                )
            ).scalars().all()
        }

        response_items: List[AppliedProductSummary] = []
        warnings: List[str] = []
        created_products_count = 0
        existing_skipped_count = 0
        created_batches_count = 0

        for entry in normalized_items:
            pid = entry["product_id"]
            prod = db_prods[pid]
            cost_poisha = int(entry["unit_cost_poisha"])

            if (prod.storage_type or "Ambient") == "Chilled" and not tx_outlet.has_refrigeration:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Chilled product '{pid}' ({prod.product_name}) cannot be applied without refrigeration.",
                )
            if (prod.perishable_status or "Non-perishable") == "Perishable":
                if prod.typical_shelf_life_days is None or prod.typical_shelf_life_days <= 2:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=(
                            f"Perishable product '{pid}' ({prod.product_name}) has shelf life <= 2 days "
                            f"and requires manual ordering rather than starter assortment application."
                        ),
                    )

            sell_poisha = (
                int(entry["selling_price_poisha"])
                if entry["selling_price_poisha"] is not None
                else int(prod.average_selling_price_poisha)
            )

            existing_op = existing_ops.get(pid)
            if existing_op is not None:
                op_id = existing_op.outlet_product_id
                existing_skipped_count += 1
                created_flag = False
                eff_cost = int(existing_op.purchase_cost_poisha)
                eff_sell = int(existing_op.selling_price_poisha)
                eff_avg_demand = float(existing_op.average_daily_demand or 0.0)
                if eff_cost != cost_poisha or (
                    entry["selling_price_poisha"] is not None and eff_sell != sell_poisha
                ):
                    warnings.append(
                        f"Existing catalog pricing preserved for '{prod.product_name}' "
                        f"(cost {eff_cost / 100.0:.2f} BDT, selling {eff_sell / 100.0:.2f} BDT)."
                    )
            else:
                if sell_poisha <= 0:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Selling price for '{pid}' must be greater than 0 poisha.",
                    )
                op_id = f"OP-USR-{uuid.uuid4().hex[:10].upper()}"
                rec_qty = int(entry["recommended_qty"])
                op_row = OutletProduct(
                    outlet_product_id=op_id,
                    outlet_id=outlet_id,
                    product_id=pid,
                    selling_price_poisha=sell_poisha,
                    purchase_cost_poisha=cost_poisha,
                    minimum_stock_level=1,
                    maximum_stock_level=max(rec_qty * 2, 10),
                    reorder_point=max(1, min(rec_qty // 2, 5)),
                    average_daily_demand=0.0,  # L8: never populate synthetic peer estimates here
                    is_active=True,
                )
                db.add(op_row)
                created_products_count += 1
                created_flag = True
                eff_cost = cost_poisha
                eff_sell = sell_poisha
                eff_avg_demand = 0.0

            if eff_sell <= 0:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Selling price for '{pid}' must be greater than 0 poisha.",
                )

            # Policy A (Approved): allow selling_price < purchase_cost with non-blocking warning
            if eff_sell < eff_cost:
                warnings.append(
                    f"Margin notice: selling price ({eff_sell / 100.0:.2f} BDT) for '{prod.product_name}' "
                    f"is below unit cost ({eff_cost / 100.0:.2f} BDT)."
                )

            batch_id_created: Optional[str] = None
            avail_stock = 0
            if req.confirm_stock_received and entry["received_qty"] > 0:
                recv_q = int(entry["received_qty"])
                recv_d = date.fromisoformat(entry["batch_received_date"])
                if entry["expiry_date"] is not None:
                    exp_d = date.fromisoformat(entry["expiry_date"])
                else:
                    shelf_d = int(prod.typical_shelf_life_days or 365)
                    exp_d = recv_d + timedelta(days=shelf_d)

                batch_id_created = f"BAT-USR-{uuid.uuid4().hex[:10].upper()}"
                db.add(
                    InventoryBatch(
                        batch_id=batch_id_created,
                        outlet_id=outlet_id,
                        product_id=pid,
                        batch_received_date=recv_d,
                        manufacturing_date=None,  # F1: store NULL when actual manufacturing date is unknown
                        expiry_date=exp_d,
                        initial_quantity=recv_q,
                        remaining_quantity=recv_q,
                        purchase_cost_per_unit_poisha=eff_cost,  # F2: consistent effective prices with OutletProduct
                        selling_price_per_unit_poisha=eff_sell,
                        storage_condition=prod.storage_type or "Ambient",
                        batch_status="In stock" if exp_d >= today else "Expired",
                    )
                )
                created_batches_count += 1
                avail_stock = recv_q if exp_d >= today else 0

            response_items.append(
                AppliedProductSummary(
                    product_id=pid,
                    outlet_product_id=op_id,
                    product_name=prod.product_name,
                    recommended_qty=int(entry["recommended_qty"]),
                    unit_cost_bdt=round(eff_cost / 100.0, 2),
                    selling_price_bdt=round(eff_sell / 100.0, 2),
                    purchase_cost_poisha=eff_cost,
                    selling_price_poisha=eff_sell,
                    average_daily_demand=eff_avg_demand,
                    available_stock=avail_stock,
                    batch_id=batch_id_created,
                    created_catalog_entry=created_flag,
                )
            )

        db.flush()

        # Persist confirmed budget & complete onboarding atomically
        tx_outlet.initial_budget_poisha = budget_poisha
        tx_user.onboarding_status = "completed"
        tx_user.onboarding_completed = True
        db.flush()

        if _before_commit_hook is not None:
            _before_commit_hook()

        response = StarterAssortmentApplyResponse(
            success=True,
            idempotent_replay=False,
            outlet_id=outlet_id,
            user_id=user_id,
            snapshot_id=snapshot_id,
            idempotency_key=idem_key,
            confirmed_initial_budget_bdt=round(budget_poisha / 100.0, 2),
            confirmed_initial_budget_poisha=budget_poisha,
            total_allocated_cost_bdt=round(total_allocated_cost_poisha / 100.0, 2),
            total_allocated_cost_poisha=total_allocated_cost_poisha,
            confirm_stock_received=bool(req.confirm_stock_received),
            created_products_count=created_products_count,
            existing_products_skipped_count=existing_skipped_count,
            created_batches_count=created_batches_count,
            onboarding_completed=True,
            onboarding_status="completed",
            warnings=warnings,
            items=response_items,
        )

        app_record.status = "COMPLETED"
        app_record.completed_at = datetime.now(timezone.utc).isoformat()
        app_record.response_json = response.model_dump_json()
        db.flush()
        return response

    if use_mode_b:
        # Mode B (opt-in caller outer transaction): SAVEPOINT isolates apply writes only;
        # caller retains ownership of pre-existing pending writes and outer commit/rollback.
        with db.begin_nested():
            return _execute_core()

    # Mode A (Production HTTP transaction boundary):
    # Cleanly close read-only auth autobegin before acquiring SQLite BEGIN IMMEDIATE lock.
    if db.in_transaction():
        db.rollback()
    if is_sqlite:
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")

    try:
        result = _execute_core()
        if result.idempotent_replay:
            db.rollback()
        else:
            db.commit()
        return result
    except IntegrityError as exc:
        db.rollback()
        # Race-condition fallback: check if another connection committed the same idempotency_key
        raced = db.execute(
            select(StarterAssortmentApplication).where(
                StarterAssortmentApplication.outlet_id == outlet_id,
                StarterAssortmentApplication.idempotency_key == idem_key,
            )
        ).scalar_one_or_none()
        if raced is not None:
            res = _replay_or_conflict(raced, current_user_id=user_id, request_hash=request_hash)
            db.rollback()
            return res
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Starter assortment application conflicted with an existing database constraint.",
        ) from exc
    except Exception:
        db.rollback()
        raise
