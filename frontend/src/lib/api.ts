// All API calls go through this module. Frontend never calls Gemini or Supabase directly.
const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '0.0.0.0' ||
    window.location.hostname.endsWith('.local') ||
    window.location.hostname === '')

const RAW_URL =
  ((import.meta as any).env?.VITE_API_BASE_URL as string) ||
  (isLocalhost
    ? 'http://localhost:8000'
    : ((import.meta as any).env?.MODE === 'production' || (import.meta as any).env?.PROD
        ? 'https://haalkhata-vjfs.onrender.com'
        : 'http://localhost:8000'))

export const BASE_URL = RAW_URL.replace(/\/+$/, '')

export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, message: string, detail?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail || message
  }
}

const TOKEN_STORAGE_KEY = 'hb_auth_token'

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch (err) {
    console.error('Failed to set auth token:', err)
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch (err) {
    console.error('Failed to clear auth token:', err)
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getAuthToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options?.headers as Record<string, string> | undefined),
  }

  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
    })
    if (!res.ok) {
      const errorBody = await res.text()
      let detail = errorBody
      try {
        const parsed = JSON.parse(errorBody)
        if (parsed.detail) {
          detail = typeof parsed.detail === 'string' ? parsed.detail : JSON.stringify(parsed.detail)
        }
      } catch {}
      throw new ApiError(res.status, `API error ${res.status}: ${detail}`, detail)
    }
    return res.json() as Promise<T>
  } catch (err: any) {
    if (err instanceof ApiError) throw err
    throw new ApiError(0, `Network error: ${err.message || 'Server unreachable'}`)
  }
}

// ─── Audited Shop Mapping ───────────────────────────────────────────────────
// Audited mapping from frontend mock shop IDs to canonical backend outlet IDs.
// Strictly observes Stage 4.7.1 & Stage 4.9 requirements:
// - shop-garment-01 -> OUT003
// - shop-affluent-01 -> OUT002
// Do NOT invent mappings for unsupported shops.
export const AUDITED_SHOP_MAPPINGS: Record<string, string> = {
  'shop-garment-01': 'OUT003',
  'shop-affluent-01': 'OUT002',
}

export function getAuditedOutletId(shopId: string): string | null {
  if (!shopId) return null
  if (shopId.startsWith('OUT')) return shopId
  return AUDITED_SHOP_MAPPINGS[shopId] || null
}

// ─── Legacy / Existing Schemas ──────────────────────────────────────────────
export interface ShopSummary {
  id: string
  name: string
  areaType: string
}

export interface SyncPushResponse {
  synced: number
}

export interface SyncPullResponse {
  changes: unknown[]
  serverTime: string
}

export interface AssistantResponse {
  reply: string
}

export interface HealthResponse {
  status: string
}

// ─── Business Domain Schemas (Matching Backend Pydantic Models) ─────────────

// 1. Dashboard Summary
export interface DashboardReportingPeriod {
  start_date: string
  end_date: string
  days: number
}

export interface DashboardTopProduct {
  product_id: string
  product_name: string
  product_name_bn?: string | null
  quantity_sold: number
  revenue_bdt: number
}

export interface DashboardSummaryResponse {
  outlet_id: string
  outlet_name: string
  distinct_stocked_products: number
  total_registered_products: number
  available_inventory_by_unit: Record<string, number>
  low_stock_products_count: number
  low_stock_threshold_basis: string
  batches_expiring_7d: number
  batches_expiring_30d: number
  batches_expired_with_stock: number
  reference_date: string
  reporting_period: DashboardReportingPeriod
  sales_revenue_bdt: number
  sales_transactions_count: number
  sales_line_items_count: number
  units_sold_by_unit: Record<string, number>
  today_sales_revenue_bdt?: number
  today_transactions_count?: number
  gross_profit_bdt?: number
  cash_sales_bdt?: number
  top_selling_products?: DashboardTopProduct[]
  customer_dues_total_bdt?: number
  customer_dues_opening_bdt?: number
  customer_dues_subsequent_bdt?: number
  supplier_dues_total_bdt?: number
  supplier_dues_opening_bdt?: number
  expenses_period_bdt?: number
  expenses_total_bdt?: number
  expenses_opening_bdt?: number
  business_start_date?: string | null
}

