"""
Haalkhata — Live SQLite Demand Forecasting & Explainable Reorder Service
=========================================================================

Bridges live SQLite sales & inventory records with:
1. Trained ML Demand Forecaster (HistGradientBoostingRegressor 7d & 30d) when a product
   has sufficient historical sales depth in SQLite (>= 14 calendar days span AND >= 3
   non-zero sales days within the trailing 28-day window).
2. Transparent Statistical Fallback (Exponentially Weighted Moving Average / Rolling Mean)
   for newly added products or sparse/cold-start histories.
3. Explainable Business-Rule Reorder Calculator combining predicted demand, safety stock
   buffer, and current available SQLite stock.

Transparency Invariants:
- Trained ML outputs are labelled `ml_hgb` ("ML (HistGradientBoostingRegressor)").
- Statistical fallback outputs are labelled `statistical_fallback` ("Statistical Forecasting").
- Reorder quantities are labelled `business_rule` with exact numerical explanations.
- Never claims synthetic-data benchmark metrics represent real-world retail accuracy.
"""

import math
import logging
from datetime import date, timedelta
from typing import Optional, List, Dict, Any, Tuple

import numpy as np
import pandas as pd
from sqlalchemy import select, and_, func
from sqlalchemy.orm import Session

from backend.models import (
    Outlet,
    Product,
    OutletProduct,
    InventoryBatch,
    Sale,
    WastageRecord,
)
from backend.schemas.business import (
    ProductForecastItem,
    OutletForecastsResponse,
    ReorderRecommendationItem,
    ReorderRecommendationsResponse,
)
from ml.inference.feature_builder import SAFE_FEATURES

logger = logging.getLogger("bazarbondhu.forecasting_service")

# Eligibility thresholds for invoking trained ML model on live SQLite history
MIN_HISTORY_SPAN_DAYS = 14
MIN_NONZERO_SALES_DAYS_28D = 3


def _compute_calendar_features(origin: date) -> Dict[str, int]:
    dow = origin.weekday()
    dom = origin.day
    month = origin.month
    woy = origin.isocalendar()[1]
    is_wknd = 1 if dow in (4, 5) else 0
    is_m_start = 1 if dom <= 3 else 0
    is_m_end = 1 if dom >= 28 else 0

    # 2026–2027 approximate Bangladeshi holiday windows
    is_ram = 1 if (date(2026, 2, 18) <= origin <= date(2026, 3, 19) or date(2027, 2, 8) <= origin <= date(2027, 3, 9)) else 0
    is_eid1 = 1 if (date(2026, 3, 19) <= origin <= date(2026, 3, 23) or date(2027, 3, 10) <= origin <= date(2027, 3, 13)) else 0
    is_pb = 1 if (month == 4 and dom == 14) else 0
    is_eid2 = 1 if (date(2026, 5, 26) <= origin <= date(2026, 5, 31) or date(2027, 5, 16) <= origin <= date(2027, 5, 21)) else 0
    is_dp = 1 if (date(2026, 10, 20) <= origin <= date(2026, 10, 21) or date(2027, 10, 8) <= origin <= date(2027, 10, 10)) else 0

    return {
        "day_of_week": int(dow),
        "day_of_month": int(dom),
        "month": int(month),
        "week_of_year": int(woy),
        "is_weekend": int(is_wknd),
        "is_month_start": int(is_m_start),
        "is_month_end": int(is_m_end),
        "is_ramadan": int(is_ram),
        "is_eid_fitr": int(is_eid1),
        "is_eid_adha": int(is_eid2),
        "is_pohela_boishakh": int(is_pb),
        "is_durga_puja": int(is_dp),
    }


