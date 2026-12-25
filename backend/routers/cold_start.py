"""
Haalkhata Phase 3 — Step 2.2B: Cold-Start Smart Shop Starter API Router
=========================================================================

Exposes authenticated, outlet-authorized endpoints for:
1. POST /api/v1/outlets/{outlet_id}/cold-start-recommendations
2. POST /api/v1/outlets/{outlet_id}/starter-assortment/apply
"""

from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Outlet, User
from backend.schemas.cold_start import (
    ColdStartRecommendationsApiRequest,
    ColdStartRecommendationsApiResponse,
    EditableBudgetSuggestionSchema,
    StarterAssortmentApplyRequest,
    StarterAssortmentApplyResponse,
)
from backend.security import get_current_user, verify_outlet_access
from backend.services.cold_start_service import (
    BenchmarkArtifactError,
    ColdStartRequest,
    ColdStartValidationError,
    generate_cold_start_recommendations,
    get_editable_budget_suggestion,
    load_benchmark_artifact,
)
from backend.services.cold_start_snapshot import issue_recommendation_snapshot
from backend.services.starter_apply_service import (
    apply_starter_assortment,
    bdt_to_poisha_exact,
)

router = APIRouter(prefix="/api/v1/outlets", tags=["Phase 3 — Smart Shop Starter"])


@router.post(
    "/{outlet_id}/cold-start-recommendations",
    response_model=ColdStartRecommendationsApiResponse,
    summary="Generate Cold-Start Starter Recommendations (Read-Only + Signed Snapshot)",
)
def post_cold_start_recommendations(
    req: ColdStartRecommendationsApiRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
) -> ColdStartRecommendationsApiResponse:
    """
    Generate read-only cold-start recommendations for an authorized outlet using
    the exclusive 365-day benchmark artifact, returning an HS256 signed snapshot token.
    Never creates sales or inventory batches.
    """
    effective_size = req.business_size if req.business_size is not None else (outlet.business_size or "")
    effective_area = req.area_type if req.area_type is not None else outlet.area_type
    effective_fridge = (
        req.has_refrigeration if req.has_refrigeration is not None else bool(outlet.has_refrigeration)
    )
    effective_zone = req.zone_id if req.zone_id is not None else outlet.zone_id
    effective_nb = req.neighbourhood if req.neighbourhood is not None else outlet.neighbourhood

    if not req.budget_confirmed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Explicit shopkeeper confirmation (budget_confirmed=true) is required before generating recommendations.",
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
    budget_poisha = bdt_to_poisha_exact(raw_budget, "initial_product_budget_bdt")
    budget_bdt_exact = float(Decimal(budget_poisha) / Decimal("100"))

    try:
        artifact = load_benchmark_artifact()
        suggestion = get_editable_budget_suggestion(effective_size)
        cs_req = ColdStartRequest(
            area_type=effective_area,
            business_size=effective_size,
            has_refrigeration=effective_fridge,
            initial_product_budget_bdt=budget_bdt_exact,
            budget_confirmed=True,
            base_coverage_days=req.base_coverage_days,
            zone_id=effective_zone,
            neighbourhood=effective_nb,
        )
        res = generate_cold_start_recommendations(cs_req, artifact=artifact)
    except ColdStartValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except BenchmarkArtifactError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    payload = res.to_dict()
    artifact_sha = artifact.get("metadata", {}).get("source_files", {}).get("sales.csv", {}).get("sha256", "")
    snap_id, snap_exp, snap_token = issue_recommendation_snapshot(
        outlet_id=outlet.outlet_id,
        user_id=current_user.id,
        budget_poisha=int(res.budget_summary["initial_product_budget_poisha"]),
        artifact_sha256=artifact_sha,
        items=res.items,
    )

    return ColdStartRecommendationsApiResponse(
        success=True,
        outlet_id=outlet.outlet_id,
        outlet_name=outlet.outlet_name,
        snapshot_id=snap_id,
        snapshot_expires_at=snap_exp,
        recommendation_token=snap_token,
        editable_budget_suggestion=EditableBudgetSuggestionSchema(
            business_size=suggestion.business_size,
            suggested_product_budget_bdt=suggestion.suggested_product_budget_bdt,
            requires_explicit_confirmation=suggestion.requires_explicit_confirmation,
            is_editable=suggestion.is_editable,
            scope_notice=suggestion.scope_notice,
            basis=suggestion.basis,
        ),
        **payload,
    )


@router.post(
    "/{outlet_id}/starter-assortment/apply",
    response_model=StarterAssortmentApplyResponse,
    summary="Verify Snapshot & Apply Starter Assortment Atomically",
)
def post_apply_starter_assortment(
    req: StarterAssortmentApplyRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StarterAssortmentApplyResponse:
    """
    Verify signed recommendation snapshot, enforce user-bound durable idempotency,
    persist confirmed product catalog associations (stock=0, average_daily_demand=0.0),
    optionally record confirmed InventoryBatch stock, persist confirmed budget, and
    complete onboarding atomically.
    """
    return apply_starter_assortment(
        db=db,
        outlet=outlet,
        current_user=current_user,
        req=req,
        allow_outer_transaction=False,
    )
