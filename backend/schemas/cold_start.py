"""
Haalkhata Phase 3 — Step 2.2B: Cold-Start API Pydantic Schemas
===============================================================
"""

from decimal import Decimal
from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, Field

MonetaryInput = Union[Decimal, int, float, str]


class ColdStartRecommendationsApiRequest(BaseModel):
    budget_confirmed: bool = Field(
        default=False,
        description="Explicit shopkeeper confirmation of initial_product_budget_bdt (D4).",
    )
    initial_product_budget_bdt: Optional[MonetaryInput] = Field(
        default=None,
        description="Confirmed initial product purchasing budget in BDT (max 2 decimal places).",
    )
    area_type: Optional[str] = Field(default=None)
    business_size: Optional[str] = Field(default=None)
    has_refrigeration: Optional[bool] = Field(default=None)
    base_coverage_days: int = Field(default=5, ge=3, le=14)
    zone_id: Optional[str] = Field(default=None)
    neighbourhood: Optional[str] = Field(default=None)


class EditableBudgetSuggestionSchema(BaseModel):
    business_size: str
    suggested_product_budget_bdt: float
    requires_explicit_confirmation: bool = True
    is_editable: bool = True
    scope_notice: str
    basis: str


class ColdStartRecommendationsApiResponse(BaseModel):
    success: bool = True
    outlet_id: str
    outlet_name: str
    snapshot_id: str
    snapshot_expires_at: str
    recommendation_token: str
    editable_budget_suggestion: EditableBudgetSuggestionSchema
    location_context: Dict[str, Any]
    matching_profile: Dict[str, Any]
    benchmark_source: Dict[str, Any]
    budget_summary: Dict[str, Any]
    items: List[Dict[str, Any]]
    manual_review_items: List[Dict[str, Any]]
    warnings: List[str]
    data_provenance: str = "synthetic_benchmark_cohort"
    seasonal_uplift_applied: bool = False
    budget_scope_notice: str
    provenance_notice: str


class StarterAssortmentApplyItem(BaseModel):
    product_id: str = Field(..., min_length=1, max_length=32)
    recommended_qty: int = Field(..., ge=1)
    unit_cost_bdt: Optional[MonetaryInput] = Field(
        default=None,
        description="Must match snapshot approved cost when provided (max 2dp).",
    )
    selling_price_bdt: Optional[MonetaryInput] = Field(
        default=None,
        description="Optional retail selling price override (> 0 BDT, max 2dp; Policy A).",
    )
    received_qty: int = Field(
        default=0,
        ge=0,
        description="Physical received units (allowed > 0 ONLY when confirm_stock_received=true).",
    )
    batch_received_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")
    expiry_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")


class StarterAssortmentApplyRequest(BaseModel):
    recommendation_token: str = Field(..., min_length=1)
    idempotency_key: str = Field(..., min_length=1, max_length=64)
    budget_confirmed: bool = Field(default=False)
    initial_product_budget_bdt: Optional[MonetaryInput] = Field(default=None)
    confirm_stock_received: bool = Field(
        default=False,
        description="Must be explicitly true to create InventoryBatch records (L10).",
    )
    items: List[StarterAssortmentApplyItem] = Field(..., min_length=1)


class AppliedProductSummary(BaseModel):
    product_id: str
    outlet_product_id: str
    product_name: str
    recommended_qty: int
    unit_cost_bdt: float
    selling_price_bdt: float
    purchase_cost_poisha: int
    selling_price_poisha: int
    average_daily_demand: float
    available_stock: int
    batch_id: Optional[str] = None
    created_catalog_entry: bool


class StarterAssortmentApplyResponse(BaseModel):
    success: bool = True
    idempotent_replay: bool = False
    outlet_id: str
    user_id: str
    snapshot_id: str
    idempotency_key: str
    confirmed_initial_budget_bdt: float
    confirmed_initial_budget_poisha: int
    total_allocated_cost_bdt: float
    total_allocated_cost_poisha: int
    confirm_stock_received: bool
    created_products_count: int
    existing_products_skipped_count: int
    created_batches_count: int
    onboarding_completed: bool
    onboarding_status: str
    warnings: List[str] = Field(default_factory=list)
    items: List[AppliedProductSummary]
