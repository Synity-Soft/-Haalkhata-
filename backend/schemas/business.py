"""
BazarBondhu AI — Business Domain Pydantic Schemas
=================================================

Strongly typed Pydantic response models for read-only business APIs:
- Dashboard Summary (/api/v1/dashboard/summary)
- Outlet Inventory (/api/v1/outlets/{outlet_id}/inventory)
- Expiry Batches (/api/v1/expiry/batches)
- Sales Trend (/api/v1/reports/sales-trend)

All monetary fields are represented in Bangladeshi Taka (BDT) float values.
Physical quantities preserve original units and are never aggregated across incompatible units.
"""

from datetime import date
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


# -----------------------------------------------------------------------------
# 1. Dashboard Summary Schemas
# -----------------------------------------------------------------------------

class DashboardReportingPeriod(BaseModel):
    """Reporting window specification for dashboard sales metrics."""
    start_date: str = Field(description="Start date of the sales window (YYYY-MM-DD)")
    end_date: str = Field(description="End date of the sales window (YYYY-MM-DD)")
    days: int = Field(description="Number of calendar days in the reporting window")


class DashboardTopProduct(BaseModel):
    """Best-selling product computed from actual SQLite sales records."""
    product_id: str
    product_name: str
    product_name_bn: Optional[str] = None
    unit: str
    quantity_sold: int
    revenue_bdt: float


class DashboardSummaryResponse(BaseModel):
    """
    Comprehensive operational summary for an outlet.
    Physical units are separated to avoid summing incompatible measures.
    """
    outlet_id: str = Field(description="Canonical outlet code (e.g. 'OUT003')")
    outlet_name: str = Field(description="Outlet display name")
    distinct_stocked_products: int = Field(description="Count of distinct products with positive stock currently on hand")
    total_registered_products: int = Field(description="Total catalog products registered in outlet_products")
    available_inventory_by_unit: Dict[str, float] = Field(
        description="Current available stock aggregated strictly by original unit of measure"
    )
    low_stock_products_count: int = Field(
        description="Number of active catalog products where current stock is at or below the reorder point"
    )
    low_stock_threshold_basis: str = Field(
        default="reorder_point",
        description="Threshold criterion used to determine low-stock status"
    )
    batches_expiring_7d: int = Field(
        description="Count of active positive-stock batches expiring within 7 days from the reference date"
    )
    batches_expiring_30d: int = Field(
        description="Count of active positive-stock batches expiring within 30 days from the reference date"
    )
    batches_expired_with_stock: int = Field(
        description="Count of batches already past their expiration date that still have remaining stock"
    )
    reference_date: str = Field(description="Simulation / reference date used for expiry calculations (YYYY-MM-DD)")
    reporting_period: DashboardReportingPeriod
    sales_revenue_bdt: float = Field(description="Total gross sales revenue in BDT over the reporting period")
    sales_transactions_count: int = Field(description="Number of distinct sales transactions over the reporting period")
    sales_line_items_count: int = Field(description="Total individual sale line item records over the reporting period")
    units_sold_by_unit: Dict[str, float] = Field(
        description="Total units sold over the period grouped strictly by unit of measure"
    )
    today_sales_revenue_bdt: float = Field(default=0.0, description="Sales revenue recorded on reference_date in BDT")
    today_transactions_count: int = Field(default=0, description="Distinct transactions recorded on reference_date")
    gross_profit_bdt: float = Field(default=0.0, description="Actual gross profit (sales - COGS) over reporting period")
    cash_sales_bdt: float = Field(default=0.0, description="Cash-method sales revenue over reporting period")
    top_selling_products: List[DashboardTopProduct] = Field(
        default_factory=list,
        description="Top-selling products over the reporting period"
    )
    customer_dues_total_bdt: float = Field(default=0.0, description="Authoritative total unpaid customer receivables")
    customer_dues_opening_bdt: float = Field(default=0.0, description="Unpaid opening-balance customer receivables")
    customer_dues_subsequent_bdt: float = Field(default=0.0, description="Unpaid post-onboarding customer receivables")
    supplier_dues_total_bdt: float = Field(default=0.0, description="Authoritative total unpaid supplier payables")
    supplier_dues_opening_bdt: float = Field(default=0.0, description="Unpaid opening-balance supplier payables")
    expenses_period_bdt: float = Field(default=0.0, description="Operating expenses within the reporting period")
    expenses_total_bdt: float = Field(default=0.0, description="Total recorded shop operating expenses")
    expenses_opening_bdt: float = Field(default=0.0, description="Opening-balance expense entries")
    business_start_date: Optional[str] = Field(default=None, description="Configured business starting date (YYYY-MM-DD)")


