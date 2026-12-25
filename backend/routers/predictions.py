"""
BazarBondhu AI — Machine Learning Predictions Router
=====================================================

Exposes high-performance demand forecasting endpoints (/api/v1/predict) and
outlet catalog inspection (/api/v1/products/{outlet_id}).
Preserves 100% of the verified ML forecasting pipeline behavior and contracts.
"""

from datetime import date
from typing import Optional, List
from fastapi import APIRouter, Request, HTTPException, status, Depends, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Outlet, User
from backend.security import get_current_user, verify_outlet_access
from backend.schemas.business import (
    OutletForecastsResponse,
    ReorderRecommendationsResponse,
)
from backend.services.forecasting_service import (
    generate_outlet_forecasts,
    generate_reorder_recommendations,
)
from ml.api.schemas import (
    PredictRequest,
    PredictResponse,
    ProductItem,
    OutletProductsResponse,
    ErrorResponse,
)
from ml.inference.prediction_service import (
    PredictionService,
    PredictionResult,
)
from backend.mapping import (
    resolve_canonical_shop,
    resolve_canonical_product,
)

router = APIRouter(prefix="/api/v1", tags=["Machine Learning Forecasting"])


def get_prediction_service_or_503(request: Request) -> PredictionService:
    """Helper to retrieve active PredictionService from application state or raise HTTP 503."""
    service: Optional[PredictionService] = getattr(request.app.state, "prediction_service", None)
    if not getattr(request.app.state, "ml_ready", False) or service is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Forecasting service is currently unavailable or failed to initialize."
        )
    return service


