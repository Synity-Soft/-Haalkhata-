import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  api,
  type ColdStartRecommendationsResponse,
  type StarterAssortmentApplyResponse,
  type StarterProductRecommendation,
} from '@/lib/api'
import type { AuthBranch, AuthUser } from '@/types'
import {
  applyBackendProfileToUser,
  applyCompletionFromStarterApplyResponse,
  buildCanonicalOptionsFromResponse,
  createRetuneTracker,
  executeManualOnboardingSkip,
  executeStarterApplySubmission,
  isEligibleForStarterFlow,
  isRecommendationStaleForInputs,
  normalizeStarterSubcategory,
  partitionStarterItemsBySubcategory,
  performApplyOnboardingSync,
  performManualOnboardingComplete,
  refreshVerifiedProfileForUser,
  resolveBranchSwitchState,
  selectInitialStarterProductIds,
  shouldShowStarterResumeLink,
  toggleStarterSkuSelection,
  validateAndBuildStarterApplyPayload,
  validateRecommendationInputs,
  validateStarterApplyResponse,
  withReceivedQtyOverride,
} from '../starterUi'

function makeItem(
  overrides: Partial<StarterProductRecommendation>
): StarterProductRecommendation {
  return {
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
    recommended_initial_qty: 10,
    unit: 'kg',
    estimated_unit_cost_bdt: 68,
    estimated_total_cost_bdt: 680,
    estimated_unit_cost_poisha: 6800,
    estimated_total_cost_poisha: 68000,
    perishable_status: 'Non-perishable',
    typical_shelf_life_days: 365,
    storage_type: 'Ambient',
    storage_warning: null,
    explanation: 'Essential staple SKU',
    data_provenance: 'synthetic_benchmark_cohort',
    ...overrides,
  }
}

function makeRecommendation(
  overrides?: Partial<ColdStartRecommendationsResponse>
): ColdStartRecommendationsResponse {
  return {
    success: true,
    outlet_id: 'OUT-NEW001',
    outlet_name: 'Dhaka New Shop',
    snapshot_id: 'SNAP-001',
    snapshot_expires_at: '2026-12-27T00:00:00Z',
    recommendation_token: 'tok.snap.001',
    editable_budget_suggestion: {
      business_size: 'Small',
      suggested_product_budget_bdt: 30000,
      requires_explicit_confirmation: true,
      is_editable: true,
      scope_notice: 'Opening grocery merchandise budget only.',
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
      estimated_total_investment_bdt: 1380,
      estimated_total_investment_poisha: 138000,
      remaining_budget_bdt: 28620,
      remaining_budget_poisha: 2862000,
      base_coverage_days: 5,
      coverage_days_applied: 5,
      budget_adequacy: 'ADEQUATE',
      total_skus_recommended: 2,
      essential_categories_covered: ['Rice and grains'],
      essential_categories_missing: [],
      excluded_invalid_cost_count: 0,
      excluded_refrigeration_count: 0,
      excluded_shelf_life_review_count: 0,
      excluded_insufficient_peer_demand_count: 0,
    },
    items: [
      makeItem({
        product_id: 'PRD001',
        product_name: 'Miniket Rice',
        subcategory: 'Rice',
        recommended_initial_qty: 10,
        estimated_unit_cost_bdt: 68,
        estimated_unit_cost_poisha: 6800,
        estimated_total_cost_bdt: 680,
        estimated_total_cost_poisha: 68000,
      }),
      makeItem({
        product_id: 'PRD002',
        product_name: 'Chinigura Rice',
        subcategory: 'Rice',
        priority_tier: 'HIGH_TURNOVER_EXPANSION',
        recommended_initial_qty: 5,
        estimated_unit_cost_bdt: 140,
        estimated_unit_cost_poisha: 14000,
        estimated_total_cost_bdt: 700,
        estimated_total_cost_poisha: 70000,
      }),
    ],
    manual_review_items: [],
    warnings: [],
    data_provenance: 'synthetic_benchmark_cohort',
    seasonal_uplift_applied: false,
    budget_scope_notice: 'Opening merchandise budget only.',
    provenance_notice: 'Synthetic benchmark estimate.',
    ...overrides,
  }
}