# -----------------------------------------------------------------------------
# 2. Outlet Inventory Schemas
# -----------------------------------------------------------------------------

class InventoryBatchDetail(BaseModel):
    """Granular batch detail nested inside an outlet inventory item."""
    batch_id: str
    remaining_quantity: int
    initial_quantity: int
    batch_received_date: str
    expiry_date: str
    batch_status: str
    purchase_cost_per_unit_bdt: float
    selling_price_per_unit_bdt: float


class OutletInventoryItem(BaseModel):
    """Inventory record for a single distinct product stocked at an outlet."""
    product_id: str = Field(description="Canonical product code (e.g. 'PRD004')")
    product_name: str = Field(description="Product English name")
    product_name_bn: Optional[str] = Field(default=None, description="Product Bengali name")
    category: str = Field(description="High-level category classification")
    unit: str = Field(description="Unit of measurement (kg, litre, packet, piece, bottle, box, dozen)")
    available_quantity: float = Field(description="Total positive remaining stock across all active in-stock batches")
    active_batch_count: int = Field(description="Number of active positive-stock batches currently held")
    selling_price_bdt: Optional[float] = Field(default=None, description="Current catalog retail selling price in BDT")
    purchase_cost_bdt: Optional[float] = Field(default=None, description="Current catalog unit purchase cost in BDT")
    reorder_point: int = Field(default=5, description="Reorder threshold from outlet_products")
    minimum_stock_level: int = Field(default=1, description="Safety minimum stock level from outlet_products")
    maximum_stock_level: int = Field(default=50, description="Maximum shelf capacity from outlet_products")
    is_low_stock: bool = Field(default=False, description="True when available_quantity <= reorder_point")
    nearest_expiry_date: Optional[str] = Field(
        default=None,
        description="Earliest expiration date among currently stocked batches (YYYY-MM-DD)"
    )
    batches: List[InventoryBatchDetail] = Field(
        default_factory=list,
        description="Active unexpired batches ordered by FEFO (earliest expiry first)"
    )


class OutletInventoryResponse(BaseModel):
    """Paginated inventory response for an outlet."""
    outlet_id: str = Field(description="Canonical outlet code")
    outlet_name: str = Field(description="Outlet display name")
    total_matching_products: int = Field(description="Total distinct positive-stock products matching filter")
    limit: int = Field(description="Page size limit applied")
    offset: int = Field(description="Page offset applied")
    category_filter: Optional[str] = Field(default=None, description="Applied category filter if any")
    items: List[OutletInventoryItem] = Field(description="List of positive-stock inventory items")


# -----------------------------------------------------------------------------
# 3. Expiry Batches Schemas
# -----------------------------------------------------------------------------

class ExpiryBatchItem(BaseModel):
    """Detailed metadata for a batch approaching or past expiration."""
    batch_id: str = Field(description="Unique batch code (e.g. 'BAT0000177Q1')")
    product_id: str = Field(description="Product code")
    product_name: str = Field(description="Product English name")
    product_name_bn: Optional[str] = Field(default=None, description="Product Bengali name")
    category: str = Field(description="Product category")
    unit: str = Field(description="Unit of measurement")
    remaining_quantity: float = Field(description="Unsold stock remaining in this batch")
    batch_received_date: Optional[str] = Field(default=None, description="Date batch was received (YYYY-MM-DD)")
    expiry_date: str = Field(description="Expiration date (YYYY-MM-DD)")
    days_remaining: int = Field(description="Calendar days remaining until expiry (negative if already expired)")
    unit_cost_bdt: float = Field(description="Purchase cost per unit in BDT")
    selling_price_bdt: Optional[float] = Field(default=None, description="Selling price per unit in BDT")
    total_cost_exposure_bdt: float = Field(description="Total financial exposure in BDT (remaining_quantity * unit_cost)")
    status: str = Field(description="'upcoming' if expiry is in future, 'expired' if past expiration")


class ExpirySummary(BaseModel):
    """Aggregated financial exposure summary for expiring batches."""
    upcoming_batches_count: int = Field(description="Number of batches expiring within the specified window")
    upcoming_cost_exposure_bdt: float = Field(description="Total cost value of stock expiring within the window")
    expired_batches_count: int = Field(description="Number of batches already past expiration with remaining stock")
    expired_cost_exposure_bdt: float = Field(description="Total sunk cost loss of already expired stock")