def _statistical_forecast(
    daily_sales_28d: np.ndarray,
    history_days: int,
    nonzero_days: int,
    catalog_avg_daily: Optional[float],
) -> Tuple[float, float, str]:
    """
    Transparent statistical demand forecast (Exponentially Weighted Moving Average
    with recent 7d/14d/28d blend) for products with sparse or short live history.
    Returns (forecast_7d, forecast_30d, explanation).
    """
    if nonzero_days > 0:
        # Use observed window up to 28 days (focus on active span >= 1 day)
        eff_days = max(1, min(28, history_days))
        recent_slice = daily_sales_28d[-eff_days:]
        # Exponential weights emphasizing recent sales days
        alpha = 0.25
        ewma = float(recent_slice[0])
        for val in recent_slice[1:]:
            ewma = alpha * float(val) + (1.0 - alpha) * ewma

        simple_mean = float(np.sum(recent_slice)) / float(eff_days)
        daily_rate = max(0.0, 0.6 * ewma + 0.4 * simple_mean)
        fc_7d = round(daily_rate * 7.0, 2)
        fc_30d = round(daily_rate * 30.0, 2)
        explanation = (
            f"Statistical EWMA/mean over {eff_days} observed day(s) "
            f"({nonzero_days} active sales day(s), avg {daily_rate:.2f}/day)."
        )
        return fc_7d, fc_30d, explanation

    if catalog_avg_daily and catalog_avg_daily > 0:
        daily_rate = float(catalog_avg_daily)
        fc_7d = round(daily_rate * 7.0, 2)
        fc_30d = round(daily_rate * 30.0, 2)
        explanation = (
            f"Statistical baseline from outlet catalog daily demand estimate "
            f"({daily_rate:.2f}/day); no recent SQLite sales recorded."
        )
        return fc_7d, fc_30d, explanation

    return (
        0.0,
        0.0,
        "No live SQLite sales history or catalog demand baseline available yet (forecast = 0).",
    )