describe('Smart Shop Starter UI Helpers & Workflows (Step 3.2.2C.3)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('Recommendation Input Validation', () => {
    it('rejects zero, negative, >2 decimal budgets, missing confirmation, and out-of-range coverage', () => {
      expect(
        validateRecommendationInputs({ budgetBdt: '0', budgetConfirmed: true, baseCoverageDays: 5 })
          .valid
      ).toBe(false)
      expect(
        validateRecommendationInputs({ budgetBdt: -500, budgetConfirmed: true, baseCoverageDays: 5 })
          .valid
      ).toBe(false)
      expect(
        validateRecommendationInputs({
          budgetBdt: '1000.123',
          budgetConfirmed: true,
          baseCoverageDays: 5,
        }).valid
      ).toBe(false)
      expect(
        validateRecommendationInputs({ budgetBdt: 500.005, budgetConfirmed: true, baseCoverageDays: 5 })
          .valid
      ).toBe(false)
      expect(
        validateRecommendationInputs({
          budgetBdt: '30000',
          budgetConfirmed: false,
          baseCoverageDays: 5,
        }).valid
      ).toBe(false)
      expect(
        validateRecommendationInputs({ budgetBdt: '30000', budgetConfirmed: true, baseCoverageDays: 2 })
          .valid
      ).toBe(false)
      expect(
        validateRecommendationInputs({
          budgetBdt: '30000',
          budgetConfirmed: true,
          baseCoverageDays: 15,
        }).valid
      ).toBe(false)
      expect(
        validateRecommendationInputs({
          budgetBdt: '30000',
          budgetConfirmed: true,
          baseCoverageDays: 5.5,
        }).valid
      ).toBe(false)

      expect(
        validateRecommendationInputs({ budgetBdt: '30000', budgetConfirmed: true, baseCoverageDays: 3 })
          .valid
      ).toBe(true)
      expect(
        validateRecommendationInputs({
          budgetBdt: '30000.50',
          budgetConfirmed: true,
          baseCoverageDays: 14,
        }).valid
      ).toBe(true)
    })
  })

  describe('Pass 1 SKU Constraint & Fail-Safe Subcategory Handling', () => {
    it('rejects missing, empty, whitespace, and sentinel subcategories without silent grouping', () => {
      expect(normalizeStarterSubcategory('').valid).toBe(false)
      expect(normalizeStarterSubcategory('   ').valid).toBe(false)
      expect(normalizeStarterSubcategory(null).valid).toBe(false)
      expect(normalizeStarterSubcategory('unknown').valid).toBe(false)
      expect(normalizeStarterSubcategory('N/A').valid).toBe(false)
      expect(normalizeStarterSubcategory('none').valid).toBe(false)
      expect(normalizeStarterSubcategory(' Rice ').key).toBe('rice')

      const mixedItems = [
        makeItem({ product_id: 'PRD001', subcategory: 'Rice' }),
        makeItem({ product_id: 'PRD002', subcategory: 'Rice' }),
        makeItem({ product_id: 'PRD003', subcategory: '' }),
        makeItem({ product_id: 'PRD004', subcategory: 'unknown' }),
      ]
      const { selectableItems, invalidSubcategoryItems } =
        partitionStarterItemsBySubcategory(mixedItems)
      expect(selectableItems.map((i) => i.product_id)).toEqual(['PRD001', 'PRD002'])
      expect(invalidSubcategoryItems.map((i) => i.product_id)).toEqual(['PRD003', 'PRD004'])

      // Initial defaults keep max 1 per valid subcategory and exclude invalid subcategory rows
      expect(selectInitialStarterProductIds(mixedItems)).toEqual(['PRD001'])

      // Refuses selecting item missing valid subcategory
      const badToggle = toggleStarterSkuSelection(['PRD001'], 'PRD003', mixedItems)
      expect(badToggle.selectedIds).toEqual(['PRD001'])
      expect(badToggle.error).toMatch(/missing or invalid subcategory/i)
    })

    it('replaces existing SKU in same subcategory and rejects >1 selected SKU per subcategory on apply', () => {
      const rec = makeRecommendation()

      const swapped = toggleStarterSkuSelection(['PRD001'], 'PRD002', rec.items)
      expect(swapped.error).toBeNull()
      expect(swapped.replacedProductId).toBe('PRD001')
      expect(swapped.selectedIds).toEqual(['PRD002'])

      const multiSameSubcat = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001', 'PRD002'],
        overridesByProductId: {},
        confirmStockReceived: false,
        idempotencyState: { key: null, fingerprint: null },
      })
      expect(multiSameSubcat.valid).toBe(false)
      expect(multiSameSubcat.error).toMatch(/Maximum 1 SKU per subcategory/i)

      // Also rejects if an invalid-subcategory SKU is manually injected into selectedProductIds
      const invalidSubRec = makeRecommendation({
        items: [makeItem({ product_id: 'PRD999', subcategory: '' })],
      })
      const invalidSubApply = validateAndBuildStarterApplyPayload({
        recommendation: invalidSubRec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD999'],
        overridesByProductId: {},
        confirmStockReceived: false,
        idempotencyState: { key: null, fingerprint: null },
      })
      expect(invalidSubApply.valid).toBe(false)
      expect(invalidSubApply.error).toMatch(/missing or invalid subcategory/i)
    })
  })

  describe('Retune Lifecycle, Stale Snapshot Rejection, & Idempotency Reuse', () => {
    it('blocks old snapshot apply when budget or coverage inputs change', () => {
      const rec = makeRecommendation()
      expect(
        isRecommendationStaleForInputs(rec, {
          activeBudgetBdt: '30000.00',
          activeCoverageDays: 5,
          activeOutletId: 'OUT-NEW001',
        })
      ).toBe(false)

      // Budget changed -> blocked
      const staleBudget = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '32000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: {},
        confirmStockReceived: false,
        idempotencyState: { key: null, fingerprint: null },
      })
      expect(staleBudget.valid).toBe(false)
      expect(staleBudget.error).toMatch(/Generate a fresh recommendation snapshot/i)

      // Coverage changed -> blocked
      const staleCov = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 7,
        selectedProductIds: ['PRD001'],
        overridesByProductId: {},
        confirmStockReceived: false,
        idempotencyState: { key: null, fingerprint: null },
      })
      expect(staleCov.valid).toBe(false)
      expect(staleCov.error).toMatch(/Generate a fresh recommendation snapshot/i)
    })

    it('immediately invalidates prior snapshot on beginRetune and recovers loading state on branch change or overlap', () => {
      const tracker = createRetuneTracker()
      const rec1 = makeRecommendation({ snapshot_id: 'SNAP-1', recommendation_token: 'tok-1' })
      expect(tracker.getState().isLoading).toBe(false)

      const seq1 = tracker.beginRetune()
      expect(tracker.getState().isLoading).toBe(true)
      expect(tracker.completeRetune(seq1, rec1).accepted).toBe(true)
      expect(tracker.getState().isLoading).toBe(false)
      tracker.setIdempotencyState({ key: 'old-key', fingerprint: 'old-fp' })
      expect(tracker.getState().applyEligible).toBe(true)

      // Retune starts -> old snapshot immediately invalidated, idempotency cleared, and loading=true
      const seq2 = tracker.beginRetune()
      expect(tracker.getState().isLoading).toBe(true)
      expect(tracker.getState().applyEligible).toBe(false)
      expect(tracker.getState().recommendation).toBeNull()
      expect(tracker.getState().idempotencyState).toEqual({ key: null, fingerprint: null })

      // Newer request seq3 starts while seq2 is pending -> loading stays true until seq3 settles
      const seq3 = tracker.beginRetune()
      const rec3 = makeRecommendation({ snapshot_id: 'SNAP-3', recommendation_token: 'tok-3' })
      const staleComplete = tracker.completeRetune(seq2, rec1)
      expect(staleComplete.accepted).toBe(false)
      expect(staleComplete.state.isLoading).toBe(true)
      expect(tracker.getState().recommendation).toBeNull()

      const staleFail = tracker.failRetune(seq2)
      expect(staleFail.accepted).toBe(false)
      expect(staleFail.state.isLoading).toBe(true)

      // Only latest seq3 is accepted and clears loading state
      const acceptedSeq3 = tracker.completeRetune(seq3, rec3)
      expect(acceptedSeq3.accepted).toBe(true)
      expect(acceptedSeq3.state.isLoading).toBe(false)
      expect(tracker.getState().recommendation?.snapshot_id).toBe('SNAP-3')
      expect(tracker.getState().applyEligible).toBe(true)

      // Branch change while seq4 is in flight -> cancelRetune clears isLoading immediately and stale seq4 stays discarded
      const seq4 = tracker.beginRetune()
      expect(tracker.getState().isLoading).toBe(true)
      tracker.cancelRetune()
      expect(tracker.getState().isLoading).toBe(false)
      expect(tracker.getState().applyEligible).toBe(false)
      expect(tracker.getState().recommendation).toBeNull()

      const postCancelComplete = tracker.completeRetune(seq4, rec1)
      expect(postCancelComplete.accepted).toBe(false)
      expect(postCancelComplete.state.isLoading).toBe(false)
      expect(tracker.getState().recommendation).toBeNull()

      const postCancelFail = tracker.failRetune(seq4)
      expect(postCancelFail.accepted).toBe(false)
      expect(postCancelFail.state.isLoading).toBe(false)
    })

    it('resets budget confirmation and reloads or clears branch budget when selected branch changes', () => {
      const branches: AuthBranch[] = [
        {
          id: 'OUT-A',
          outlet_id: 'OUT-A',
          name: 'Branch A',
          initial_budget_bdt: 30000,
          is_primary: true,
        },
        {
          id: 'OUT-B',
          outlet_id: 'OUT-B',
          name: 'Branch B',
          initial_budget_bdt: 52000,
        },
        {
          id: 'OUT-C',
          outlet_id: 'OUT-C',
          name: 'Branch C',
          initial_budget_bdt: null,
        },
      ]
      const tracker = createRetuneTracker()
      const recA = makeRecommendation({ outlet_id: 'OUT-A' })
      const seq = tracker.beginRetune()
      tracker.completeRetune(seq, recA)
      expect(tracker.getState().applyEligible).toBe(true)

      // Switching from Branch A to Branch B resets budgetConfirmed, loads 52000, and clears stale snapshot
      const toB = resolveBranchSwitchState(branches, 'OUT-B', tracker)
      expect(toB.selectedOutletId).toBe('OUT-B')
      expect(toB.budgetConfirmed).toBe(false)
      expect(toB.budgetInputBdt).toBe('52000')
      expect(toB.isLoadingRecs).toBe(false)
      expect(tracker.getState().applyEligible).toBe(false)
      expect(tracker.getState().recommendation).toBeNull()

      // Newly selected branch cannot generate recommendations until explicitly confirmed again
      expect(
        validateRecommendationInputs({
          budgetBdt: toB.budgetInputBdt,
          budgetConfirmed: toB.budgetConfirmed,
          baseCoverageDays: 5,
        }).valid
      ).toBe(false)

      // Switching to Branch C (no saved budget) clears budgetInputBdt instead of carrying over Branch B's 52000
      const toC = resolveBranchSwitchState(branches, 'OUT-C', tracker)
      expect(toC.budgetConfirmed).toBe(false)
      expect(toC.budgetInputBdt).toBe('')
    })

    it('uses response-sourced canonical options, reuses key on identical retries, and regenerates on changed payload', () => {
      vi.spyOn(globalThis.crypto, 'randomUUID')
        .mockReturnValueOnce('11111111-1111-4111-8111-111111111111')
        .mockReturnValueOnce('22222222-2222-4222-8222-222222222222')
        .mockReturnValueOnce('33333333-3333-4333-8333-333333333333')

      // Deliberately provide non-JWT token so canonical options MUST come strictly from API response
      const rec = makeRecommendation({ recommendation_token: 'opaque.server.token' })
      const opts = buildCanonicalOptionsFromResponse(rec)
      expect(opts.approvedBudgetPoisha).toBe(3000000)
      expect(opts.approvedUnitCostsPoisha).toEqual({ PRD001: 6800, PRD002: 14000 })

      const firstBuild = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: { PRD001: { sellingPriceBdt: '60' } }, // Policy A below cost (68)
        confirmStockReceived: false,
        idempotencyState: { key: null, fingerprint: null },
      })
      expect(firstBuild.valid).toBe(true)
      expect(firstBuild.policyAWarnings).toHaveLength(1)
      expect(firstBuild.request?.items[0].recommended_qty).toBe(10)
      expect(firstBuild.request?.items[0].unit_cost_bdt).toBe('68.00')
      expect(firstBuild.request?.idempotency_key).toBe('11111111-1111-4111-8111-111111111111')

      // Identical retry preserves exact idempotency key
      const retryBuild = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000.00',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: { PRD001: { sellingPriceBdt: '60.00' } },
        confirmStockReceived: false,
        idempotencyState: firstBuild.nextIdempotencyState!,
      })
      expect(retryBuild.valid).toBe(true)
      expect(retryBuild.request?.idempotency_key).toBe('11111111-1111-4111-8111-111111111111')

      // Changed selling price on same snapshot -> mints a fresh idempotency key
      const changedPriceBuild = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: { PRD001: { sellingPriceBdt: '75.00' } },
        confirmStockReceived: false,
        idempotencyState: retryBuild.nextIdempotencyState!,
      })
      expect(changedPriceBuild.valid).toBe(true)
      expect(changedPriceBuild.request?.idempotency_key).toBe('22222222-2222-4222-8222-222222222222')

      // Changed product selection within same snapshot -> mints another fresh idempotency key
      const changedSkuBuild = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD002'],
        overridesByProductId: {},
        confirmStockReceived: false,
        idempotencyState: changedPriceBuild.nextIdempotencyState!,
      })
      expect(changedSkuBuild.valid).toBe(true)
      expect(changedSkuBuild.request?.idempotency_key).toBe('33333333-3333-4333-8333-333333333333')
    })

    it('rejects missing, empty, whitespace, and mismatched outlet IDs fail-closed', () => {
      const rec = makeRecommendation({ outlet_id: 'OUT-NEW001' })

      for (const badOutlet of ['', '   ', null, undefined, 'OUT-OTHER']) {
        expect(
          isRecommendationStaleForInputs(rec, {
            activeBudgetBdt: '30000',
            activeCoverageDays: 5,
            activeOutletId: badOutlet as any,
          })
        ).toBe(true)

        const applyRes = validateAndBuildStarterApplyPayload({
          recommendation: rec,
          applyEligible: true,
          outletId: (badOutlet ?? '') as string,
          activeBudgetBdt: '30000',
          activeCoverageDays: 5,
          selectedProductIds: ['PRD001'],
          overridesByProductId: {},
          confirmStockReceived: false,
          idempotencyState: { key: null, fingerprint: null },
        })
        expect(applyRes.valid).toBe(false)
        expect(applyRes.request).toBeUndefined()
      }

      const badRecOutlet = makeRecommendation({ outlet_id: '   ' })
      const missingRecOutletApply = validateAndBuildStarterApplyPayload({
        recommendation: badRecOutlet,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: {},
        confirmStockReceived: false,
        idempotencyState: { key: null, fingerprint: null },
      })
      expect(missingRecOutletApply.valid).toBe(false)
      expect(missingRecOutletApply.error).toMatch(/target outlet ID/i)
    })

    it('does not auto-populate today date on positive receipt quantity and requires explicit selection', () => {
      const rec = makeRecommendation()

      // Entering positive received quantity keeps batchReceivedDate undefined
      const enteredOverride = withReceivedQtyOverride(undefined, '5')
      expect(enteredOverride.receivedQty).toBe('5')
      expect(enteredOverride.batchReceivedDate).toBeUndefined()

      // Active stock receipt with omitted date fails until user explicitly picks a date
      const withoutDate = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: { PRD001: enteredOverride },
        confirmStockReceived: true,
        idempotencyState: { key: null, fingerprint: null },
        todayIso: '2026-12-26',
      })
      expect(withoutDate.valid).toBe(false)
      expect(withoutDate.error).toMatch(/Explicit receipt date/i)

      // Once user explicitly provides a valid date <= today, apply payload succeeds
      const withExplicitDate = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: {
          PRD001: { ...enteredOverride, batchReceivedDate: '2026-12-26' },
        },
        confirmStockReceived: true,
        idempotencyState: { key: null, fingerprint: null },
        todayIso: '2026-12-26',
      })
      expect(withExplicitDate.valid).toBe(true)
      expect(withExplicitDate.request?.items[0].received_qty).toBe(5)
      expect(withExplicitDate.request?.items[0].batch_received_date).toBe('2026-12-26')
    })

    it('requires explicit YYYY-MM-DD receipt date <= today for active receipt and strips dates when disabled', () => {
      const rec = makeRecommendation()

      const missingDate = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: { PRD001: { receivedQty: 5 } },
        confirmStockReceived: true,
        idempotencyState: { key: null, fingerprint: null },
        todayIso: '2026-12-26',
      })
      expect(missingDate.valid).toBe(false)
      expect(missingDate.error).toMatch(/YYYY-MM-DD/i)

      const futureDate = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: {
          PRD001: { receivedQty: 5, batchReceivedDate: '2026-12-27' },
        },
        confirmStockReceived: true,
        idempotencyState: { key: null, fingerprint: null },
        todayIso: '2026-12-26',
      })
      expect(futureDate.valid).toBe(false)
      expect(futureDate.error).toMatch(/cannot be later than today/i)

      const disabledReceipt = validateAndBuildStarterApplyPayload({
        recommendation: rec,
        applyEligible: true,
        outletId: 'OUT-NEW001',
        activeBudgetBdt: '30000',
        activeCoverageDays: 5,
        selectedProductIds: ['PRD001'],
        overridesByProductId: {
          PRD001: { receivedQty: 5, batchReceivedDate: '2026-12-25', expiryDate: '2027-06-01' },
        },
        confirmStockReceived: false,
        idempotencyState: { key: null, fingerprint: null },
        todayIso: '2026-12-26',
      })
      expect(disabledReceipt.valid).toBe(true)
      expect(disabledReceipt.request?.confirm_stock_received).toBe(false)
      expect(disabledReceipt.request?.items[0].received_qty).toBe(0)
      expect(disabledReceipt.request?.items[0].batch_received_date).toBeNull()
      expect(disabledReceipt.request?.items[0].expiry_date).toBeNull()
    })
  })

  describe('Manual Skip, AuthContext Synchronization, & Sidebar Resume Visibility', () => {
    const mapBranch = (b: any): AuthBranch => ({
      id: b.outlet_id || b.id,
      name: b.outlet_name || b.name,
      outlet_id: b.outlet_id || b.id,
      outlet_name: b.outlet_name || b.name,
      ...(b.initial_budget_bdt !== undefined ? { initial_budget_bdt: b.initial_budget_bdt } : {}),
      is_primary: Boolean(b.is_primary),
    })

    it('isolates manual skip to completeOnboarding only without calling cold-start endpoints', async () => {
      const coldStartSpy = vi.spyOn(api, 'coldStartRecommendations')
      const applySpy = vi.spyOn(api, 'applyStarterAssortment')
      const completeFn = vi.fn().mockResolvedValue({ success: true })

      const res = await executeManualOnboardingSkip({ completeOnboardingFn: completeFn })
      expect(res.success).toBe(true)
      expect(completeFn).toHaveBeenCalledTimes(1)
      expect(coldStartSpy).not.toHaveBeenCalled()
      expect(applySpy).not.toHaveBeenCalled()
    })

    it('fails closed on API failure and clears Sidebar resume link only upon authoritative completion', async () => {
      const storageMap: Record<string, string> = {}
      const storage = {
        getItem: (k: string) => (k in storageMap ? storageMap[k] : null),
        setItem: (k: string, v: string) => {
          storageMap[k] = v
        },
      }

      const newUser: AuthUser = {
        id: 'user-1',
        username: 'starter_user',
        shopkeeper_type: 'new',
        onboarding_status: 'pending_starter_kit',
        onboarding_completed: false,
      }
      expect(shouldShowStarterResumeLink(newUser)).toBe(true)

      // Tokenless manual skip -> must fail closed WITHOUT localStorage mutation
      const tokenlessApiSpy = vi.fn()
      const tokenless = await performManualOnboardingComplete({
        currentUser: newUser,
        hasAuthToken: false,
        completeOnboardingApi: tokenlessApiSpy,
        mapBranchFn: mapBranch,
        storage,
      })
      expect(tokenless.success).toBe(false)
      expect(tokenless.error).toMatch(/Authentication token/i)
      expect(tokenlessApiSpy).not.toHaveBeenCalled()
      expect(tokenless.user?.onboarding_completed).toBe(false)
      expect(shouldShowStarterResumeLink(tokenless.user)).toBe(true)
      expect(storageMap.hb_current_user).toBeUndefined()

      // Backend API failure -> must NOT mark completed and Sidebar resume link remains visible
      const failed = await performManualOnboardingComplete({
        currentUser: newUser,
        hasAuthToken: true,
        completeOnboardingApi: async () => {
          throw new Error('Server unreachable')
        },
        mapBranchFn: mapBranch,
        storage,
      })
      expect(failed.success).toBe(false)
      expect(failed.user?.onboarding_completed).toBe(false)
      expect(shouldShowStarterResumeLink(failed.user)).toBe(true)
      expect(storageMap.hb_current_user).toBeUndefined()

      // Backend returns authoritative UserProfileResponse -> updates state & hides Sidebar link
      const succeeded = await performManualOnboardingComplete({
        currentUser: newUser,
        hasAuthToken: true,
        completeOnboardingApi: async () => ({
          id: 'user-1',
          username: 'starter_user',
          shopkeeper_type: 'new',
          onboarding_status: 'completed',
          onboarding_completed: true,
          branches: [{ outlet_id: 'OUT-NEW001', outlet_name: 'Dhaka Shop', is_primary: true }],
        }),
        mapBranchFn: mapBranch,
        storage,
      })
      expect(succeeded.success).toBe(true)
      expect(succeeded.user?.onboarding_completed).toBe(true)
      expect(succeeded.user?.onboarding_status).toBe('completed')
      expect(shouldShowStarterResumeLink(succeeded.user)).toBe(false)
      expect(JSON.parse(storageMap.hb_current_user).onboarding_completed).toBe(true)
    })

    it('synchronizes AuthUser from /api/auth/me and apply responses while blocking existing shopkeepers', () => {
      const storageMap: Record<string, string> = {}
      const storage = {
        getItem: (k: string) => (k in storageMap ? storageMap[k] : null),
        setItem: (k: string, v: string) => {
          storageMap[k] = v
        },
      }

      const existingUser: AuthUser = {
        id: 'u-exist',
        username: 'exist_shop',
        shopkeeper_type: 'existing',
        onboarding_status: 'pending_existing_stock',
        onboarding_completed: false,
      }
      expect(isEligibleForStarterFlow(existingUser)).toBe(false)
      expect(shouldShowStarterResumeLink(existingUser)).toBe(false)

      const newUser: AuthUser = {
        id: 'u-new',
        username: 'new_shop',
        shopkeeper_type: 'new',
        onboarding_status: 'pending_starter_kit',
        onboarding_completed: false,
        branches: [{ id: 'OUT-NEW001', outlet_id: 'OUT-NEW001', name: 'Shop 1', initial_budget_bdt: 25000 }],
      }

      const fromApply = applyCompletionFromStarterApplyResponse(
        newUser,
        {
          success: true,
          idempotent_replay: false,
          outlet_id: 'OUT-NEW001',
          user_id: 'u-new',
          snapshot_id: 'SNAP-1',
          idempotency_key: 'k-1',
          confirmed_initial_budget_bdt: 30000,
          confirmed_initial_budget_poisha: 3000000,
          total_allocated_cost_bdt: 680,
          total_allocated_cost_poisha: 68000,
          confirm_stock_received: false,
          created_products_count: 1,
          existing_products_skipped_count: 0,
          created_batches_count: 0,
          onboarding_completed: true,
          onboarding_status: 'completed',
          warnings: [],
          items: [],
        } as StarterAssortmentApplyResponse,
        storage
      )
      expect(fromApply?.onboarding_completed).toBe(true)
      expect(fromApply?.branches?.[0].initial_budget_bdt).toBe(30000)
      expect(shouldShowStarterResumeLink(fromApply)).toBe(false)

      // Non-'completed' onboarding_status or missing status must NOT mark completed or mutate storage
      const isolatedStorageMap: Record<string, string> = {}
      const isolatedStorage = {
        getItem: (k: string) => (k in isolatedStorageMap ? isolatedStorageMap[k] : null),
        setItem: (k: string, v: string) => {
          isolatedStorageMap[k] = v
        },
      }
      const rejectedPendingStatus = applyCompletionFromStarterApplyResponse(
        newUser,
        {
          success: true,
          idempotent_replay: false,
          outlet_id: 'OUT-NEW001',
          user_id: 'u-new',
          snapshot_id: 'SNAP-1',
          idempotency_key: 'k-1',
          confirmed_initial_budget_bdt: 30000,
          confirmed_initial_budget_poisha: 3000000,
          total_allocated_cost_bdt: 680,
          total_allocated_cost_poisha: 68000,
          confirm_stock_received: false,
          created_products_count: 1,
          existing_products_skipped_count: 0,
          created_batches_count: 0,
          onboarding_completed: true,
          onboarding_status: 'pending_starter_kit',
          warnings: [],
          items: [],
        } as StarterAssortmentApplyResponse,
        isolatedStorage
      )
      expect(rejectedPendingStatus?.onboarding_completed).toBe(false)
      expect(shouldShowStarterResumeLink(rejectedPendingStatus)).toBe(true)
      expect(isolatedStorageMap.hb_current_user).toBeUndefined()

      const rejectedMissingStatus = applyCompletionFromStarterApplyResponse(
        newUser,
        {
          success: true,
          idempotent_replay: false,
          outlet_id: 'OUT-NEW001',
          user_id: 'u-new',
          snapshot_id: 'SNAP-1',
          idempotency_key: 'k-1',
          confirmed_initial_budget_bdt: 30000,
          confirmed_initial_budget_poisha: 3000000,
          total_allocated_cost_bdt: 680,
          total_allocated_cost_poisha: 68000,
          confirm_stock_received: false,
          created_products_count: 1,
          existing_products_skipped_count: 0,
          created_batches_count: 0,
          onboarding_completed: true,
          onboarding_status: undefined as any,
          warnings: [],
          items: [],
        } as StarterAssortmentApplyResponse,
        isolatedStorage
      )
      expect(rejectedMissingStatus?.onboarding_completed).toBe(false)
      expect(isolatedStorageMap.hb_current_user).toBeUndefined()

      const fromMe = applyBackendProfileToUser(
        newUser,
        {
          id: 'u-new',
          username: 'new_shop',
          shopkeeper_type: 'new',
          onboarding_status: 'completed',
          onboarding_completed: true,
          branches: [{ outlet_id: 'OUT-NEW001', outlet_name: 'Shop 1', initial_budget_bdt: 30000 }],
        },
        mapBranch,
        storage
      )
      expect(fromMe?.onboarding_completed).toBe(true)
      expect(shouldShowStarterResumeLink(fromMe)).toBe(false)
    })

    it('keeps Starter Resume link visible unless onboarding_completed===true AND onboarding_status===completed', () => {
      // Truly completed -> hidden
      expect(
        shouldShowStarterResumeLink({
          id: 'u1',
          username: 'u1',
          shopkeeper_type: 'new',
          onboarding_completed: true,
          onboarding_status: 'completed',
        })
      ).toBe(false)

      // Contradictory: status='completed' while onboarding_completed=false -> MUST stay visible
      expect(
        shouldShowStarterResumeLink({
          id: 'u2',
          username: 'u2',
          shopkeeper_type: 'new',
          onboarding_completed: false,
          onboarding_status: 'completed',
        })
      ).toBe(true)

      // Contradictory: onboarding_completed=true while status='pending_starter_kit' -> MUST stay visible
      expect(
        shouldShowStarterResumeLink({
          id: 'u3',
          username: 'u3',
          shopkeeper_type: 'new',
          onboarding_completed: true,
          onboarding_status: 'pending_starter_kit',
        })
      ).toBe(true)

      // Missing onboarding_status -> MUST stay visible
      expect(
        shouldShowStarterResumeLink({
          id: 'u4',
          username: 'u4',
          shopkeeper_type: 'new',
          onboarding_completed: true,
          onboarding_status: undefined,
        })
      ).toBe(true)

      // Missing onboarding_completed -> MUST stay visible even when status='completed'
      expect(
        shouldShowStarterResumeLink({
          id: 'u5',
          username: 'u5',
          shopkeeper_type: 'new',
          onboarding_completed: undefined,
          onboarding_status: 'completed',
        })
      ).toBe(true)

      // Both missing -> MUST stay visible
      expect(
        shouldShowStarterResumeLink({
          id: 'u6',
          username: 'u6',
          shopkeeper_type: 'new',
        })
      ).toBe(true)
    })

    it('never defaults missing backend onboarding_status to completed in applyBackendProfileToUser', () => {
      const storageMap: Record<string, string> = {}
      const storage = {
        getItem: (k: string) => (k in storageMap ? storageMap[k] : null),
        setItem: (k: string, v: string) => {
          storageMap[k] = v
        },
      }

      // Missing backend status, no previous user (new shopkeeper) -> conservative 'pending_starter_kit'
      const noPrevNew = applyBackendProfileToUser(
        null,
        {
          id: 'u-new-1',
          username: 'new_no_prev',
          shopkeeper_type: 'new',
          branches: [],
        },
        mapBranch,
        storage
      )
      expect(noPrevNew?.onboarding_status).toBe('pending_starter_kit')
      expect(noPrevNew?.onboarding_completed).toBe(false)
      expect(shouldShowStarterResumeLink(noPrevNew)).toBe(true)

      // Missing backend status, no previous user (existing shopkeeper) -> conservative 'pending_existing_stock'
      const noPrevExisting = applyBackendProfileToUser(
        null,
        {
          id: 'u-exist-1',
          username: 'exist_no_prev',
          shopkeeper_type: 'existing',
          branches: [],
        },
        mapBranch,
        storage
      )
      expect(noPrevExisting?.onboarding_status).toBe('pending_existing_stock')
      expect(noPrevExisting?.onboarding_completed).toBe(false)

      // Missing backend status WITH valid previous status -> preserves previous valid incomplete status
      const prevPending: AuthUser = {
        id: 'u-new-2',
        username: 'prev_pending',
        shopkeeper_type: 'new',
        onboarding_status: 'pending_starter_kit',
        onboarding_completed: false,
      }
      const preservedPending = applyBackendProfileToUser(
        prevPending,
        {
          id: 'u-new-2',
          username: 'prev_pending',
          shopkeeper_type: 'new',
        },
        mapBranch,
        storage
      )
      expect(preservedPending?.onboarding_status).toBe('pending_starter_kit')
      expect(preservedPending?.onboarding_completed).toBe(false)

      // Contradictory backend onboarding_completed: false overrides stale prevStatus='completed'
      const prevCompleted: AuthUser = {
        id: 'u-new-3',
        username: 'prev_done',
        shopkeeper_type: 'new',
        onboarding_status: 'completed',
        onboarding_completed: true,
      }
      const downgraded = applyBackendProfileToUser(
        prevCompleted,
        {
          id: 'u-new-3',
          username: 'prev_done',
          shopkeeper_type: 'new',
          onboarding_completed: false,
        },
        mapBranch,
        storage
      )
      expect(downgraded?.onboarding_status).toBe('pending_starter_kit')
      expect(downgraded?.onboarding_completed).toBe(false)
    })

    it('rejects invalid apply responses (success:false, missing/contradictory status) and isolates profile-sync failure', async () => {
      const baseValidApply: StarterAssortmentApplyResponse = {
        success: true,
        idempotent_replay: false,
        outlet_id: 'OUT-NEW001',
        user_id: 'u-new',
        snapshot_id: 'SNAP-1',
        idempotency_key: 'k-1',
        confirmed_initial_budget_bdt: 30000,
        confirmed_initial_budget_poisha: 3000000,
        total_allocated_cost_bdt: 680,
        total_allocated_cost_poisha: 68000,
        confirm_stock_received: false,
        created_products_count: 1,
        existing_products_skipped_count: 0,
        created_batches_count: 0,
        onboarding_completed: true,
        onboarding_status: 'completed',
        warnings: [],
        items: [],
      }

      // 1. success: false -> must reject even if completion flags say true
      const syncSpy1 = vi.fn()
      const failedSuccessFlag = await executeStarterApplySubmission({
        applyApiFn: async () => ({ ...baseValidApply, success: false }),
        syncOnboardingFn: syncSpy1,
      })
      expect(failedSuccessFlag.applySucceeded).toBe(false)
      expect(failedSuccessFlag.applyResponse).toBeNull()
      expect(failedSuccessFlag.applyError).toMatch(/success !== true/i)
      expect(syncSpy1).not.toHaveBeenCalled()

      // 2. missing onboarding_status -> must reject
      const syncSpy2 = vi.fn()
      const missingStatus = await executeStarterApplySubmission({
        applyApiFn: async () => ({
          ...baseValidApply,
          onboarding_status: undefined as any,
        }),
        syncOnboardingFn: syncSpy2,
      })
      expect(missingStatus.applySucceeded).toBe(false)
      expect(missingStatus.applyResponse).toBeNull()
      expect(missingStatus.applyError).toMatch(/onboarding completion/i)
      expect(syncSpy2).not.toHaveBeenCalled()

      // 3. contradictory completion flags -> both directions rejected
      const syncSpy3 = vi.fn()
      const contra1 = await executeStarterApplySubmission({
        applyApiFn: async () => ({
          ...baseValidApply,
          onboarding_completed: true,
          onboarding_status: 'pending_starter_kit',
        }),
        syncOnboardingFn: syncSpy3,
      })
      expect(contra1.applySucceeded).toBe(false)
      expect(contra1.applyResponse).toBeNull()
      expect(syncSpy3).not.toHaveBeenCalled()

      const contra2 = await executeStarterApplySubmission({
        applyApiFn: async () => ({
          ...baseValidApply,
          onboarding_completed: false,
          onboarding_status: 'completed',
        }),
        syncOnboardingFn: syncSpy3,
      })
      expect(contra2.applySucceeded).toBe(false)
      expect(contra2.applyResponse).toBeNull()
      expect(validateStarterApplyResponse({ ...baseValidApply, success: false }).valid).toBe(false)
      expect(syncSpy3).not.toHaveBeenCalled()

      // 4. Authoritative valid apply + profile-refresh failure -> apply succeeds and surfaces warning separately
      const validWithSyncFailure = await executeStarterApplySubmission({
        applyApiFn: async () => baseValidApply,
        syncOnboardingFn: async () => {
          throw new Error('GET /api/auth/me timed out')
        },
      })
      expect(validWithSyncFailure.applySucceeded).toBe(true)
      expect(validWithSyncFailure.applyResponse).toEqual(baseValidApply)
      expect(validWithSyncFailure.applyError).toBeNull()
      expect(validWithSyncFailure.profileSyncWarning).toMatch(/timed out/i)
    })

    it('rejects malformed or missing required apply-response fields before success UI or sync', async () => {
      const validWithItem: StarterAssortmentApplyResponse = {
        success: true,
        idempotent_replay: false,
        outlet_id: 'OUT-NEW001',
        user_id: 'u-new',
        snapshot_id: 'SNAP-1',
        idempotency_key: 'k-1',
        confirmed_initial_budget_bdt: 30000,
        confirmed_initial_budget_poisha: 3000000,
        total_allocated_cost_bdt: 680,
        total_allocated_cost_poisha: 68000,
        confirm_stock_received: false,
        created_products_count: 1,
        existing_products_skipped_count: 0,
        created_batches_count: 0,
        onboarding_completed: true,
        onboarding_status: 'completed',
        warnings: ['Margin notice'],
        items: [
          {
            product_id: 'PRD001',
            outlet_product_id: 'OP001',
            product_name: 'Miniket Rice',
            recommended_qty: 10,
            unit_cost_bdt: 68,
            selling_price_bdt: 75,
            purchase_cost_poisha: 6800,
            selling_price_poisha: 7500,
            average_daily_demand: 0,
            available_stock: 0,
            batch_id: null,
            created_catalog_entry: true,
          },
        ],
      }

      // Valid response with items succeeds
      const validRes = await executeStarterApplySubmission({
        applyApiFn: async () => validWithItem,
        syncOnboardingFn: async () => {},
      })
      expect(validRes.applySucceeded).toBe(true)
      expect(validRes.applyResponse).toEqual(validWithItem)
      expect(validRes.applyError).toBeNull()

      const malformedPayloads: Array<{ label: string; payload: any }> = [
        { label: 'missing outlet_id', payload: { ...validWithItem, outlet_id: '' } },
        {
          label: 'bad confirmed_initial_budget_bdt',
          payload: { ...validWithItem, confirmed_initial_budget_bdt: '30000' },
        },
        {
          label: 'non-positive confirmed_initial_budget_bdt',
          payload: { ...validWithItem, confirmed_initial_budget_bdt: 0 },
        },
        { label: 'warnings not an array', payload: { ...validWithItem, warnings: 'bad' } },
        { label: 'items not an array', payload: { ...validWithItem, items: null } },
        {
          label: 'missing product_name in item',
          payload: {
            ...validWithItem,
            items: [{ ...validWithItem.items[0], product_name: '' }],
          },
        },
        {
          label: 'non-numeric unit_cost_bdt in item',
          payload: {
            ...validWithItem,
            items: [{ ...validWithItem.items[0], unit_cost_bdt: '68.00' }],
          },
        },
        {
          label: 'negative created_products_count',
          payload: { ...validWithItem, created_products_count: -1 },
        },
      ]

      for (const { payload } of malformedPayloads) {
        const syncSpy = vi.fn()
        const outcome = await executeStarterApplySubmission({
          applyApiFn: async () => payload,
          syncOnboardingFn: syncSpy,
        })
        expect(outcome.applySucceeded).toBe(false)
        expect(outcome.applyResponse).toBeNull()
        expect(outcome.applyError).toBeTruthy()
        expect(syncSpy).not.toHaveBeenCalled()
      }
    })

    it('verifies refreshed profile completion authoritatively and handles missing token, stale profile, and sync failure', async () => {
      const validApply: StarterAssortmentApplyResponse = {
        success: true,
        idempotent_replay: false,
        outlet_id: 'OUT-NEW001',
        user_id: 'u-new',
        snapshot_id: 'SNAP-1',
        idempotency_key: 'k-1',
        confirmed_initial_budget_bdt: 30000,
        confirmed_initial_budget_poisha: 3000000,
        total_allocated_cost_bdt: 680,
        total_allocated_cost_poisha: 68000,
        confirm_stock_received: false,
        created_products_count: 1,
        existing_products_skipped_count: 0,
        created_batches_count: 0,
        onboarding_completed: true,
        onboarding_status: 'completed',
        warnings: [],
        items: [],
      }

      const incompleteUser: AuthUser = {
        id: 'u-new',
        username: 'new_shop',
        shopkeeper_type: 'new',
        onboarding_status: 'pending_starter_kit',
        onboarding_completed: false,
        branches: [
          {
            id: 'OUT-NEW001',
            outlet_id: 'OUT-NEW001',
            name: 'Dhaka Shop',
            initial_budget_bdt: 25000,
          },
        ],
      }

      const makeStorage = () => {
        const map: Record<string, string> = {}
        return {
          map,
          storage: {
            getItem: (k: string) => (k in map ? map[k] : null),
            setItem: (k: string, v: string) => {
              map[k] = v
            },
          },
        }
      }

      // 1. Missing auth token after successful apply -> skips refresh, uses validated apply fallback cleanly
      const s1 = makeStorage()
      const fetchSpyMissingToken = vi.fn()
      const noTokenSync = await performApplyOnboardingSync({
        applyRes: validApply,
        currentUser: incompleteUser,
        hasAuthToken: false,
        fetchProfileApi: fetchSpyMissingToken,
        mapBranchFn: mapBranch,
        storage: s1.storage,
      })
      expect(fetchSpyMissingToken).not.toHaveBeenCalled()
      expect(noTokenSync.synchronized).toBe(true)
      expect(noTokenSync.source).toBe('apply_fallback')
      expect(noTokenSync.warning).toBeNull()
      expect(noTokenSync.user?.onboarding_completed).toBe(true)
      expect(noTokenSync.user?.onboarding_status).toBe('completed')
      expect(noTokenSync.user?.branches?.[0].initial_budget_bdt).toBe(30000)
      expect(JSON.parse(s1.map.hb_current_user).onboarding_completed).toBe(true)

      // 1b. Missing auth token AND no currentUser -> cannot sync -> non-blocking warning in apply execution
      const s1b = makeStorage()
      const noTokenNoUser = await executeStarterApplySubmission({
        applyApiFn: async () => validApply,
        syncOnboardingFn: (res) =>
          performApplyOnboardingSync({
            applyRes: res,
            currentUser: null,
            hasAuthToken: false,
            fetchProfileApi: fetchSpyMissingToken,
            mapBranchFn: mapBranch,
            storage: s1b.storage,
          }),
      })
      expect(noTokenNoUser.applySucceeded).toBe(true)
      expect(noTokenNoUser.applyResponse).toEqual(validApply)
      expect(noTokenNoUser.profileSyncWarning).toMatch(/Authentication token is missing/i)

      // 2. Refresh returns non-null but stale/incomplete profile -> MUST NOT accept stale profile; synchronizes via apply_fallback
      const s2 = makeStorage()
      const staleProfile: AuthUser = {
        ...incompleteUser,
        onboarding_completed: false,
        onboarding_status: 'pending_starter_kit',
      }
      const staleRefreshSync = await performApplyOnboardingSync({
        applyRes: validApply,
        currentUser: incompleteUser,
        hasAuthToken: true,
        fetchProfileApi: async () => staleProfile,
        mapBranchFn: mapBranch,
        storage: s2.storage,
      })
      expect(staleRefreshSync.synchronized).toBe(true)
      expect(staleRefreshSync.source).toBe('apply_fallback')
      expect(staleRefreshSync.user?.onboarding_completed).toBe(true)
      expect(staleRefreshSync.user?.onboarding_status).toBe('completed')
      expect(shouldShowStarterResumeLink(staleRefreshSync.user)).toBe(false)
      expect(JSON.parse(s2.map.hb_current_user).onboarding_completed).toBe(true)

      // Contradictory refreshed profile (completed: true, status: pending_starter_kit) is also rejected as stale
      const s2b = makeStorage()
      const contraRefreshSync = await performApplyOnboardingSync({
        applyRes: validApply,
        currentUser: incompleteUser,
        hasAuthToken: true,
        fetchProfileApi: async () => ({
          ...incompleteUser,
          onboarding_completed: true,
          onboarding_status: 'pending_starter_kit',
        }),
        mapBranchFn: mapBranch,
        storage: s2b.storage,
      })
      expect(contraRefreshSync.source).toBe('apply_fallback')
      expect(contraRefreshSync.user?.onboarding_status).toBe('completed')

      // 3. Refresh returns authoritative completed profile -> accepted directly as refreshed_profile
      const s3 = makeStorage()
      const authoritativeProfile: AuthUser = {
        ...incompleteUser,
        onboarding_completed: true,
        onboarding_status: 'completed',
        branches: [
          {
            id: 'OUT-NEW001',
            outlet_id: 'OUT-NEW001',
            name: 'Dhaka Shop',
            initial_budget_bdt: 30000,
          },
        ],
      }
      const freshSync = await performApplyOnboardingSync({
        applyRes: validApply,
        currentUser: incompleteUser,
        hasAuthToken: true,
        fetchProfileApi: async () => authoritativeProfile,
        mapBranchFn: mapBranch,
        storage: s3.storage,
      })
      expect(freshSync.synchronized).toBe(true)
      expect(freshSync.source).toBe('refreshed_profile')
      expect(freshSync.warning).toBeNull()
      expect(freshSync.user?.id).toBe('u-new')
      expect(freshSync.user?.onboarding_completed).toBe(true)
      expect(freshSync.user?.onboarding_status).toBe('completed')
      expect(freshSync.user?.branches?.[0].initial_budget_bdt).toBe(30000)
      expect(JSON.parse(s3.map.hb_current_user).onboarding_completed).toBe(true)

      // 4. Refresh unavailable AND no local user -> non-blocking profileSyncWarning while apply remains successful
      const s4 = makeStorage()
      const nonBlockingSyncFail = await executeStarterApplySubmission({
        applyApiFn: async () => validApply,
        syncOnboardingFn: (res) =>
          performApplyOnboardingSync({
            applyRes: res,
            currentUser: null,
            hasAuthToken: true,
            fetchProfileApi: async () => null,
            mapBranchFn: mapBranch,
            storage: s4.storage,
          }),
      })
      expect(nonBlockingSyncFail.applySucceeded).toBe(true)
      expect(nonBlockingSyncFail.applyResponse).toEqual(validApply)
      expect(nonBlockingSyncFail.applyError).toBeNull()
      expect(nonBlockingSyncFail.profileSyncWarning).toMatch(/synchronization could not complete/i)
    })

    it('enforces pre-persistence identity guard before localStorage or AuthContext user mutation', async () => {
      const validApply: StarterAssortmentApplyResponse = {
        success: true,
        idempotent_replay: false,
        outlet_id: 'OUT-NEW001',
        user_id: 'u-new',
        snapshot_id: 'SNAP-1',
        idempotency_key: 'k-1',
        confirmed_initial_budget_bdt: 30000,
        confirmed_initial_budget_poisha: 3000000,
        total_allocated_cost_bdt: 680,
        total_allocated_cost_poisha: 68000,
        confirm_stock_received: false,
        created_products_count: 1,
        existing_products_skipped_count: 0,
        created_batches_count: 0,
        onboarding_completed: true,
        onboarding_status: 'completed',
        warnings: [],
        items: [],
      }

      const currentUser: AuthUser = {
        id: 'u-new',
        username: 'new_shop',
        shopkeeper_type: 'new',
        onboarding_status: 'pending_starter_kit',
        onboarding_completed: false,
        branches: [
          {
            id: 'OUT-NEW001',
            outlet_id: 'OUT-NEW001',
            name: 'Dhaka Shop',
            initial_budget_bdt: 25000,
          },
        ],
      }

      const makeSpiedStorage = (initialUser?: AuthUser) => {
        const map: Record<string, string> = {}
        if (initialUser) {
          map.hb_current_user = JSON.stringify(initialUser)
        }
        const storage = {
          getItem: vi.fn((k: string) => (k in map ? map[k] : null)),
          setItem: vi.fn((k: string, v: string) => {
            map[k] = v
          }),
        }
        return { map, storage }
      }

      // 1. Apply response user_id differs from currentUser.id -> rejects before fetch/storage/setUser
      const sMismatchApply = makeSpiedStorage(currentUser)
      const fetchSpyMismatch = vi.fn()
      const setUserSpyMismatchApply = vi.fn()
      const mismatchedApplyPayload = { ...validApply, user_id: 'u-other' }
      const mismatchedApplyOutcome = await executeStarterApplySubmission({
        applyApiFn: async () => mismatchedApplyPayload,
        syncOnboardingFn: async (res) => {
          const outcome = await performApplyOnboardingSync({
            applyRes: res,
            currentUser,
            hasAuthToken: true,
            fetchProfileApi: fetchSpyMismatch,
            mapBranchFn: mapBranch,
            storage: sMismatchApply.storage,
          })
          if (outcome.synchronized && outcome.user) {
            setUserSpyMismatchApply(outcome.user)
          }
          return outcome
        },
      })
      expect(mismatchedApplyOutcome.applySucceeded).toBe(true)
      expect(mismatchedApplyOutcome.applyResponse).toEqual(mismatchedApplyPayload)
      expect(mismatchedApplyOutcome.profileSyncWarning).toMatch(/does not match current session user/i)
      expect(fetchSpyMismatch).not.toHaveBeenCalled()
      expect(sMismatchApply.storage.setItem).not.toHaveBeenCalled()
      expect(setUserSpyMismatchApply).not.toHaveBeenCalled()
      expect(JSON.parse(sMismatchApply.map.hb_current_user).id).toBe('u-new')

      // Direct fallback call also refuses to mutate a different currentUser
      const untouched = applyCompletionFromStarterApplyResponse(
        currentUser,
        mismatchedApplyPayload,
        sMismatchApply.storage
      )
      expect(untouched?.onboarding_completed).toBe(false)
      expect(sMismatchApply.storage.setItem).not.toHaveBeenCalled()

      // 2. Refreshed profile ID differs from applyRes.user_id while currentUser matches:
      // MUST reject BEFORE localStorage.setItem or AuthContext setUser runs
      const sMismatchRefresh = makeSpiedStorage(currentUser)
      const setUserSpyMismatchRefresh = vi.fn()
      const verifiedOutcome = await refreshVerifiedProfileForUser({
        expectedUserId: validApply.user_id,
        currentUser,
        hasAuthToken: true,
        fetchProfileApi: async () => ({
          id: 'u-other',
          username: 'other_user',
          shopkeeper_type: 'new',
          onboarding_completed: true,
          onboarding_status: 'completed',
        }),
        mapBranchFn: mapBranch,
        storage: sMismatchRefresh.storage,
      })
      expect(verifiedOutcome.identityMatched).toBe(false)
      expect(verifiedOutcome.user).toBeNull()
      expect(sMismatchRefresh.storage.setItem).not.toHaveBeenCalled()

      const mismatchedRefreshSync = await performApplyOnboardingSync({
        applyRes: validApply,
        currentUser,
        hasAuthToken: true,
        fetchProfileApi: async () => ({
          id: 'u-other',
          username: 'other_user',
          shopkeeper_type: 'new',
          onboarding_completed: true,
          onboarding_status: 'completed',
        }),
        mapBranchFn: mapBranch,
        storage: sMismatchRefresh.storage,
      })
      if (mismatchedRefreshSync.synchronized && mismatchedRefreshSync.user) {
        setUserSpyMismatchRefresh(mismatchedRefreshSync.user)
      }
      expect(mismatchedRefreshSync.synchronized).toBe(false)
      expect(mismatchedRefreshSync.source).toBe('none')
      expect(mismatchedRefreshSync.user).toEqual(currentUser)
      expect(mismatchedRefreshSync.user?.onboarding_completed).toBe(false)
      expect(mismatchedRefreshSync.warning).toMatch(/does not match expected user/i)
      expect(sMismatchRefresh.storage.setItem).not.toHaveBeenCalled()
      expect(setUserSpyMismatchRefresh).not.toHaveBeenCalled()
      expect(JSON.parse(sMismatchRefresh.map.hb_current_user).id).toBe('u-new')
      expect(JSON.parse(sMismatchRefresh.map.hb_current_user).onboarding_completed).toBe(false)

      // 3. currentUser is null and refreshed profile ID differs from applyRes.user_id -> reject cleanly without storage write
      const sNullCurrentMismatch = makeSpiedStorage()
      const nullCurrentMismatchSync = await performApplyOnboardingSync({
        applyRes: validApply,
        currentUser: null,
        hasAuthToken: true,
        fetchProfileApi: async () => ({
          id: 'u-other',
          username: 'other_user',
          shopkeeper_type: 'new',
          onboarding_completed: true,
          onboarding_status: 'completed',
        }),
        mapBranchFn: mapBranch,
        storage: sNullCurrentMismatch.storage,
      })
      expect(nullCurrentMismatchSync.synchronized).toBe(false)
      expect(nullCurrentMismatchSync.source).toBe('none')
      expect(nullCurrentMismatchSync.user).toBeNull()
      expect(nullCurrentMismatchSync.warning).toMatch(/does not match expected user/i)
      expect(sNullCurrentMismatch.storage.setItem).not.toHaveBeenCalled()

      // 4. Matching IDs (even when currentUser is null) with authoritative flags -> accept & persist
      const sNullCurrentMatch = makeSpiedStorage()
      const setUserSpyMatch = vi.fn()
      const matchingAuthoritative: AuthUser = {
        id: 'u-new',
        username: 'new_shop',
        shopkeeper_type: 'new',
        onboarding_completed: true,
        onboarding_status: 'completed',
      }
      const nullCurrentMatchSync = await performApplyOnboardingSync({
        applyRes: validApply,
        currentUser: null,
        hasAuthToken: true,
        fetchProfileApi: async () => matchingAuthoritative,
        mapBranchFn: mapBranch,
        storage: sNullCurrentMatch.storage,
      })
      if (nullCurrentMatchSync.synchronized && nullCurrentMatchSync.user) {
        setUserSpyMatch(nullCurrentMatchSync.user)
      }
      expect(nullCurrentMatchSync.synchronized).toBe(true)
      expect(nullCurrentMatchSync.source).toBe('refreshed_profile')
      expect(nullCurrentMatchSync.user?.id).toBe('u-new')
      expect(nullCurrentMatchSync.user?.onboarding_completed).toBe(true)
      expect(nullCurrentMatchSync.warning).toBeNull()
      expect(setUserSpyMatch).toHaveBeenCalledTimes(1)
      expect(sNullCurrentMatch.storage.setItem).toHaveBeenCalledTimes(1)
    })
  })
})