// 2. Outlet Inventory
export interface InventoryBatchDetail {
  batch_id: string
  remaining_quantity: number
  initial_quantity: number
  batch_received_date: string
  expiry_date: string
  batch_status: string
  purchase_cost_per_unit_bdt: number
  selling_price_per_unit_bdt: number
}

export interface OutletInventoryItem {
  product_id: string
  product_name: string
  product_name_bn?: string | null
  category: string
  unit: string
  available_quantity: number
  active_batch_count: number
  selling_price_bdt?: number | null
  purchase_cost_bdt?: number | null
  reorder_point?: number | null
  minimum_stock_level?: number | null
  maximum_stock_level?: number | null
  is_low_stock?: boolean
  nearest_expiry_date?: string | null
  batches?: InventoryBatchDetail[]
}

export interface OutletInventoryResponse {
  outlet_id: string
  outlet_name: string
  total_matching_products: number
  limit: number
  offset: number
  category_filter?: string | null
  items: OutletInventoryItem[]
}

// 3. Expiry Batches
export interface ExpiryBatchItem {
  batch_id: string
  product_id: string
  product_name: string
  product_name_bn?: string | null
  category: string
  unit: string
  remaining_quantity: number
  batch_received_date?: string | null
  expiry_date: string
  days_remaining: number
  unit_cost_bdt: number
  selling_price_bdt?: number | null
  total_cost_exposure_bdt: number
  status: string
}

export interface ExpirySummary {
  upcoming_batches_count: number
  upcoming_cost_exposure_bdt: number
  expired_batches_count: number
  expired_cost_exposure_bdt: number
}

export interface ExpiryBatchesResponse {
  outlet_id: string
  outlet_name: string
  reference_date: string
  window_days?: number
  days_horizon?: number
  summary: ExpirySummary
  upcoming_batches: ExpiryBatchItem[]
  expired_batches: ExpiryBatchItem[]
}

// 4. Sales Trend Report
export interface DailySalesPoint {
  date: string
  revenue_bdt: number
  transaction_count: number
  line_items_count: number
  units_sold_by_unit: Record<string, number>
}

export interface SalesTrendResponse {
  outlet_id: string
  outlet_name: string
  start_date: string
  end_date: string
  days: number
  total_revenue_bdt: number
  average_daily_revenue_bdt: number
  total_transactions: number
  total_line_items: number
  trend: DailySalesPoint[]
}

// 5. Write / Transactional Schemas (Products, Batches, Sales)
export interface ProductCreateRequest {
  product_name: string
  product_name_bn?: string | null
  category: string
  unit: string
  selling_price_bdt: number
  purchase_cost_bdt: number
  reorder_point?: number
  minimum_stock_level?: number
  maximum_stock_level?: number
  initial_quantity?: number
  initial_expiry_date?: string | null
}

export interface ProductUpdateRequest {
  product_name?: string
  product_name_bn?: string | null
  category?: string
  unit?: string
  selling_price_bdt?: number
  purchase_cost_bdt?: number
  reorder_point?: number
  minimum_stock_level?: number
  maximum_stock_level?: number
}

export interface ProductWriteResponse {
  success: boolean
  outlet_id: string
  product_id: string
  outlet_product_id: string
  batch_id?: string | null
  item: OutletInventoryItem
}

export interface BatchCreateRequest {
  product_id: string
  quantity: number
  expiry_date: string
  purchase_cost_per_unit_bdt?: number
  selling_price_per_unit_bdt?: number
  batch_received_date?: string
}

export interface BatchWriteResponse {
  success: boolean
  outlet_id: string
  product_id: string
  batch: InventoryBatchDetail
  new_available_quantity: number
}

export interface SaleLineInput {
  product_id: string
  quantity: number
  unit_selling_price_bdt?: number
  discount_percentage?: number
}