@router.get(
    "/outlets/{outlet_id}/forecasts",
    response_model=OutletForecastsResponse,
    summary="Generate Live SQLite Demand Forecasts (7d & 30d)",
)
def get_live_outlet_forecasts(
    request: Request,
    product_id: Optional[str] = Query(default=None, description="Optional product_id filter"),
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> OutletForecastsResponse:
    """
    Generates 7-day and 30-day demand forecasts from live SQLite sales and inventory
    for the authenticated outlet. Uses trained HGB ML models when history is sufficient,
    and clearly labelled statistical forecasting otherwise.
    """
    service: Optional[PredictionService] = getattr(request.app.state, "prediction_service", None)
    return generate_outlet_forecasts(
        db=db,
        outlet=outlet,
        prediction_service=service,
        origin_date=date.today(),
        product_id=product_id,
    )


@router.get(
    "/outlets/{outlet_id}/reorder-recommendations",
    response_model=ReorderRecommendationsResponse,
    summary="Generate Explainable Reorder Recommendations",
)
def get_outlet_reorder_recommendations(
    request: Request,
    planning_days: int = Query(default=7, ge=1, le=30, description="Planning horizon in days"),
    safety_stock_days: int = Query(default=3, ge=0, le=14, description="Safety stock buffer in days"),
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> ReorderRecommendationsResponse:
    """
    Combines live demand forecasts, safety stock buffers, and current SQLite stock
    to produce explainable reorder quantities for the authenticated outlet.
    """
    service: Optional[PredictionService] = getattr(request.app.state, "prediction_service", None)
    return generate_reorder_recommendations(
        db=db,
        outlet=outlet,
        prediction_service=service,
        planning_days=planning_days,
        safety_stock_days=safety_stock_days,
        origin_date=date.today(),
    )


@router.post(
    "/predict",
    response_model=PredictResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid date or boundary overrun"},
        404: {"model": ErrorResponse, "description": "Unknown outlet, product, or unregistered pair"},
        503: {"model": ErrorResponse, "description": "Prediction service not initialized"},
    },
    summary="Generate Demand Forecast"
)
async def predict_demand(
    req: PredictRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generates 7-day and 30-day demand predictions for an authorized outlet-product pair.
    Uses static ML feature builder for historical CSV dates (<= 2026-11-15) and live SQLite
    forecasting for current operational dates or live user outlets.
    """
    outlet = verify_outlet_access(req.outlet_id, current_user, db)
    clean_outlet = outlet.outlet_id
    clean_product = resolve_canonical_product(req.product_id) or req.product_id.strip()

    horizon = req.horizon or "both"
    if horizon not in ("7d", "30d", "both"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid horizon '{horizon}'. Must be one of ['7d', '30d', 'both']."
        )

    try:
        origin_d = date.fromisoformat(req.forecast_date.strip())
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid forecast_date format '{req.forecast_date}'. Expected YYYY-MM-DD."
        )

    service: Optional[PredictionService] = getattr(request.app.state, "prediction_service", None)

    # Use live SQLite forecasting for current dates (> 2026-11-15) or outlets not in static CSVs (e.g. OUT-DEMO-*)
    in_csv_catalog = (
        service is not None
        and getattr(request.app.state, "ml_ready", False)
        and (clean_outlet, clean_product) in service.feature_builder.pair_to_idx
        and req.forecast_date.strip() in service.feature_builder.d_to_idx
    )

    if not in_csv_catalog:
        live_res = generate_outlet_forecasts(
            db=db,
            outlet=outlet,
            prediction_service=service,
            origin_date=origin_d,
            product_id=clean_product,
        )
        if not live_res.items:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product '{clean_product}' not found in outlet '{clean_outlet}'."
            )
        item = live_res.items[0]
        return PredictResponse(
            success=True,
            outlet_id=clean_outlet,
            product_id=clean_product,
            forecast_date=origin_d.isoformat(),
            forecast_7d=item.forecast_7d if horizon in ("7d", "both") else None,
            forecast_30d=item.forecast_30d if horizon in ("30d", "both") else None,
            raw_forecast_7d=item.forecast_7d if horizon in ("7d", "both") else None,
            raw_forecast_30d=item.forecast_30d if horizon in ("30d", "both") else None,
            daily_implied_demand_7d=item.daily_implied_demand_7d if horizon in ("7d", "both") else None,
            daily_implied_demand_30d=item.daily_implied_demand_30d if horizon in ("30d", "both") else None,
            execution_time_ms=0.0,
            status="SUCCESS",
            models={"method": item.forecast_method, "label": item.forecast_label},
        )

    service = get_prediction_service_or_503(request)
    try:
        res: PredictionResult = service.predict(
            outlet_id=clean_outlet,
            product_id=clean_product,
            forecast_origin_date=req.forecast_date,
            horizon=horizon
        )
    except ValueError as e:
        msg = str(e)
        msg_lower = msg.lower()
        if "unknown outlet" in msg_lower or "unknown product" in msg_lower or "not found in outlet_products" in msg_lower:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

    return PredictResponse(
        success=True,
        outlet_id=res.outlet_id,
        product_id=res.product_id,
        forecast_date=res.forecast_origin_date,
        forecast_7d=res.forecast_7d,
        forecast_30d=res.forecast_30d,
        raw_forecast_7d=res.raw_forecast_7d,
        raw_forecast_30d=res.raw_forecast_30d,
        daily_implied_demand_7d=res.daily_implied_demand_7d,
        daily_implied_demand_30d=res.daily_implied_demand_30d,
        execution_time_ms=res.execution_time_ms or 0.0,
        status=res.status,
        models=res.models
    )


@router.get(
    "/products/{outlet_id}",
    response_model=OutletProductsResponse,
    responses={
        404: {"model": ErrorResponse, "description": "Outlet not found"},
        503: {"model": ErrorResponse, "description": "Prediction service not initialized"},
    },
    summary="List Registered Products for Outlet"
)
async def get_outlet_products(
    request: Request,
    outlet: Outlet = Depends(verify_outlet_access),
):
    """
    Returns all products registered and stocked for the authenticated outlet.
    """
    service = get_prediction_service_or_503(request)
    clean_outlet = outlet.outlet_id
    fb = service.feature_builder
    if clean_outlet not in fb.known_outlets:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Outlet '{clean_outlet}' not found in catalog."
        )

    # Collect registered products for this outlet
    items: List[ProductItem] = []
    for o_id, p_id in fb.op_pairs:
        if o_id == clean_outlet:
            p_idx = fb.pair_to_idx[(o_id, p_id)]
            static = fb.static_pair_data[p_idx]
            items.append(ProductItem(
                product_id=p_id,
                category=static["category"],
                subcategory=static["subcategory"],
                brand=static["brand"],
                unit=static["unit"],
                package_size=static["package_size"],
                perishable_status=static["perishable_status"],
                selling_price_bdt=static["outlet_selling_price_bdt"],
                purchase_cost_bdt=static["outlet_purchase_cost_bdt"],
                is_essential_item=static["is_essential_item"]
            ))

    return OutletProductsResponse(
        success=True,
        outlet_id=clean_outlet,
        total_products=len(items),
        products=items
    )
