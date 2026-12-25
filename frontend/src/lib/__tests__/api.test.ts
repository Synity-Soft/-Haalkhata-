import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  api,
  AUDITED_SHOP_MAPPINGS,
  getAuditedOutletId,
  type DashboardSummaryResponse,
  type OutletInventoryResponse,
  type ExpiryBatchesResponse,
  type SalesTrendResponse,
} from '../api'

describe('Audited Shop Mapping (Stage 4.7.1 & Stage 4.9)', () => {
  it('maps shop-garment-01 to OUT003', () => {
    expect(AUDITED_SHOP_MAPPINGS['shop-garment-01']).toBe('OUT003')
    expect(getAuditedOutletId('shop-garment-01')).toBe('OUT003')
  })

  it('maps shop-affluent-01 to OUT002', () => {
    expect(AUDITED_SHOP_MAPPINGS['shop-affluent-01']).toBe('OUT002')
    expect(getAuditedOutletId('shop-affluent-01')).toBe('OUT002')
  })

  it('passes through canonical outlet IDs starting with OUT', () => {
    expect(getAuditedOutletId('OUT001')).toBe('OUT001')
    expect(getAuditedOutletId('OUT003')).toBe('OUT003')
  })

  it('does NOT invent mappings for unsupported shops', () => {
    // shop-student-01 is not in the audited mapping for Stage 4.9 frontend
    expect(getAuditedOutletId('shop-student-01')).toBeNull()
    expect(getAuditedOutletId('shop-unknown')).toBeNull()
    expect(getAuditedOutletId('')).toBeNull()
  })
})