export interface SaleCreateRequest {
  items: SaleLineInput[]
  payment_method?: string
  customer_segment?: string
  client_transaction_id?: string
}

export interface SaleBatchDeduction {
  batch_id: string
  deducted_quantity: number
  remaining_quantity: number
  expiry_date: string
}

export interface SaleLineResult {
  sale_id: string
  product_id: string
  product_name: string
  quantity_sold: number
  unit_selling_price_bdt: number
  total_sales_bdt: number
  new_available_quantity: number
  batch_deductions: SaleBatchDeduction[]
}

export interface SaleCreateResponse {
  success: boolean
  idempotent_replay: boolean
  transaction_id: string
  outlet_id: string
  sale_date: string
  payment_method: string
  total_amount_bdt: number
  total_units_sold: number
  items: SaleLineResult[]
}

export interface SaleRecordItem {
  sale_id: string
  transaction_id: string
  product_id: string
  product_name: string
  product_name_bn?: string | null
  batch_id?: string | null
  sale_date: string
  sale_time?: string | null
  quantity_sold: number
  unit_selling_price_bdt: number
  total_sales_bdt: number
  payment_method: string
}

export interface OutletSalesListResponse {
  outlet_id: string
  total_records: number
  items: SaleRecordItem[]
}

// 6. Live Forecasting & Reorder Recommendations
export interface ProductForecastItem {
  product_id: string
  product_name: string
  product_name_bn?: string | null
  category: string
  unit: string
  current_stock: number
  history_days_available: number
  nonzero_sales_days_28d: number
  observed_sales_7d: number
  observed_sales_28d: number
  forecast_7d: number
  forecast_30d: number
  daily_implied_demand_7d: number
  daily_implied_demand_30d: number
  forecast_method: 'ml_hgb' | 'statistical_fallback' | string
  forecast_label: string
  data_source: string
  explanation: string
}

export interface OutletForecastsResponse {
  success: boolean
  outlet_id: string
  outlet_name: string
  forecast_origin_date: string
  total_products: number
  ml_predicted_count: number
  statistical_fallback_count: number
  items: ProductForecastItem[]
}

export interface ReorderRecommendationItem {
  product_id: string
  product_name: string
  product_name_bn?: string | null
  category: string
  unit: string
  current_stock: number
  reorder_point: number
  minimum_stock_level: number
  selling_price_bdt: number
  purchase_cost_bdt: number
  planning_days: number
  safety_stock_days: number
  expected_demand: number
  forecast_7d: number
  forecast_30d: number
  safety_stock: number
  suggested_reorder_qty: number
  estimated_order_cost_bdt: number
  needs_reorder: boolean
  urgency: 'CRITICAL' | 'REORDER' | 'OK' | string
  forecast_method: 'ml_hgb' | 'statistical_fallback' | string
  forecast_label: string
  recommendation_method: string
  reason: string
}

export interface ReorderRecommendationsResponse {
  success: boolean
  outlet_id: string
  outlet_name: string
  forecast_origin_date: string
  planning_days: number
  safety_stock_days: number
  total_products: number
  items_needing_reorder: number
  items: ReorderRecommendationItem[]
}

// 7. Phase 3 Step 2.2B: Cold-Start Smart Shop Starter Schemas
export type ColdStartMonetaryInput = number | string

export interface ColdStartRecommendationsRequest {
  budget_confirmed?: boolean
  initial_product_budget_bdt?: ColdStartMonetaryInput | null
  area_type?: string | null
  business_size?: string | null
  has_refrigeration?: boolean | null
  base_coverage_days?: number
  zone_id?: string | null
  neighbourhood?: string | null
}

export interface EditableBudgetSuggestion {
  business_size: string
  suggested_product_budget_bdt: number
  requires_explicit_confirmation: boolean
  is_editable: boolean
  scope_notice: string
  basis: string
}

export interface ColdStartLocationContext {
  country: string
  city: string | null
  zone_id: string | null
  zone_name: string | null
  neighbourhood: string | null
  geographic_role_only: boolean
}