def _build_sqlite_ml_feature_row(
    outlet: Outlet,
    prod: Product,
    op: OutletProduct,
    origin: date,
    daily_sales_28d: np.ndarray,
    batches: List[InventoryBatch],
    wastage_rows: List[WastageRecord],
) -> pd.DataFrame:
    """
    Constructs the exact 67 SAFE features from live SQLite records on `origin`.
    """
    # daily_sales_28d index 27 = origin, index 26 = origin-1d, ..., index 0 = origin-27d
    lag_1d = float(daily_sales_28d[27])
    lag_2d = float(daily_sales_28d[26])
    lag_3d = float(daily_sales_28d[25])
    lag_7d = float(daily_sales_28d[21])
    lag_14d = float(daily_sales_28d[14])
    lag_28d = float(daily_sales_28d[0])

    win_7 = daily_sales_28d[21:]
    win_14 = daily_sales_28d[14:]
    win_28 = daily_sales_28d

    sum_7d = float(np.sum(win_7))
    sum_14d = float(np.sum(win_14))
    sum_28d = float(np.sum(win_28))

    # Inventory metrics computed from active batches
    active_batches = [
        b for b in batches
        if b.batch_status == "In stock" and b.remaining_quantity > 0 and b.expiry_date >= origin
    ]
    cur_stock = sum(int(b.remaining_quantity) for b in active_batches)

    d7_start = origin - timedelta(days=6)
    d28_start = origin - timedelta(days=27)

    recv_7d = sum(int(b.initial_quantity) for b in batches if d7_start <= b.batch_received_date <= origin)
    recv_28d = sum(int(b.initial_quantity) for b in batches if d28_start <= b.batch_received_date <= origin)

    waste_7d = sum(int(w.wasted_quantity) for w in wastage_rows if d7_start <= w.wastage_date <= origin)
    waste_28d = sum(int(w.wasted_quantity) for w in wastage_rows if d28_start <= w.wastage_date <= origin)

    recv_dates = [b.batch_received_date for b in batches if b.batch_received_date <= origin]
    days_since_restock = (origin - max(recv_dates)).days if recv_dates else 999

    exp_7d = sum(int(b.remaining_quantity) for b in active_batches if 1 <= (b.expiry_date - origin).days <= 7)
    exp_30d_batches = [b for b in active_batches if 1 <= (b.expiry_date - origin).days <= 30]
    exp_30d = sum(int(b.remaining_quantity) for b in exp_30d_batches)
    nearest_exp_days = min(((b.expiry_date - origin).days for b in active_batches), default=999)

    cal = _compute_calendar_features(origin)

    feature_dict = {
        # Historical sales (19)
        "sales_lag_1d": np.float32(lag_1d),
        "sales_lag_2d": np.float32(lag_2d),
        "sales_lag_3d": np.float32(lag_3d),
        "sales_lag_7d": np.float32(lag_7d),
        "sales_lag_14d": np.float32(lag_14d),
        "sales_lag_28d": np.float32(lag_28d),
        "sales_sum_7d": np.float32(sum_7d),
        "sales_mean_7d": np.float32(sum_7d / 7.0),
        "sales_std_7d": np.float32(np.std(win_7)),
        "sales_sum_14d": np.float32(sum_14d),
        "sales_mean_14d": np.float32(sum_14d / 14.0),
        "sales_std_14d": np.float32(np.std(win_14)),
        "sales_sum_28d": np.float32(sum_28d),
        "sales_mean_28d": np.float32(sum_28d / 28.0),
        "sales_std_28d": np.float32(np.std(win_28)),
        "sales_max_7d": np.float32(np.max(win_7)),
        "sales_nonzero_days_7d": np.int64(np.sum(win_7 > 0)),
        "sales_max_28d": np.float32(np.max(win_28)),
        "sales_nonzero_days_28d": np.int64(np.sum(win_28 > 0)),
        # Inventory (14)
        "current_stock_quantity": np.int64(cur_stock),
        "stock_received_7d": np.int64(recv_7d),
        "stock_received_28d": np.int64(recv_28d),
        "stock_wastage_7d": np.int64(waste_7d),
        "stock_wastage_28d": np.int64(waste_28d),
        "days_since_last_restock": np.int64(days_since_restock),
        "stock_to_recent_sales_ratio": np.float32(cur_stock / (sum_7d + 1.0)),
        "reorder_point": np.int64(op.reorder_point if op.reorder_point is not None else 5),
        "minimum_stock_level": np.int64(op.minimum_stock_level if op.minimum_stock_level is not None else 1),
        "maximum_stock_level": np.int64(op.maximum_stock_level if op.maximum_stock_level is not None else 50),
        "stock_expiring_next_7d": np.int64(exp_7d),
        "stock_expiring_next_30d": np.int64(exp_30d),
        "nearest_expiry_days": np.int64(nearest_exp_days),
        "expiring_batch_count": np.int64(len(exp_30d_batches)),
        # Outlet (8)
        "outlet_type": str(outlet.outlet_type or "Grocery store"),
        "business_size": str(outlet.business_size or "Small"),
        "division": str(outlet.division or "Dhaka"),
        "district": str(outlet.district or "Dhaka"),
        "area_type": str(outlet.area_type or "Mixed-income urban neighbourhoods"),
        "inventory_capacity_sku": np.int64(outlet.inventory_capacity_sku or 200),
        "has_refrigeration": np.int64(int(bool(outlet.has_refrigeration))),
        "has_pos_system": np.int64(int(bool(outlet.has_pos_system))),
        # Product (9)
        "category": str(prod.category or "missing"),
        "subcategory": str(prod.subcategory or prod.category or "missing"),
        "brand": str(prod.brand or "Unbranded"),
        "unit": str(prod.unit or "piece"),
        "package_size": str(prod.package_size or "missing"),
        "perishable_status": str(prod.perishable_status or "Non-perishable"),
        "typical_shelf_life_days": np.int64(prod.typical_shelf_life_days or 90),
        "storage_type": str(prod.storage_type or "Ambient"),
        "is_essential_item": np.int64(int(bool(prod.is_essential_item))),
        # Pair pricing (2)
        "outlet_selling_price_bdt": np.float64(op.selling_price_poisha / 100.0),
        "outlet_purchase_cost_bdt": np.float64(op.purchase_cost_poisha / 100.0),
        # Calendar (12)
        "day_of_week": np.int64(cal["day_of_week"]),
        "day_of_month": np.int64(cal["day_of_month"]),
        "month": np.int64(cal["month"]),
        "week_of_year": np.int64(cal["week_of_year"]),
        "is_weekend": np.int64(cal["is_weekend"]),
        "is_month_start": np.int64(cal["is_month_start"]),
        "is_month_end": np.int64(cal["is_month_end"]),
        "is_ramadan": np.int64(cal["is_ramadan"]),
        "is_eid_fitr": np.int64(cal["is_eid_fitr"]),
        "is_eid_adha": np.int64(cal["is_eid_adha"]),
        "is_pohela_boishakh": np.int64(cal["is_pohela_boishakh"]),
        "is_durga_puja": np.int64(cal["is_durga_puja"]),
        # Promotion (3) — SQLite does not track promotions yet
        "promotion_active_at_origin": np.int64(0),
        "promotion_days_last_7d": np.int64(0),
        "promotion_days_last_28d": np.int64(0),
    }

    return pd.DataFrame([feature_dict], columns=SAFE_FEATURES)