describe('Business API Client Methods', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('calls dashboardSummary with outlet_id and parses response', async () => {
    const mockSummary: Partial<DashboardSummaryResponse> = {
      outlet_id: 'OUT003',
      outlet_name: 'Bazar Grocery 003',
      distinct_stocked_products: 91,
      total_registered_products: 117,
      available_inventory_by_unit: { kg: 6400.0, litre: 1780.0 },
      low_stock_products_count: 26,
      low_stock_threshold_basis: 'reorder_point',
      batches_expiring_7d: 1,
      batches_expiring_30d: 15,
      batches_expired_with_stock: 441,
      sales_revenue_bdt: 1438165.97,
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockSummary,
    } as any)

    const res = await api.dashboardSummary('OUT003')
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/dashboard/summary?outlet_id=OUT003'),
      expect.any(Object)
    )
    expect(res.outlet_id).toBe('OUT003')
    expect(res.distinct_stocked_products).toBe(91)
    expect(res.low_stock_products_count).toBe(26)
    expect(res.available_inventory_by_unit.kg).toBe(6400.0)
  })

  it('calls outletInventory with query params and parses response', async () => {
    const mockInventory: Partial<OutletInventoryResponse> = {
      outlet_id: 'OUT003',
      outlet_name: 'Bazar Grocery 003',
      total_matching_products: 91,
      limit: 50,
      offset: 0,
      items: [
        {
          product_id: 'PRD004',
          product_name: 'Masoor dal',
          product_name_bn: 'মসুর ডাল',
          category: 'Lentils and pulses',
          unit: 'kg',
          available_quantity: 350.0,
          active_batch_count: 13,
          selling_price_bdt: 151.0,
          purchase_cost_bdt: 130.0,
          is_low_stock: false,
          nearest_expiry_date: '2026-11-20',
        },
      ],
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockInventory,
    } as any)

    const res = await api.outletInventory('OUT003', { limit: 50, category: 'Lentils and pulses' })
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/outlets/OUT003/inventory?category=Lentils+and+pulses&limit=50'),
      expect.any(Object)
    )
    expect(res.total_matching_products).toBe(91)
    expect(res.items[0].product_id).toBe('PRD004')
    expect(res.items[0].unit).toBe('kg')
  })

  it('calls expiryBatches and segregates upcoming vs expired batches', async () => {
    const mockExpiry: Partial<ExpiryBatchesResponse> = {
      outlet_id: 'OUT003',
      reference_date: '2026-11-16',
      days_horizon: 30,
      summary: {
        upcoming_batches_count: 15,
        upcoming_cost_exposure_bdt: 173655.40,
        expired_batches_count: 441,
        expired_cost_exposure_bdt: 4819741.0,
      },
      upcoming_batches: [
        {
          batch_id: 'BAT001',
          product_id: 'PRD004',
          product_name: 'Masoor dal',
          category: 'Lentils and pulses',
          unit: 'kg',
          remaining_quantity: 35.0,
          expiry_date: '2026-11-20',
          days_remaining: 4,
          unit_cost_bdt: 130.0,
          total_cost_exposure_bdt: 4550.0,
          status: 'upcoming',
        },
      ],
      expired_batches: [
        {
          batch_id: 'BAT002',
          product_id: 'PRD010',
          product_name: 'Soybean Oil',
          category: 'Cooking oil',
          unit: 'litre',
          remaining_quantity: 10.0,
          expiry_date: '2026-11-01',
          days_remaining: -15,
          unit_cost_bdt: 180.0,
          total_cost_exposure_bdt: 1800.0,
          status: 'expired',
        },
      ],
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockExpiry,
    } as any)

    const res = await api.expiryBatches('OUT003', { days: 30 })
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/expiry/batches?outlet_id=OUT003&days=30'),
      expect.any(Object)
    )
    expect(res.summary.upcoming_batches_count).toBe(15)
    expect(res.summary.expired_batches_count).toBe(441)
    expect(res.upcoming_batches[0].status).toBe('upcoming')
    expect(res.expired_batches[0].status).toBe('expired')
    expect(res.expired_batches[0].days_remaining).toBeLessThan(0)
  })

  it('calls salesTrend and preserves 30-day timeline', async () => {
    const mockTrend: Partial<SalesTrendResponse> = {
      outlet_id: 'OUT003',
      start_date: '2026-10-17',
      end_date: '2026-11-15',
      days: 30,
      total_revenue_bdt: 1438165.97,
      average_daily_revenue_bdt: 47938.87,
      total_transactions: 1250,
      trend: [
        {
          date: '2026-10-17',
          revenue_bdt: 49120.50,
          transaction_count: 86,
          line_items_count: 182,
          units_sold_by_unit: { kg: 215.5, litre: 62.0 },
        },
      ],
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockTrend,
    } as any)

    const res = await api.salesTrend('OUT003', { days: 30 })
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/reports/sales-trend?outlet_id=OUT003&days=30'),
      expect.any(Object)
    )
    expect(res.days).toBe(30)
    expect(res.total_revenue_bdt).toBe(1438165.97)
    expect(res.trend[0].date).toBe('2026-10-17')
  })

  it('throws informative error on API failure', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      text: async () => 'Outlet not found',
    } as any)

    await expect(api.dashboardSummary('OUT999')).rejects.toThrow('API error 404: Outlet not found')
  })

  it('calls Phase 2 transactional & forecasting endpoints correctly', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, transaction_id: 'TX1', items: [] }),
    } as any)

    await api.createProduct('OUT-DEMO-OWNER', {
      product_name: 'Miniket Rice',
      category: 'Rice and staples',
      unit: 'kg',
      selling_price_bdt: 78,
      purchase_cost_bdt: 68,
      initial_quantity: 25,
    })
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/outlets/OUT-DEMO-OWNER/products'),
      expect.objectContaining({ method: 'POST' })
    )

    await api.createSale('OUT-DEMO-OWNER', {
      items: [{ product_id: 'PRD001', quantity: 2 }],
      payment_method: 'Cash',
      client_transaction_id: 'CLIENT-TX-1',
    })
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/outlets/OUT-DEMO-OWNER/sales'),
      expect.objectContaining({ method: 'POST' })
    )

    await api.reorderRecommendations('OUT-DEMO-OWNER', { planning_days: 7, safety_stock_days: 3 })
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/outlets/OUT-DEMO-OWNER/reorder-recommendations?planning_days=7&safety_stock_days=3'),
      expect.any(Object)
    )
  })
})