class ExpiryBatchesResponse(BaseModel):
    """
    Expiry audit report cleanly separating upcoming clearance batches from expired stock.
    Never recommends selling expired goods.
    """
    outlet_id: str = Field(description="Canonical outlet code")
    outlet_name: str = Field(description="Outlet display name")
    reference_date: str = Field(description="Simulation / reference date (YYYY-MM-DD)")
    window_days: int = Field(description="Window lookahead in days")
    summary: ExpirySummary
    upcoming_batches: List[ExpiryBatchItem] = Field(
        description="Batches expiring within the lookahead window (candidates for promotional clearance)"
    )
    expired_batches: List[ExpiryBatchItem] = Field(
        description="Batches already past expiration (must be quarantined/disposed; never sold)"
    )


# -----------------------------------------------------------------------------
# 4. Sales Trend Schemas
# -----------------------------------------------------------------------------

class DailySalesPoint(BaseModel):
    """Daily revenue and volume record for an outlet."""
    date: str = Field(description="Calendar date in YYYY-MM-DD format")
    revenue_bdt: float = Field(description="Gross sales revenue in BDT for this calendar day")
    transaction_count: int = Field(description="Number of distinct customer transactions on this day")
    line_items_count: int = Field(description="Number of individual sales records on this day")
    units_sold_by_unit: Dict[str, float] = Field(
        description="Volume sold on this day grouped strictly by unit of measure"
    )


class SalesTrendResponse(BaseModel):
    """
    Daily sales time-series report with continuous date alignment (zero-filled missing dates).
    """
    outlet_id: str = Field(description="Canonical outlet code")
    outlet_name: str = Field(description="Outlet display name")
    start_date: str = Field(description="Start date of the trend period (YYYY-MM-DD)")
    end_date: str = Field(description="End date of the trend period (YYYY-MM-DD)")
    days: int = Field(description="Number of calendar days in the trend period")
    total_revenue_bdt: float = Field(description="Aggregate sales revenue across the entire period in BDT")
    average_daily_revenue_bdt: float = Field(description="Mean daily sales revenue in BDT")
    total_transactions: int = Field(description="Total customer transactions across the period")
    total_line_items: int = Field(description="Total sales line items across the period")
    trend: List[DailySalesPoint] = Field(description="Continuous daily chronological sales data points")


# -----------------------------------------------------------------------------
# 5. Write / Transactional Schemas (Products, Batches, Sales)
# -----------------------------------------------------------------------------

class ProductCreateRequest(BaseModel):
    product_name: str = Field(..., min_length=1, max_length=128)
    product_name_bn: Optional[str] = Field(default=None, max_length=128)
    category: str = Field(..., min_length=1, max_length=64)
    unit: str = Field(..., min_length=1, max_length=32)
    selling_price_bdt: float = Field(..., gt=0)
    purchase_cost_bdt: float = Field(..., ge=0)
    reorder_point: int = Field(default=5, ge=0)
    minimum_stock_level: int = Field(default=1, ge=0)
    maximum_stock_level: int = Field(default=100, ge=1)
    initial_quantity: int = Field(default=0, ge=0)
    initial_expiry_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")


class ProductUpdateRequest(BaseModel):
    product_name: Optional[str] = Field(default=None, min_length=1, max_length=128)
    product_name_bn: Optional[str] = Field(default=None, max_length=128)
    category: Optional[str] = Field(default=None, min_length=1, max_length=64)
    unit: Optional[str] = Field(default=None, min_length=1, max_length=32)
    selling_price_bdt: Optional[float] = Field(default=None, gt=0)
    purchase_cost_bdt: Optional[float] = Field(default=None, ge=0)
    reorder_point: Optional[int] = Field(default=None, ge=0)
    minimum_stock_level: Optional[int] = Field(default=None, ge=0)
    maximum_stock_level: Optional[int] = Field(default=None, ge=1)


class ProductWriteResponse(BaseModel):
    success: bool = True
    outlet_id: str
    product_id: str
    outlet_product_id: str
    batch_id: Optional[str] = None
    item: OutletInventoryItem


class BatchCreateRequest(BaseModel):
    product_id: str = Field(..., min_length=1, max_length=32)
    quantity: int = Field(..., gt=0)
    expiry_date: str = Field(..., description="YYYY-MM-DD")
    purchase_cost_per_unit_bdt: Optional[float] = Field(default=None, ge=0)
    selling_price_per_unit_bdt: Optional[float] = Field(default=None, gt=0)
    batch_received_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")