export interface ColdStartMatchingProfile {
  area_type: string
  business_size: string
  has_refrigeration: boolean
  cohort_tier: string
  target_cell_outlet_count: number | null
  cohort_outlet_count: number
  cohort_confidence: string
  scale_ratio: number
  fallback_reason: string | null
}

export interface ColdStartBenchmarkSource {
  artifact_schema_version: string
  source_window: string
  window_isolation_policy: string
  supplier_constraint_applied: boolean
}

export interface ColdStartBudgetSummary {
  budget_confirmed: boolean
  initial_product_budget_bdt: number
  initial_product_budget_poisha: number
  estimated_total_investment_bdt: number
  estimated_total_investment_poisha: number
  remaining_budget_bdt: number
  remaining_budget_poisha: number
  base_coverage_days: number
  coverage_days_applied: number
  budget_adequacy: string
  total_skus_recommended: number
  essential_categories_covered: string[]
  essential_categories_missing: string[]
  excluded_invalid_cost_count: number
  excluded_refrigeration_count: number
  excluded_shelf_life_review_count: number
  excluded_insufficient_peer_demand_count: number
}

export interface StarterProductRecommendation {
  product_id: string
  product_name: string
  product_name_bn: string
  category: string
  subcategory: string
  is_essential_item: boolean
  priority_tier: 'ESSENTIAL_CORE' | 'HIGH_TURNOVER_EXPANSION' | string
  cohort_outlet_count: number
  product_stocking_outlet_count: number
  stocking_penetration_pct: number
  peer_conditional_daily_velocity: number
  expected_new_shop_daily_demand: number
  demand_confidence: 'COHORT_ESTIMATE' | 'INSUFFICIENT_PEER_DEMAND_FALLBACK' | string
  score: number
  suggested_coverage_days: number
  recommended_initial_qty: number
  unit: string
  estimated_unit_cost_bdt: number
  estimated_total_cost_bdt: number
  estimated_unit_cost_poisha: number
  estimated_total_cost_poisha: number
  perishable_status: string
  typical_shelf_life_days: number
  storage_type: string
  storage_warning: string | null
  explanation: string
  data_provenance: string
}

export interface ColdStartManualReviewItem {
  product_id: string
  product_name: string
  product_name_bn: string
  category: string
  subcategory: string
  perishable_status: string
  typical_shelf_life_days: number | null
  storage_type: string
  exclusion_code: string
  reason: string
}

export interface ColdStartRecommendationsResponse {
  success: boolean
  outlet_id: string
  outlet_name: string
  snapshot_id: string
  snapshot_expires_at: string
  recommendation_token: string
  editable_budget_suggestion: EditableBudgetSuggestion
  location_context: ColdStartLocationContext
  matching_profile: ColdStartMatchingProfile
  benchmark_source: ColdStartBenchmarkSource
  budget_summary: ColdStartBudgetSummary
  items: StarterProductRecommendation[]
  manual_review_items: ColdStartManualReviewItem[]
  warnings: string[]
  data_provenance: string
  seasonal_uplift_applied: boolean
  budget_scope_notice: string
  provenance_notice: string
}

export interface StarterAssortmentApplyItem {
  product_id: string
  recommended_qty: number
  unit_cost_bdt?: ColdStartMonetaryInput | null
  selling_price_bdt?: ColdStartMonetaryInput | null
  received_qty?: number
  batch_received_date?: string | null
  expiry_date?: string | null
}

export interface StarterAssortmentApplyRequest {
  recommendation_token: string
  idempotency_key: string
  budget_confirmed: boolean
  initial_product_budget_bdt?: ColdStartMonetaryInput | null
  confirm_stock_received?: boolean
  items: StarterAssortmentApplyItem[]
}

export interface AppliedProductSummary {
  product_id: string
  outlet_product_id: string
  product_name: string
  recommended_qty: number
  unit_cost_bdt: number
  selling_price_bdt: number
  purchase_cost_poisha: number
  selling_price_poisha: number
  average_daily_demand: number
  available_stock: number
  batch_id?: string | null
  created_catalog_entry: boolean
}