def generate_outlet_forecasts(
    db: Session,
    outlet: Outlet,
    prediction_service: Optional[Any] = None,
    origin_date: Optional[date] = None,
    product_id: Optional[str] = None,
) -> OutletForecastsResponse:
    """
    Generates 7-day and 30-day demand forecasts for all active products in `outlet`
    (or a single `product_id`) using live SQLite history.
    """
    origin = origin_date or date.today()
    start_28d = origin - timedelta(days=27)

    # 1. Fetch registered active products for outlet
    op_stmt = (
        select(Product, OutletProduct)
        .join(
            OutletProduct,
            and_(
                OutletProduct.product_id == Product.product_id,
                OutletProduct.outlet_id == outlet.outlet_id,
                OutletProduct.is_active == True,  # noqa: E712
            ),
        )
    )
    if product_id:
        op_stmt = op_stmt.where(Product.product_id == product_id.strip())
    pairs = db.execute(op_stmt.order_by(Product.product_id.asc())).all()

    if product_id and not pairs:
        return OutletForecastsResponse(
            success=True,
            outlet_id=outlet.outlet_id,
            outlet_name=outlet.outlet_name,
            forecast_origin_date=origin.isoformat(),
            total_products=0,
            ml_predicted_count=0,
            statistical_fallback_count=0,
            items=[],
        )

    prod_ids = [p.product_id for p, _ in pairs]

    # 2. Fetch historical sales for trailing 28d + earliest sale date per product
    sales_rows = db.execute(
        select(Sale)
        .where(Sale.outlet_id == outlet.outlet_id)
        .where(Sale.product_id.in_(prod_ids))
        .where(Sale.sale_date >= start_28d)
        .where(Sale.sale_date <= origin)
    ).scalars().all()

    earliest_dates_rows = db.execute(
        select(Sale.product_id, func.min(Sale.sale_date))
        .where(Sale.outlet_id == outlet.outlet_id)
        .where(Sale.product_id.in_(prod_ids))
        .where(Sale.sale_date <= origin)
        .group_by(Sale.product_id)
    ).all()
    earliest_sale_map: Dict[str, date] = {r[0]: r[1] for r in earliest_dates_rows if r[1]}

    sales_by_prod_day: Dict[str, np.ndarray] = {
        pid: np.zeros(28, dtype=np.float32) for pid in prod_ids
    }
    for s in sales_rows:
        day_offset = (s.sale_date - start_28d).days
        if 0 <= day_offset < 28:
            sales_by_prod_day[s.product_id][day_offset] += float(s.quantity_sold)

    # 3. Fetch batches & wastage per product
    all_batches = db.execute(
        select(InventoryBatch)
        .where(InventoryBatch.outlet_id == outlet.outlet_id)
        .where(InventoryBatch.product_id.in_(prod_ids))
    ).scalars().all()
    batches_by_prod: Dict[str, List[InventoryBatch]] = {}
    for b in all_batches:
        batches_by_prod.setdefault(b.product_id, []).append(b)

    all_wastage = db.execute(
        select(WastageRecord)
        .where(WastageRecord.outlet_id == outlet.outlet_id)
        .where(WastageRecord.product_id.in_(prod_ids))
        .where(WastageRecord.wastage_date >= start_28d)
        .where(WastageRecord.wastage_date <= origin)
    ).scalars().all()
    wastage_by_prod: Dict[str, List[WastageRecord]] = {}
    for w in all_wastage:
        wastage_by_prod.setdefault(w.product_id, []).append(w)

    ml_count = 0
    stat_count = 0
    items: List[ProductForecastItem] = []

    ml_available = (
        prediction_service is not None
        and getattr(prediction_service, "model_7d", None) is not None
        and getattr(prediction_service, "model_30d", None) is not None
    )

    for prod, op in pairs:
        pid = prod.product_id
        daily_arr = sales_by_prod_day[pid]
        prod_batches = batches_by_prod.get(pid, [])
        prod_wastage = wastage_by_prod.get(pid, [])

        current_stock = float(
            sum(
                int(b.remaining_quantity)
                for b in prod_batches
                if b.batch_status == "In stock" and b.remaining_quantity > 0 and b.expiry_date >= origin
            )
        )

        earliest_d = earliest_sale_map.get(pid)
        history_span_days = ((origin - earliest_d).days + 1) if earliest_d else 0
        nonzero_days = int(np.sum(daily_arr > 0))
        observed_7d = float(np.sum(daily_arr[21:]))
        observed_28d = float(np.sum(daily_arr))

        # Check ML eligibility
        used_ml = False
        if ml_available and history_span_days >= MIN_HISTORY_SPAN_DAYS and nonzero_days >= MIN_NONZERO_SALES_DAYS_28D:
            try:
                feat_df = _build_sqlite_ml_feature_row(
                    outlet=outlet,
                    prod=prod,
                    op=op,
                    origin=origin,
                    daily_sales_28d=daily_arr,
                    batches=prod_batches,
                    wastage_rows=prod_wastage,
                )
                fc_7d = round(float(prediction_service.model_7d.predict(feat_df)[0]), 2)
                fc_30d = round(float(prediction_service.model_30d.predict(feat_df)[0]), 2)
                forecast_method = "ml_hgb"
                forecast_label = "ML (HistGradientBoostingRegressor)"
                explanation = (
                    f"Trained ML 7d/30d forecast built from live SQLite sales "
                    f"({observed_7d:.0f} sold last 7d, {observed_28d:.0f} sold last 28d across {nonzero_days} active days)."
                )
                ml_count += 1
                used_ml = True
            except Exception as ml_err:
                logger.warning(f"ML prediction failed for ({outlet.outlet_id}, {pid}), falling back to statistical: {ml_err}")

        if not used_ml:
            fc_7d, fc_30d, stat_expl = _statistical_forecast(
                daily_sales_28d=daily_arr,
                history_days=history_span_days,
                nonzero_days=nonzero_days,
                catalog_avg_daily=op.average_daily_demand,
            )
            forecast_method = "statistical_fallback"
            forecast_label = "Statistical Forecasting (EWMA / Moving Avg)"
            explanation = (
                f"Insufficient history for ML (need >={MIN_HISTORY_SPAN_DAYS}d span & >={MIN_NONZERO_SALES_DAYS_28D} active days; "
                f"found {history_span_days}d / {nonzero_days}d). {stat_expl}"
            )
            stat_count += 1

        items.append(
            ProductForecastItem(
                product_id=pid,
                product_name=prod.product_name,
                product_name_bn=prod.product_name_bn,
                category=prod.category,
                unit=prod.unit,
                current_stock=current_stock,
                history_days_available=history_span_days,
                nonzero_sales_days_28d=nonzero_days,
                observed_sales_7d=observed_7d,
                observed_sales_28d=observed_28d,
                forecast_7d=fc_7d,
                forecast_30d=fc_30d,
                daily_implied_demand_7d=round(fc_7d / 7.0, 2),
                daily_implied_demand_30d=round(fc_30d / 30.0, 2),
                forecast_method=forecast_method,
                forecast_label=forecast_label,
                data_source="sqlite_live_sales",
                explanation=explanation,
            )
        )

    return OutletForecastsResponse(
        success=True,
        outlet_id=outlet.outlet_id,
        outlet_name=outlet.outlet_name,
        forecast_origin_date=origin.isoformat(),
        total_products=len(items),
        ml_predicted_count=ml_count,
        statistical_fallback_count=stat_count,
        items=items,
    )