class BatchWriteResponse(BaseModel):
    success: bool = True
    outlet_id: str
    product_id: str
    batch: InventoryBatchDetail
    new_available_quantity: float


class SaleLineInput(BaseModel):
    product_id: str = Field(..., min_length=1, max_length=32)
    quantity: int = Field(..., gt=0)
    unit_selling_price_bdt: Optional[float] = Field(default=None, gt=0)
    discount_percentage: float = Field(default=0.0, ge=0.0, le=100.0)


class SaleCreateRequest(BaseModel):
    items: List[SaleLineInput] = Field(..., min_length=1)
    payment_method: str = Field(default="Cash", min_length=1, max_length=32)
    customer_segment: Optional[str] = Field(default="Household", max_length=64)
    client_transaction_id: Optional[str] = Field(
        default=None,
        max_length=32,
        description="Idempotency key to prevent duplicate sales on retries",
    )


class SaleBatchDeduction(BaseModel):
    batch_id: str
    deducted_quantity: int
    remaining_quantity: int
    expiry_date: str


class SaleLineResult(BaseModel):
    sale_id: str
    product_id: str
    product_name: str
    quantity_sold: int
    unit_selling_price_bdt: float
    total_sales_bdt: float
    new_available_quantity: float
    batch_deductions: List[SaleBatchDeduction]


class SaleCreateResponse(BaseModel):
    success: bool = True
    idempotent_replay: bool = False
    transaction_id: str
    outlet_id: str
    sale_date: str
    payment_method: str
    total_amount_bdt: float
    total_units_sold: int
    items: List[SaleLineResult]


class SaleRecordItem(BaseModel):
    sale_id: str
    transaction_id: str
    product_id: str
    product_name: str
    product_name_bn: Optional[str] = None
    batch_id: Optional[str] = None
    sale_date: str
    sale_time: Optional[str] = None
    quantity_sold: int
    unit_selling_price_bdt: float
    total_sales_bdt: float
    payment_method: str


class OutletSalesListResponse(BaseModel):
    outlet_id: str
    total_records: int
    items: List[SaleRecordItem]


# -----------------------------------------------------------------------------
# 6. Live Forecasting & Reorder Recommendation Schemas
# -----------------------------------------------------------------------------

class ProductForecastItem(BaseModel):
    product_id: str
    product_name: str
    product_name_bn: Optional[str] = None
    category: str
    unit: str
    current_stock: float
    history_days_available: int
    nonzero_sales_days_28d: int
    observed_sales_7d: float
    observed_sales_28d: float
    forecast_7d: float
    forecast_30d: float
    daily_implied_demand_7d: float
    daily_implied_demand_30d: float
    forecast_method: str = Field(
        description="'ml_hgb' (Trained ML) or 'statistical_fallback' (Weighted Moving Avg / Exp Smoothing)"
    )
    forecast_label: str = Field(
        description="Human-readable transparency label distinguishing ML vs statistical forecasting"
    )
    data_source: str = Field(default="sqlite_live_sales")
    explanation: str


class OutletForecastsResponse(BaseModel):
    success: bool = True
    outlet_id: str
    outlet_name: str
    forecast_origin_date: str
    total_products: int
    ml_predicted_count: int
    statistical_fallback_count: int
    items: List[ProductForecastItem]


class ReorderRecommendationItem(BaseModel):
    product_id: str
    product_name: str
    product_name_bn: Optional[str] = None
    category: str
    unit: str
    current_stock: float
    reorder_point: int
    minimum_stock_level: int
    selling_price_bdt: float
    purchase_cost_bdt: float
    planning_days: int
    safety_stock_days: int
    expected_demand: float
    forecast_7d: float
    forecast_30d: float
    safety_stock: float
    suggested_reorder_qty: int
    estimated_order_cost_bdt: float
    needs_reorder: bool
    urgency: str = Field(description="'CRITICAL' | 'REORDER' | 'OK'")
    forecast_method: str
    forecast_label: str
    recommendation_method: str = Field(default="business_rule")
    reason: str


class ReorderRecommendationsResponse(BaseModel):
    success: bool = True
    outlet_id: str
    outlet_name: str
    forecast_origin_date: str
    planning_days: int
    safety_stock_days: int
    total_products: int
    items_needing_reorder: int
    items: List[ReorderRecommendationItem]