export interface StarterAssortmentApplyResponse {
  success: boolean
  idempotent_replay: boolean
  outlet_id: string
  user_id: string
  snapshot_id: string
  idempotency_key: string
  confirmed_initial_budget_bdt: number
  confirmed_initial_budget_poisha: number
  total_allocated_cost_bdt: number
  total_allocated_cost_poisha: number
  confirm_stock_received: boolean
  created_products_count: number
  existing_products_skipped_count: number
  created_batches_count: number
  onboarding_completed: boolean
  onboarding_status: string
  warnings: string[]
  items: AppliedProductSummary[]
}

// 8. Hybrid Financial Ledger & Opening Balances Schemas
export interface CustomerCreditApiItem {
  credit_id: string
  outlet_id: string
  customer_name: string
  customer_phone?: string | null
  original_amount_bdt: number
  paid_amount_bdt: number
  remaining_amount_bdt: number
  description?: string | null
  due_date?: string | null
  is_paid: boolean
  is_opening_balance: boolean
  opening_balance_date?: string | null
  last_sms_sent_at?: string | null
  sms_count: number
  version: number
  created_at: string
  updated_at: string
  paid_at?: string | null
}

export interface CustomerCreditListApiResponse {
  success: boolean
  outlet_id: string
  outlet_name: string
  total_outstanding_bdt: number
  opening_outstanding_bdt: number
  subsequent_outstanding_bdt: number
  unpaid_count: number
  total_count: number
  items: CustomerCreditApiItem[]
}

export interface SupplierDueApiItem {
  due_id: string
  outlet_id: string
  supplier_name: string
  company_name: string
  supplier_phone?: string | null
  amount_bdt: number
  paid_amount_bdt: number
  remaining_amount_bdt: number
  due_date?: string | null
  status: 'unpaid' | 'partial' | 'paid' | string
  is_opening_balance: boolean
  opening_balance_date?: string | null
  note?: string | null
  version: number
  created_at: string
  updated_at: string
}

export interface SupplierDueListApiResponse {
  success: boolean
  outlet_id: string
  outlet_name: string
  total_payable_bdt: number
  opening_payable_bdt: number
  subsequent_payable_bdt: number
  unpaid_count: number
  total_count: number
  items: SupplierDueApiItem[]
}

export interface ExpenseApiItem {
  expense_id: string
  outlet_id: string
  category: string
  title: string
  amount_bdt: number
  expense_date: string
  is_opening_balance: boolean
  note?: string | null
  version: number
  created_at: string
  updated_at: string
}

export interface ExpenseListApiResponse {
  success: boolean
  outlet_id: string
  outlet_name: string
  total_expenses_bdt: number
  opening_expenses_bdt: number
  subsequent_expenses_bdt: number
  total_count: number
  items: ExpenseApiItem[]
}

export interface LedgerSummaryApiResponse {
  success: boolean
  outlet_id: string
  outlet_name: string
  business_start_date?: string | null
  customer_dues_total_bdt: number
  customer_dues_opening_bdt: number
  customer_dues_subsequent_bdt: number
  unpaid_customer_credits_count: number
  highest_debtor?: {
    customer_name: string
    outstanding_bdt: number
    is_opening_balance: boolean
  } | null
  supplier_dues_total_bdt: number
  supplier_dues_opening_bdt: number
  supplier_dues_subsequent_bdt: number
  unpaid_supplier_dues_count: number
  expenses_total_bdt: number
  expenses_opening_bdt: number
  expenses_subsequent_bdt: number
  server_timestamp: string
}

export interface OpeningBalancesApiRequest {
  idempotency_key: string
  business_start_date?: string | null
  opening_stocks?: Array<{
    product_name: string
    product_name_bn?: string | null
    category?: string
    unit?: string
    quantity: number
    purchase_cost_bdt: number | string
    selling_price_bdt: number | string
    expiry_date: string
    reorder_point?: number
  }>
  opening_customer_credits?: Array<{
    customer_name: string
    customer_phone?: string | null
    amount_bdt: number | string
    description?: string | null
    due_date?: string | null
  }>
  opening_supplier_dues?: Array<{
    supplier_name: string
    company_name: string
    supplier_phone?: string | null
    amount_bdt: number | string
    due_date?: string | null
    note?: string | null
  }>
}