describe('Phase 3 Step 2.2C.2 Cold-Start API Client Methods', () => {
  const originalLocalStorage = globalThis.localStorage
  let storageData: Record<string, string>

  beforeEach(() => {
    vi.restoreAllMocks()
    storageData = {}
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => (k in storageData ? storageData[k] : null),
        setItem: (k: string, v: string) => {
          storageData[k] = String(v)
        },
        removeItem: (k: string) => {
          delete storageData[k]
        },
      },
    })
  })

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: originalLocalStorage,
    })
  })

  it('posts cold-start recommendations with JWT header, JSON payload, and parses response', async () => {
    api.setAuthToken('jwt-test-token-123')

    const mockResponse = {
      success: true,
      outlet_id: 'OUT-NEW001',
      outlet_name: 'Dhaka New Grocery',
      snapshot_id: 'snap-123',
      snapshot_expires_at: '2026-12-27T00:00:00Z',
      recommendation_token: 'tok.abc.sig',
      editable_budget_suggestion: {
        business_size: 'Small',
        suggested_product_budget_bdt: 30000,
        requires_explicit_confirmation: true,
        is_editable: true,
        scope_notice: 'Opening merchandise purchasing budget only.',
        basis: '365d synthetic benchmark 5-day COGS median',
      },
      location_context: {
        country: 'Bangladesh',
        city: 'Dhaka',
        zone_id: 'DHA-01',
        zone_name: 'Central Dhaka',
        neighbourhood: 'Dhanmondi',
        geographic_role_only: true,
      },
      matching_profile: {
        area_type: 'Middle-income residential',
        business_size: 'Small',
        has_refrigeration: false,
        cohort_tier: 'TIER_1_EXACT_PEER',
        target_cell_outlet_count: 8,
        cohort_outlet_count: 8,
        cohort_confidence: 'STANDARD',
        scale_ratio: 1.0,
        fallback_reason: null,
      },
      benchmark_source: {
        artifact_schema_version: '1.0',
        source_window: 'DataSets/sales.csv:2025-11-16..2026-11-15:365d',
        window_isolation_policy: 'exclusive_365d_csv',
        supplier_constraint_applied: false,
      },
      budget_summary: {
        budget_confirmed: true,
        initial_product_budget_bdt: 30000,
        initial_product_budget_poisha: 3000000,
        estimated_total_investment_bdt: 28500,
        estimated_total_investment_poisha: 2850000,
        remaining_budget_bdt: 1500,
        remaining_budget_poisha: 150000,
        base_coverage_days: 5,
        coverage_days_applied: 5,
        budget_adequacy: 'ADEQUATE',
        total_skus_recommended: 1,
        essential_categories_covered: ['Rice and grains'],
        essential_categories_missing: [],
        excluded_invalid_cost_count: 0,
        excluded_refrigeration_count: 2,
        excluded_shelf_life_review_count: 1,
        excluded_insufficient_peer_demand_count: 0,
      },
      items: [
        {
          product_id: 'PRD001',
          product_name: 'Miniket Rice',
          product_name_bn: 'মিনিকেট চাল',
          category: 'Rice and grains',
          subcategory: 'Rice',
          is_essential_item: true,
          priority_tier: 'ESSENTIAL_CORE',
          cohort_outlet_count: 8,
          product_stocking_outlet_count: 8,
          stocking_penetration_pct: 100,
          peer_conditional_daily_velocity: 4.5,
          expected_new_shop_daily_demand: 4.5,
          demand_confidence: 'COHORT_ESTIMATE',
          score: 0.91,
          suggested_coverage_days: 5,
          recommended_initial_qty: 23,
          unit: 'kg',
          estimated_unit_cost_bdt: 68,
          estimated_total_cost_bdt: 1564,
          estimated_unit_cost_poisha: 6800,
          estimated_total_cost_poisha: 156400,
          perishable_status: 'Non-perishable',
          typical_shelf_life_days: 365,
          storage_type: 'Ambient',
          storage_warning: null,
          explanation: 'Essential staple SKU',
          data_provenance: 'synthetic_benchmark_cohort',
        },
      ],
      manual_review_items: [],
      warnings: [],
      data_provenance: 'synthetic_benchmark_cohort',
      seasonal_uplift_applied: false,
      budget_scope_notice: 'Opening merchandise budget only.',
      provenance_notice: 'Synthetic benchmark cohort estimate.',
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResponse,
    } as any)

    const res = await api.coldStartRecommendations('OUT-NEW001', {
      budget_confirmed: true,
      initial_product_budget_bdt: '30000.00',
      base_coverage_days: 5,
      zone_id: 'DHA-01',
      neighbourhood: 'Dhanmondi',
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(url).toContain('/api/v1/outlets/OUT-NEW001/cold-start-recommendations')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer jwt-test-token-123',
    })
    expect(JSON.parse(init.body)).toEqual({
      budget_confirmed: true,
      initial_product_budget_bdt: '30000.00',
      base_coverage_days: 5,
      zone_id: 'DHA-01',
      neighbourhood: 'Dhanmondi',
    })
    expect(res.snapshot_id).toBe('snap-123')
    expect(res.recommendation_token).toBe('tok.abc.sig')
    expect(res.items[0].recommended_initial_qty).toBe(23)
  })

  it('posts starter assortment apply with JWT header, payload, and parses response', async () => {
    api.setAuthToken('jwt-apply-token')

    const mockApplyRes = {
      success: true,
      idempotent_replay: false,
      outlet_id: 'OUT-NEW001',
      user_id: 'user-1',
      snapshot_id: 'snap-123',
      idempotency_key: 'idem-uuid-1',
      confirmed_initial_budget_bdt: 30000,
      confirmed_initial_budget_poisha: 3000000,
      total_allocated_cost_bdt: 1564,
      total_allocated_cost_poisha: 156400,
      confirm_stock_received: false,
      created_products_count: 1,
      existing_products_skipped_count: 0,
      created_batches_count: 0,
      onboarding_completed: true,
      onboarding_status: 'completed',
      warnings: [],
      items: [
        {
          product_id: 'PRD001',
          outlet_product_id: 'OP-1',
          product_name: 'Miniket Rice',
          recommended_qty: 23,
          unit_cost_bdt: 68,
          selling_price_bdt: 76,
          purchase_cost_poisha: 6800,
          selling_price_poisha: 7600,
          average_daily_demand: 0,
          available_stock: 0,
          batch_id: null,
          created_catalog_entry: true,
        },
      ],
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockApplyRes,
    } as any)

    const payload = {
      recommendation_token: 'tok.abc.sig',
      idempotency_key: 'idem-uuid-1',
      budget_confirmed: true,
      initial_product_budget_bdt: 30000,
      confirm_stock_received: false,
      items: [
        {
          product_id: 'PRD001',
          recommended_qty: 23,
          unit_cost_bdt: 68,
          selling_price_bdt: 76,
          received_qty: 0,
        },
      ],
    }

    const res = await api.applyStarterAssortment('OUT-NEW001', payload)

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(url).toContain('/api/v1/outlets/OUT-NEW001/starter-assortment/apply')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer jwt-apply-token',
    })
    expect(JSON.parse(init.body)).toEqual(payload)
    expect(res.idempotent_replay).toBe(false)
    expect(res.created_products_count).toBe(1)
    expect(res.created_batches_count).toBe(0)
    expect(res.items[0].average_daily_demand).toBe(0)
    expect(res.onboarding_completed).toBe(true)
  })
})