def generate_reorder_recommendations(
    db: Session,
    outlet: Outlet,
    prediction_service: Optional[Any] = None,
    planning_days: int = 7,
    safety_stock_days: int = 3,
    origin_date: Optional[date] = None,
) -> ReorderRecommendationsResponse:
    """
    Computes explainable reorder quantities from live forecasts, safety buffers,
    and current SQLite stock.
    """
    forecasts_resp = generate_outlet_forecasts(
        db=db,
        outlet=outlet,
        prediction_service=prediction_service,
        origin_date=origin_date,
    )

    op_rows = db.execute(
        select(OutletProduct).where(OutletProduct.outlet_id == outlet.outlet_id)
    ).scalars().all()
    op_map = {op.product_id: op for op in op_rows}

    rec_items: List[ReorderRecommendationItem] = []
    needing_reorder = 0

    for fc in forecasts_resp.items:
        op = op_map.get(fc.product_id)
        if not op:
            continue

        # Scale expected demand to requested planning horizon
        if planning_days == 7:
            expected_demand = fc.forecast_7d
            daily_rate = fc.daily_implied_demand_7d
        elif planning_days == 30:
            expected_demand = fc.forecast_30d
            daily_rate = fc.daily_implied_demand_30d
        else:
            # Interpolate between 7d and 30d implied daily rate
            daily_rate = fc.daily_implied_demand_7d if planning_days <= 14 else fc.daily_implied_demand_30d
            expected_demand = round(daily_rate * float(planning_days), 2)

        min_stock = int(op.minimum_stock_level if op.minimum_stock_level is not None else 1)
        reorder_pt = int(op.reorder_point if op.reorder_point is not None else 5)
        safety_stock = round(max(float(min_stock), daily_rate * float(safety_stock_days)), 2)

        target_stock = expected_demand + safety_stock
        suggested_qty = max(0, int(math.ceil(target_stock - fc.current_stock)))

        # If already at/below reorder point and demand+safety rounds to 0, recommend replenishing to reorder threshold
        if fc.current_stock <= reorder_pt and suggested_qty == 0:
            if daily_rate > 0:
                suggested_qty = max(1, int(math.ceil(reorder_pt + safety_stock - fc.current_stock)))
            elif fc.current_stock < reorder_pt:
                suggested_qty = max(1, int(math.ceil(reorder_pt - fc.current_stock)))

        needs_reorder = suggested_qty > 0
        if needs_reorder:
            needing_reorder += 1

        if fc.current_stock <= 0 or (fc.current_stock <= reorder_pt and needs_reorder):
            urgency = "CRITICAL" if fc.current_stock <= min_stock else "REORDER"
        elif needs_reorder:
            urgency = "REORDER"
        else:
            urgency = "OK"

        purchase_cost_bdt = round(op.purchase_cost_poisha / 100.0, 2)
        selling_price_bdt = round(op.selling_price_poisha / 100.0, 2)
        est_cost = round(suggested_qty * purchase_cost_bdt, 2)

        if needs_reorder:
            reason = (
                f"[{fc.forecast_label}] Expected {planning_days}d demand = {expected_demand:.1f} {fc.unit} "
                f"+ safety buffer ({safety_stock:.1f} {fc.unit}) - available stock ({fc.current_stock:.0f} {fc.unit}) "
                f"= recommend ordering {suggested_qty} {fc.unit}."
            )
        else:
            reason = (
                f"[{fc.forecast_label}] Current stock ({fc.current_stock:.0f} {fc.unit}) covers "
                f"{planning_days}d expected demand ({expected_demand:.1f} {fc.unit}) + safety buffer ({safety_stock:.1f} {fc.unit})."
            )

        rec_items.append(
            ReorderRecommendationItem(
                product_id=fc.product_id,
                product_name=fc.product_name,
                product_name_bn=fc.product_name_bn,
                category=fc.category,
                unit=fc.unit,
                current_stock=fc.current_stock,
                reorder_point=reorder_pt,
                minimum_stock_level=min_stock,
                selling_price_bdt=selling_price_bdt,
                purchase_cost_bdt=purchase_cost_bdt,
                planning_days=planning_days,
                safety_stock_days=safety_stock_days,
                expected_demand=expected_demand,
                forecast_7d=fc.forecast_7d,
                forecast_30d=fc.forecast_30d,
                safety_stock=safety_stock,
                suggested_reorder_qty=suggested_qty,
                estimated_order_cost_bdt=est_cost,
                needs_reorder=needs_reorder,
                urgency=urgency,
                forecast_method=fc.forecast_method,
                forecast_label=fc.forecast_label,
                recommendation_method="business_rule",
                reason=reason,
            )
        )

    # Prioritize urgent / highest reorder items first
    urgency_rank = {"CRITICAL": 0, "REORDER": 1, "OK": 2}
    rec_items.sort(key=lambda x: (urgency_rank.get(x.urgency, 2), -x.suggested_reorder_qty, x.product_name))

    return ReorderRecommendationsResponse(
        success=True,
        outlet_id=outlet.outlet_id,
        outlet_name=outlet.outlet_name,
        forecast_origin_date=forecasts_resp.forecast_origin_date,
        planning_days=planning_days,
        safety_stock_days=safety_stock_days,
        total_products=len(rec_items),
        items_needing_reorder=needing_reorder,
        items=rec_items,
    )