export interface LedgerSyncOperationApi {
  operation_id: string
  entity_type: 'customer_credit' | 'supplier_due' | 'expense'
  action: 'create' | 'pay'
  idempotency_key: string
  target_id?: string | null
  expected_version?: number | null
  payload: Record<string, unknown>
}

export interface LedgerSyncResponseApi {
  success: boolean
  outlet_id: string
  synced_count: number
  conflict_count: number
  failed_count: number
  results: Array<{
    operation_id: string
    entity_type: string
    action: string
    idempotency_key: string
    status: 'SYNCED' | 'CONFLICT' | 'FAILED'
    idempotent_replay: boolean
    entity_id?: string | null
    error?: string | null
    server_record?: Record<string, unknown> | null
  }>
  summary: LedgerSummaryApiResponse
}

export interface AIHealthResponse {
  status: string
  backend_available: boolean
  ai_service_initialized: boolean
  gemini_configured: boolean
  gemini_reachable?: boolean | null
  gemini_status: string
  deterministic_fallback_ready: boolean
  chat_endpoint: string
  model: string
  mcp_server: string
  error?: string | null
}

// ─── API Client Methods ─────────────────────────────────────────────────────

export const api = {
  health: () => request<HealthResponse>('/api/health'),

  shops: () => request<ShopSummary[]>('/api/shops'),

  syncPush: (changes: unknown[]) =>
    request<SyncPushResponse>('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({ changes }),
    }),

  syncPull: (since: string) =>
    request<SyncPullResponse>(`/api/sync/pull?since=${encodeURIComponent(since)}`),

  assistant: (shopId: string, message: string, context: unknown) =>
    request<AssistantResponse>(`/api/shops/${encodeURIComponent(shopId)}/assistant`, {
      method: 'POST',
      body: JSON.stringify({ message, context }),
    }),

  // Business Domain APIs
  dashboardSummary: (outletId: string, referenceDate?: string) => {
    const params = new URLSearchParams({ outlet_id: outletId })
    if (referenceDate) params.append('reference_date', referenceDate)
    return request<DashboardSummaryResponse>(`/api/v1/dashboard/summary?${params.toString()}`)
  },

  outletInventory: (
    outletId: string,
    params?: { category?: string; include_out_of_stock?: boolean; limit?: number; offset?: number }
  ) => {
    const q = new URLSearchParams()
    if (params?.category) q.append('category', params.category)
    if (params?.include_out_of_stock !== undefined) {
      q.append('include_out_of_stock', String(params.include_out_of_stock))
    }
    if (params?.limit !== undefined) q.append('limit', String(params.limit))
    if (params?.offset !== undefined) q.append('offset', String(params.offset))
    const qs = q.toString() ? `?${q.toString()}` : ''
    return request<OutletInventoryResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/inventory${qs}`)
  },

  createProduct: (outletId: string, data: ProductCreateRequest) =>
    request<ProductWriteResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/products`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateProduct: (outletId: string, productId: string, data: ProductUpdateRequest) =>
    request<ProductWriteResponse>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/products/${encodeURIComponent(productId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(data),
      }
    ),

  createBatch: (outletId: string, data: BatchCreateRequest) =>
    request<BatchWriteResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/batches`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  createSale: (outletId: string, data: SaleCreateRequest) =>
    request<SaleCreateResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/sales`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  outletSales: (outletId: string, params?: { limit?: number; start_date?: string }) => {
    const q = new URLSearchParams()
    if (params?.limit !== undefined) q.append('limit', String(params.limit))
    if (params?.start_date) q.append('start_date', params.start_date)
    const qs = q.toString() ? `?${q.toString()}` : ''
    return request<OutletSalesListResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/sales${qs}`)
  },

  outletForecasts: (outletId: string, params?: { horizon_days?: number; only_stocked?: boolean }) => {
    const q = new URLSearchParams()
    if (params?.horizon_days !== undefined) q.append('horizon_days', String(params.horizon_days))
    if (params?.only_stocked !== undefined) q.append('only_stocked', String(params.only_stocked))
    const qs = q.toString() ? `?${q.toString()}` : ''
    return request<OutletForecastsResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/forecasts${qs}`)
  },

  reorderRecommendations: (
    outletId: string,
    params?: { planning_days?: number; safety_stock_days?: number }
  ) => {
    const q = new URLSearchParams()
    if (params?.planning_days !== undefined) q.append('planning_days', String(params.planning_days))
    if (params?.safety_stock_days !== undefined) q.append('safety_stock_days', String(params.safety_stock_days))
    const qs = q.toString() ? `?${q.toString()}` : ''
    return request<ReorderRecommendationsResponse>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/reorder-recommendations${qs}`
    )
  },

  expiryBatches: (
    outletId: string,
    params?: { days?: number; status_filter?: string; reference_date?: string }
  ) => {
    const q = new URLSearchParams({ outlet_id: outletId })
    if (params?.days !== undefined) q.append('days', String(params.days))
    if (params?.status_filter) q.append('status_filter', params.status_filter)
    if (params?.reference_date) q.append('reference_date', params.reference_date)
    return request<ExpiryBatchesResponse>(`/api/v1/expiry/batches?${q.toString()}`)
  },

  salesTrend: (
    outletId: string,
    params?: { days?: number; end_date?: string }
  ) => {
    const q = new URLSearchParams({ outlet_id: outletId })
    if (params?.days !== undefined) q.append('days', String(params.days))
    if (params?.end_date) q.append('end_date', params.end_date)
    return request<SalesTrendResponse>(`/api/v1/reports/sales-trend?${q.toString()}`)
  },

  setAuthToken,
  getAuthToken,
  clearAuthToken,

  authLogin: (credentials: { username: string; password: string }) => {
    return request<{ success: boolean; access_token?: string; token_type?: string; user?: any; error?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    })
  },

  authRegister: (data: any) => {
    return request<{ success: boolean; access_token?: string; token_type?: string; user?: any; error?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  },

  authBranches: () => {
    return request<{
      success: boolean
      branches: Array<{
        outlet_id: string
        outlet_name: string
        outlet_type: string
        country?: string
        district?: string
        city?: string
        zone_id?: string
        zone_name?: string
        neighbourhood?: string
        area?: string
        area_type?: string
        business_size?: string
        has_refrigeration?: boolean
        initial_budget_bdt?: number | null
        business_start_date?: string | null
        role: string
        is_primary: boolean
      }>
    }>('/api/auth/branches')
  },

  addBranch: (data: {
    name: string
    country?: string
    district?: string
    city?: string
    zone_id?: string
    area?: string
    area_type?: string
    business_size?: string
    has_refrigeration?: boolean
  }) => {
    return request<{ success: boolean; outlet_id: string; outlet_name: string }>(
      '/api/auth/branches',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    )
  },

  quarantineExpiryBatch: (batchId: string, outletId: string) => {
    const q = new URLSearchParams({ outlet_id: outletId })
    return request<{
      success: boolean
      batch_id: string
      outlet_id: string
      wasted_quantity: number
      wastage_value_bdt?: number
      batch_status: string
    }>(`/api/v1/expiry/batches/${encodeURIComponent(batchId)}/quarantine?${q.toString()}`, {
      method: 'POST',
    })
  },

  ledgerSummary: (outletId: string) =>
    request<LedgerSummaryApiResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/ledger/summary`),

  outletCredits: (outletId: string) =>
    request<CustomerCreditListApiResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/credits`),

  createCredit: (
    outletId: string,
    data: {
      idempotency_key: string
      customer_name: string
      customer_phone?: string | null
      amount_bdt: number | string
      description?: string | null
      due_date?: string | null
      is_opening_balance?: boolean
      opening_balance_date?: string | null
    }
  ) =>
    request<{ success: boolean; idempotent_replay: boolean; item: CustomerCreditApiItem }>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/credits`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  payCredit: (
    outletId: string,
    creditId: string,
    data: {
      idempotency_key: string
      amount_bdt: number | string
      expected_version?: number
      note?: string
    }
  ) =>
    request<{ success: boolean; idempotent_replay: boolean; item: CustomerCreditApiItem }>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/credits/${encodeURIComponent(creditId)}/pay`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  logCreditSms: (outletId: string, creditId: string, customerPhone?: string) =>
    request<{ success: boolean; idempotent_replay: boolean; item: CustomerCreditApiItem }>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/credits/${encodeURIComponent(creditId)}/sms`,
      { method: 'POST', body: JSON.stringify({ customer_phone: customerPhone }) }
    ),

  outletSupplierDues: (outletId: string) =>
    request<SupplierDueListApiResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/supplier-dues`),

  createSupplierDue: (
    outletId: string,
    data: {
      idempotency_key: string
      supplier_name: string
      company_name: string
      supplier_phone?: string | null
      amount_bdt: number | string
      due_date?: string | null
      is_opening_balance?: boolean
      opening_balance_date?: string | null
      note?: string | null
    }
  ) =>
    request<{ success: boolean; idempotent_replay: boolean; item: SupplierDueApiItem }>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/supplier-dues`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  paySupplierDue: (
    outletId: string,
    dueId: string,
    data: {
      idempotency_key: string
      amount_bdt: number | string
      expected_version?: number
      note?: string
    }
  ) =>
    request<{ success: boolean; idempotent_replay: boolean; item: SupplierDueApiItem }>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/supplier-dues/${encodeURIComponent(dueId)}/pay`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  outletExpenses: (outletId: string) =>
    request<ExpenseListApiResponse>(`/api/v1/outlets/${encodeURIComponent(outletId)}/expenses`),

  createExpense: (
    outletId: string,
    data: {
      idempotency_key: string
      category: string
      title: string
      amount_bdt: number | string
      expense_date?: string | null
      is_opening_balance?: boolean
      note?: string | null
    }
  ) =>
    request<{ success: boolean; idempotent_replay: boolean; item: ExpenseApiItem }>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/expenses`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  applyOpeningBalances: (outletId: string, data: OpeningBalancesApiRequest) =>
    request<{
      success: boolean
      idempotent_replay: boolean
      outlet_id: string
      business_start_date: string
      created_products_count: number
      created_batches_count: number
      created_credits_count: number
      created_supplier_dues_count: number
      opening_customer_dues_bdt: number
      opening_supplier_dues_bdt: number
      onboarding_completed: boolean
      onboarding_status: string
    }>(`/api/v1/outlets/${encodeURIComponent(outletId)}/opening-balances`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  syncLedger: (outletId: string, operations: LedgerSyncOperationApi[]) =>
    request<LedgerSyncResponseApi>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/ledger/sync`,
      { method: 'POST', body: JSON.stringify({ operations }) }
    ),

  aiHealth: (probe = false) =>
    request<AIHealthResponse>(`/api/ai/health${probe ? '?probe=true' : ''}`),

  completeOnboarding: () => {
    return request<any>('/api/auth/onboarding/complete', {
      method: 'POST',
    })
  },

  coldStartRecommendations: (outletId: string, data: ColdStartRecommendationsRequest) => {
    return request<ColdStartRecommendationsResponse>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/cold-start-recommendations`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    )
  },

  applyStarterAssortment: (outletId: string, data: StarterAssortmentApplyRequest) => {
    return request<StarterAssortmentApplyResponse>(
      `/api/v1/outlets/${encodeURIComponent(outletId)}/starter-assortment/apply`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    )
  },

  authProfile: () => {
    return request<any>('/api/auth/me')
  },

  aiChat: (question: string, outletId?: string) => {
    return request<{
      success: boolean
      reply: string
      tools_used: string[]
      outlet_id: string
      outlet_name?: string
      provider?: 'gemini_live' | 'deterministic_mcp' | 'error'
      data_verified?: boolean
      gemini_configured?: boolean
      error?: string
    }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ question, outlet_id: outletId }),
    })
  },
}
