import type {
  ColdStartRecommendationsResponse,
  StarterAssortmentApplyItem,
  StarterAssortmentApplyRequest,
  StarterAssortmentApplyResponse,
  StarterProductRecommendation,
} from '@/lib/api'
import {
  resolveApplyIdempotencyKey,
  validateBdtDecimal,
  type IdempotencyState,
  type StarterApplyCanonicalOptions,
  type StarterApplyFingerprintInput,
} from '@/lib/coldStart'
import type { AuthBranch, AuthUser, OnboardingStatus, ShopkeeperType } from '@/types'

const INVALID_SUBCATEGORY_SENTINELS = new Set([
  'unknown',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  '-',
])

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface NormalizedSubcategory {
  valid: boolean
  key: string | null
  label: string | null
}

/**
 * Normalizes product subcategory metadata and fails closed on missing, empty, or sentinel values
 * so invalid rows are never silently grouped together.
 */
export function normalizeStarterSubcategory(raw: unknown): NormalizedSubcategory {
  if (typeof raw !== 'string') {
    return { valid: false, key: null, label: null }
  }
  const trimmed = raw.trim()
  if (!trimmed) {
    return { valid: false, key: null, label: null }
  }
  const lower = trimmed.toLowerCase()
  if (INVALID_SUBCATEGORY_SENTINELS.has(lower)) {
    return { valid: false, key: null, label: null }
  }
  return { valid: true, key: lower, label: trimmed }
}

export function isEligibleForStarterFlow(user: AuthUser | null | undefined): boolean {
  return Boolean(user && user.shopkeeper_type === 'new')
}

export function isAuthoritativelyCompletedUser(
  user: AuthUser | null | undefined
): boolean {
  return Boolean(
    user &&
      user.onboarding_completed === true &&
      user.onboarding_status === 'completed'
  )
}

export function shouldShowStarterResumeLink(user: AuthUser | null | undefined): boolean {
  if (!user || user.shopkeeper_type !== 'new') return false
  return !isAuthoritativelyCompletedUser(user)
}

export function getLocalTodayIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isValidIsoCalendarDate(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!ISO_DATE_RE.test(trimmed)) return false
  const [yStr, mStr, dStr] = trimmed.split('-')
  const y = Number(yStr)
  const m = Number(mStr)
  const d = Number(dStr)
  const probe = new Date(Date.UTC(y, m - 1, d))
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  )
}

export function formatPoishaAsBdtString(poisha: number): string {
  const safe = Math.trunc(poisha)
  const whole = Math.trunc(safe / 100)
  const frac = Math.abs(safe % 100)
  return `${whole}.${String(frac).padStart(2, '0')}`
}

export interface RecommendationInputsValidation {
  valid: boolean
  budgetPoisha?: number
  normalizedBudgetBdt?: string
  coverageDays?: number
  error?: string
}

export function validateRecommendationInputs(params: {
  budgetBdt: unknown
  budgetConfirmed: boolean
  baseCoverageDays: number
}): RecommendationInputsValidation {
  const bdtCheck = validateBdtDecimal(params.budgetBdt, {
    fieldName: 'Initial product budget (BDT)',
  })
  if (!bdtCheck.valid || bdtCheck.poisha === undefined) {
    return { valid: false, error: bdtCheck.error || 'Enter a valid positive BDT budget.' }
  }

  if (!params.budgetConfirmed) {
    return {
      valid: false,
      error:
        'Please explicitly confirm that this budget covers opening grocery merchandise purchases.',
    }
  }

  const cov = params.baseCoverageDays
  if (!Number.isInteger(cov) || cov < 3 || cov > 14) {
    return {
      valid: false,
      error: 'Base coverage days must be a whole number between 3 and 14 days.',
    }
  }

  return {
    valid: true,
    budgetPoisha: bdtCheck.poisha,
    normalizedBudgetBdt: bdtCheck.normalizedBdt,
    coverageDays: cov,
  }
}

export function partitionStarterItemsBySubcategory(
  items: StarterProductRecommendation[]
): {
  selectableItems: StarterProductRecommendation[]
  invalidSubcategoryItems: StarterProductRecommendation[]
} {
  const selectableItems: StarterProductRecommendation[] = []
  const invalidSubcategoryItems: StarterProductRecommendation[] = []
  for (const item of items) {
    if (normalizeStarterSubcategory(item.subcategory).valid) {
      selectableItems.push(item)
    } else {
      invalidSubcategoryItems.push(item)
    }
  }
  return { selectableItems, invalidSubcategoryItems }
}

/**
 * Selects default SKUs honoring Pass 1 (max 1 SKU per valid subcategory) while strictly
 * excluding any SKU missing a valid subcategory.
 */
export function selectInitialStarterProductIds(
  items: StarterProductRecommendation[]
): string[] {
  const seenSubcategories = new Set<string>()
  const selected: string[] = []
  for (const item of items) {
    const subcat = normalizeStarterSubcategory(item.subcategory)
    if (!subcat.valid || !subcat.key) continue
    if (seenSubcategories.has(subcat.key)) continue
    seenSubcategories.add(subcat.key)
    selected.push(item.product_id)
  }
  return selected
}

/**
 * Toggles a recommended SKU cleanly while enforcing max 1 SKU per valid subcategory:
 * choosing a different SKU in an already-selected subcategory swaps/replaces it.
 */
export function toggleStarterSkuSelection(
  currentSelectedIds: string[],
  targetProductId: string,
  items: StarterProductRecommendation[]
): {
  selectedIds: string[]
  replacedProductId: string | null
  error: string | null
} {
  if (currentSelectedIds.includes(targetProductId)) {
    return {
      selectedIds: currentSelectedIds.filter((id) => id !== targetProductId),
      replacedProductId: null,
      error: null,
    }
  }

  const targetItem = items.find((it) => it.product_id === targetProductId)
  if (!targetItem) {
    return {
      selectedIds: currentSelectedIds,
      replacedProductId: null,
      error: `Recommended product '${targetProductId}' is not present in the active snapshot.`,
    }
  }

  const targetSubcat = normalizeStarterSubcategory(targetItem.subcategory)
  if (!targetSubcat.valid || !targetSubcat.key) {
    return {
      selectedIds: currentSelectedIds,
      replacedProductId: null,
      error: `Cannot select '${targetItem.product_name}' (${targetItem.product_id}): missing or invalid subcategory metadata.`,
    }
  }

  let replacedProductId: string | null = null
  const itemById = new Map(items.map((it) => [it.product_id, it]))
  const nextIds = currentSelectedIds.filter((existingId) => {
    const existingItem = itemById.get(existingId)
    if (!existingItem) return false
    const existingSubcat = normalizeStarterSubcategory(existingItem.subcategory)
    if (existingSubcat.valid && existingSubcat.key === targetSubcat.key) {
      replacedProductId = existingId
      return false
    }
    return true
  })

  nextIds.push(targetProductId)
  return {
    selectedIds: nextIds,
    replacedProductId,
    error: null,
  }
}

export function isRecommendationStaleForInputs(
  recommendation: ColdStartRecommendationsResponse | null,
  params: {
    activeBudgetBdt: unknown
    activeCoverageDays: number
    activeOutletId?: string | null
  }
): boolean {
  if (!recommendation) return true
  const recOutletId =
    typeof recommendation.outlet_id === 'string' ? recommendation.outlet_id.trim() : ''
  const activeOutletId =
    typeof params.activeOutletId === 'string' ? params.activeOutletId.trim() : ''
  if (!recOutletId || !activeOutletId || recOutletId !== activeOutletId) {
    return true
  }
  const budgetCheck = validateBdtDecimal(params.activeBudgetBdt)
  if (
    !budgetCheck.valid ||
    budgetCheck.poisha !== recommendation.budget_summary.initial_product_budget_poisha
  ) {
    return true
  }
  if (Number(params.activeCoverageDays) !== recommendation.budget_summary.base_coverage_days) {
    return true
  }
  return false
}

export function buildCanonicalOptionsFromResponse(
  recommendation: ColdStartRecommendationsResponse
): StarterApplyCanonicalOptions {
  const approvedUnitCostsPoisha: Record<string, number> = {}
  for (const item of recommendation.items) {
    approvedUnitCostsPoisha[item.product_id.trim()] = item.estimated_unit_cost_poisha
  }
  return {
    approvedBudgetPoisha: recommendation.budget_summary.initial_product_budget_poisha,
    approvedUnitCostsPoisha,
  }
}

export interface RetuneTrackerState {
  currentSeq: number
  isLoading: boolean
  recommendation: ColdStartRecommendationsResponse | null
  applyEligible: boolean
  idempotencyState: IdempotencyState
}

/**
 * Coordinates retuning transitions so starting a fresh recommendation request immediately
 * invalidates the previous snapshot and discards out-of-order stale async responses.
 */
export function createRetuneTracker() {
  let state: RetuneTrackerState = {
    currentSeq: 0,
    isLoading: false,
    recommendation: null,
    applyEligible: false,
    idempotencyState: { key: null, fingerprint: null },
  }

  return {
    getState: (): RetuneTrackerState => state,
    beginRetune: (options?: { loading?: boolean }): number => {
      const nextSeq = state.currentSeq + 1
      state = {
        currentSeq: nextSeq,
        isLoading: options?.loading ?? true,
        recommendation: null,
        applyEligible: false,
        idempotencyState: { key: null, fingerprint: null },
      }
      return nextSeq
    },
    cancelRetune: (): number => {
      const nextSeq = state.currentSeq + 1
      state = {
        currentSeq: nextSeq,
        isLoading: false,
        recommendation: null,
        applyEligible: false,
        idempotencyState: { key: null, fingerprint: null },
      }
      return nextSeq
    },
    completeRetune: (
      seq: number,
      rec: ColdStartRecommendationsResponse
    ): { accepted: boolean; state: RetuneTrackerState } => {
      if (seq !== state.currentSeq) {
        return { accepted: false, state }
      }
      state = {
        currentSeq: seq,
        isLoading: false,
        recommendation: rec,
        applyEligible: true,
        idempotencyState: { key: null, fingerprint: null },
      }
      return { accepted: true, state }
    },
    failRetune: (seq: number): { accepted: boolean; state: RetuneTrackerState } => {
      if (seq !== state.currentSeq) {
        return { accepted: false, state }
      }
      state = {
        currentSeq: seq,
        isLoading: false,
        recommendation: null,
        applyEligible: false,
        idempotencyState: { key: null, fingerprint: null },
      }
      return { accepted: true, state }
    },
    setIdempotencyState: (next: IdempotencyState): void => {
      state = {
        ...state,
        idempotencyState: next,
      }
    },
  }
}

export function resolveBranchBudgetInput(branch?: AuthBranch | null): string {
  return branch?.initial_budget_bdt && branch.initial_budget_bdt > 0
    ? String(branch.initial_budget_bdt)
    : ''
}

export interface BranchSwitchResult {
  selectedOutletId: string
  activeBranch: AuthBranch | undefined
  budgetInputBdt: string
  budgetConfirmed: false
  isLoadingRecs: boolean
}

/**
 * Transitions branch selection state: resets budget confirmation, loads the new branch's
 * saved budget (or clears the input), and cancels any in-flight recommendation request.
 */
export function resolveBranchSwitchState(
  authorizedBranches: AuthBranch[],
  nextOutletId: string,
  retuneTracker: ReturnType<typeof createRetuneTracker>
): BranchSwitchResult {
  retuneTracker.cancelRetune()
  const nextBranch = authorizedBranches.find(
    (b) => (b.outlet_id || b.id) === nextOutletId
  )
  return {
    selectedOutletId: nextOutletId,
    activeBranch: nextBranch,
    budgetInputBdt: resolveBranchBudgetInput(nextBranch),
    budgetConfirmed: false,
    isLoadingRecs: retuneTracker.getState().isLoading,
  }
}

export interface StarterItemEditableOverride {
  sellingPriceBdt?: string
  receivedQty?: number | string
  batchReceivedDate?: string
  expiryDate?: string
}

/**
 * Updates received quantity while keeping batchReceivedDate strictly explicit
 * (never silently auto-populating today's date).
 */
export function withReceivedQtyOverride(
  existing: StarterItemEditableOverride | undefined,
  receivedQty: string
): StarterItemEditableOverride {
  return {
    ...existing,
    receivedQty,
  }
}

export interface BuildApplyPayloadResult {
  valid: boolean
  request?: StarterAssortmentApplyRequest
  nextIdempotencyState?: IdempotencyState
  policyAWarnings: string[]
  error?: string
}

export function validateAndBuildStarterApplyPayload(params: {
  recommendation: ColdStartRecommendationsResponse | null
  applyEligible: boolean
  outletId: string
  activeBudgetBdt: unknown
  activeCoverageDays: number
  selectedProductIds: string[]
  overridesByProductId: Record<string, StarterItemEditableOverride | undefined>
  confirmStockReceived: boolean
  idempotencyState: IdempotencyState
  todayIso?: string
}): BuildApplyPayloadResult {
  const {
    recommendation,
    applyEligible,
    outletId,
    activeBudgetBdt,
    activeCoverageDays,
    selectedProductIds,
    overridesByProductId,
    confirmStockReceived,
    idempotencyState,
  } = params

  if (!recommendation || !applyEligible) {
    return {
      valid: false,
      policyAWarnings: [],
      error: 'Please generate active starter recommendations before applying.',
    }
  }

  const trimmedOutletId = typeof outletId === 'string' ? outletId.trim() : ''
  const recOutletId =
    typeof recommendation.outlet_id === 'string' ? recommendation.outlet_id.trim() : ''
  if (!trimmedOutletId) {
    return {
      valid: false,
      policyAWarnings: [],
      error: 'Active outlet ID is missing or empty. Select an authorized outlet before applying.',
    }
  }
  if (!recOutletId) {
    return {
      valid: false,
      policyAWarnings: [],
      error: 'Recommendation snapshot is missing a valid target outlet ID.',
    }
  }
  if (recOutletId !== trimmedOutletId) {
    return {
      valid: false,
      policyAWarnings: [],
      error:
        'Active outlet does not match this recommendation snapshot. Generate a fresh recommendation snapshot before applying.',
    }
  }

  if (
    isRecommendationStaleForInputs(recommendation, {
      activeBudgetBdt,
      activeCoverageDays,
      activeOutletId: trimmedOutletId,
    })
  ) {
    return {
      valid: false,
      policyAWarnings: [],
      error:
        'Budget or coverage inputs changed after the last recommendation. Generate a fresh recommendation snapshot before applying.',
    }
  }

  if (!selectedProductIds || selectedProductIds.length === 0) {
    return {
      valid: false,
      policyAWarnings: [],
      error: 'Select at least one starter product before applying.',
    }
  }

  const recById = new Map(recommendation.items.map((it) => [it.product_id, it]))
  const seenSubcats = new Map<string, string>()
  const seenProductIds = new Set<string>()
  const todayIso = params.todayIso || getLocalTodayIsoDate()

  const applyItems: StarterAssortmentApplyItem[] = []
  const policyAWarnings: string[] = []

  for (const rawPid of selectedProductIds) {
    const pid = rawPid.trim()
    if (seenProductIds.has(pid)) {
      return {
        valid: false,
        policyAWarnings: [],
        error: `Duplicate product selection '${pid}'.`,
      }
    }
    seenProductIds.add(pid)

    const recItem = recById.get(pid)
    if (!recItem) {
      return {
        valid: false,
        policyAWarnings: [],
        error: `Selected product '${pid}' does not belong to the active recommendation snapshot.`,
      }
    }

    const subcat = normalizeStarterSubcategory(recItem.subcategory)
    if (!subcat.valid || !subcat.key) {
      return {
        valid: false,
        policyAWarnings: [],
        error: `Product '${recItem.product_name}' (${pid}) cannot be applied due to missing or invalid subcategory metadata.`,
      }
    }

    if (seenSubcats.has(subcat.key)) {
      return {
        valid: false,
        policyAWarnings: [],
        error: `Maximum 1 SKU per subcategory is permitted ('${subcat.label}': '${seenSubcats.get(subcat.key)}' and '${recItem.product_name}').`,
      }
    }
    seenSubcats.set(subcat.key, recItem.product_name)

    const ov = overridesByProductId[pid]
    let normalizedSellingPrice: string | null = null
    if (ov?.sellingPriceBdt !== undefined && ov.sellingPriceBdt.trim() !== '') {
      const sellCheck = validateBdtDecimal(ov.sellingPriceBdt, {
        fieldName: `Selling price for ${recItem.product_name}`,
      })
      if (!sellCheck.valid || sellCheck.poisha === undefined) {
        return {
          valid: false,
          policyAWarnings: [],
          error: sellCheck.error || `Invalid selling price for ${recItem.product_name}.`,
        }
      }
      normalizedSellingPrice = formatPoishaAsBdtString(sellCheck.poisha)
      if (sellCheck.poisha < recItem.estimated_unit_cost_poisha) {
        policyAWarnings.push(
          `${recItem.product_name}: selling price (৳${normalizedSellingPrice}) is below estimated cost (৳${formatPoishaAsBdtString(recItem.estimated_unit_cost_poisha)}).`
        )
      }
    }

    let receivedQty = 0
    let batchReceivedDate: string | null = null
    let expiryDate: string | null = null

    if (confirmStockReceived) {
      const parsedQty =
        ov?.receivedQty === undefined || ov.receivedQty === ''
          ? 0
          : Number(ov.receivedQty)
      if (!Number.isInteger(parsedQty) || parsedQty < 0) {
        return {
          valid: false,
          policyAWarnings: [],
          error: `Received quantity for ${recItem.product_name} must be a non-negative whole number.`,
        }
      }
      receivedQty = parsedQty

      if (receivedQty > 0) {
        const rawBatchDate = ov?.batchReceivedDate?.trim() || ''
        if (!isValidIsoCalendarDate(rawBatchDate)) {
          return {
            valid: false,
            policyAWarnings: [],
            error: `Explicit receipt date (YYYY-MM-DD) is required for ${recItem.product_name} when received quantity > 0.`,
          }
        }
        if (rawBatchDate > todayIso) {
          return {
            valid: false,
            policyAWarnings: [],
            error: `Receipt date (${rawBatchDate}) for ${recItem.product_name} cannot be later than today (${todayIso}).`,
          }
        }
        batchReceivedDate = rawBatchDate

        const rawExpiry = ov?.expiryDate?.trim() || ''
        if (rawExpiry) {
          if (!isValidIsoCalendarDate(rawExpiry)) {
            return {
              valid: false,
              policyAWarnings: [],
              error: `Expiry date for ${recItem.product_name} must be a valid YYYY-MM-DD date.`,
            }
          }
          if (rawExpiry < batchReceivedDate) {
            return {
              valid: false,
              policyAWarnings: [],
              error: `Expiry date (${rawExpiry}) for ${recItem.product_name} cannot be earlier than receipt date (${batchReceivedDate}).`,
            }
          }
          expiryDate = rawExpiry
        }
      }
    }

    applyItems.push({
      product_id: pid,
      recommended_qty: recItem.recommended_initial_qty,
      unit_cost_bdt: formatPoishaAsBdtString(recItem.estimated_unit_cost_poisha),
      ...(normalizedSellingPrice !== null ? { selling_price_bdt: normalizedSellingPrice } : {}),
      received_qty: receivedQty,
      batch_received_date: batchReceivedDate,
      expiry_date: expiryDate,
    })
  }

  const approvedBudgetBdtString = formatPoishaAsBdtString(
    recommendation.budget_summary.initial_product_budget_poisha
  )

  const fingerprintInput: StarterApplyFingerprintInput = {
    outlet_id: trimmedOutletId,
    recommendation_token: recommendation.recommendation_token,
    budget_confirmed: true,
    initial_product_budget_bdt: approvedBudgetBdtString,
    confirm_stock_received: Boolean(confirmStockReceived),
    items: applyItems,
  }

  const canonicalOpts = buildCanonicalOptionsFromResponse(recommendation)
  const resolved = resolveApplyIdempotencyKey(
    idempotencyState,
    fingerprintInput,
    canonicalOpts
  )

  return {
    valid: true,
    request: {
      recommendation_token: recommendation.recommendation_token,
      idempotency_key: resolved.idempotencyKey,
      budget_confirmed: true,
      initial_product_budget_bdt: approvedBudgetBdtString,
      confirm_stock_received: Boolean(confirmStockReceived),
      items: applyItems,
    },
    nextIdempotencyState: resolved.nextState,
    policyAWarnings,
  }
}

export interface StorageLike {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

const VALID_ONBOARDING_STATUSES = new Set<OnboardingStatus>([
  'pending_existing_stock',
  'pending_starter_kit',
  'completed',
])

function normalizeValidOnboardingStatus(raw: unknown): OnboardingStatus | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim() as OnboardingStatus
  return VALID_ONBOARDING_STATUSES.has(trimmed) ? trimmed : null
}

function getConservativeIncompleteStatus(
  shopkeeperType: ShopkeeperType
): OnboardingStatus {
  return shopkeeperType === 'new' ? 'pending_starter_kit' : 'pending_existing_stock'
}

export function applyBackendProfileToUser(
  prevUser: AuthUser | null,
  profile: any,
  mapBranchFn: (b: any) => AuthBranch,
  storage?: StorageLike,
  authStorageKey: string = 'hb_current_user'
): AuthUser | null {
  if (!profile || !profile.id) return prevUser
  const mappedBranches = Array.isArray(profile.branches)
    ? profile.branches.map(mapBranchFn)
    : prevUser?.branches

  const resolvedShopkeeperType: ShopkeeperType =
    profile.shopkeeper_type === 'new' || profile.shopkeeper_type === 'existing'
      ? profile.shopkeeper_type
      : prevUser?.shopkeeper_type === 'new'
      ? 'new'
      : 'existing'

  const resolvedCompleted =
    profile.onboarding_completed !== undefined
      ? Boolean(profile.onboarding_completed)
      : Boolean(prevUser?.onboarding_completed)

  const backendStatus = normalizeValidOnboardingStatus(profile.onboarding_status)
  const prevStatus = normalizeValidOnboardingStatus(prevUser?.onboarding_status)

  let resolvedStatus: OnboardingStatus
  if (backendStatus) {
    resolvedStatus = backendStatus
  } else if (
    prevStatus &&
    !(prevStatus === 'completed' && profile.onboarding_completed === false)
  ) {
    resolvedStatus = prevStatus
  } else {
    resolvedStatus = getConservativeIncompleteStatus(resolvedShopkeeperType)
  }

  const updated: AuthUser = {
    id: profile.id,
    username: profile.username ?? prevUser?.username ?? '',
    fullName: profile.fullName ?? profile.full_name ?? prevUser?.fullName,
    shopName: profile.shopName ?? profile.shop_name ?? prevUser?.shopName,
    role: profile.role ?? prevUser?.role,
    phone: profile.phone ?? prevUser?.phone,
    address: profile.address ?? prevUser?.address,
    district: profile.district ?? prevUser?.district,
    area: profile.area ?? prevUser?.area,
    shopkeeper_type: resolvedShopkeeperType,
    onboarding_status: resolvedStatus,
    onboarding_completed: resolvedCompleted,
    branches: mappedBranches,
    createdAt: profile.createdAt ?? profile.created_at ?? prevUser?.createdAt,
  }

  try {
    storage?.setItem(authStorageKey, JSON.stringify(updated))
  } catch {
    // ignore storage errors cleanly
  }
  return updated
}

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0
}

function isNonNegativeInt(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0
}

function isNonNegativeFinite(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0
}

export function validateStarterApplyResponse(
  applyRes: StarterAssortmentApplyResponse | null | undefined
): { valid: boolean; error?: string } {
  if (!applyRes || typeof applyRes !== 'object') {
    return {
      valid: false,
      error: 'Server returned an empty starter assortment response.',
    }
  }
  if (applyRes.success !== true) {
    return {
      valid: false,
      error: 'Starter assortment application did not succeed (success !== true).',
    }
  }
  if (
    applyRes.onboarding_completed !== true ||
    applyRes.onboarding_status !== 'completed'
  ) {
    return {
      valid: false,
      error:
        'Starter assortment response did not authoritatively confirm onboarding completion.',
    }
  }
  if (
    !isNonEmptyString(applyRes.outlet_id) ||
    !isNonEmptyString(applyRes.user_id) ||
    !isNonEmptyString(applyRes.snapshot_id) ||
    !isNonEmptyString(applyRes.idempotency_key)
  ) {
    return {
      valid: false,
      error:
        'Starter assortment response is missing required identifier fields (outlet_id, user_id, snapshot_id, idempotency_key).',
    }
  }
  if (
    typeof applyRes.idempotent_replay !== 'boolean' ||
    typeof applyRes.confirm_stock_received !== 'boolean'
  ) {
    return {
      valid: false,
      error: 'Starter assortment response has invalid boolean flags.',
    }
  }
  if (
    typeof applyRes.confirmed_initial_budget_bdt !== 'number' ||
    !Number.isFinite(applyRes.confirmed_initial_budget_bdt) ||
    applyRes.confirmed_initial_budget_bdt <= 0 ||
    typeof applyRes.confirmed_initial_budget_poisha !== 'number' ||
    !Number.isInteger(applyRes.confirmed_initial_budget_poisha) ||
    applyRes.confirmed_initial_budget_poisha <= 0 ||
    !isNonNegativeFinite(applyRes.total_allocated_cost_bdt) ||
    !isNonNegativeInt(applyRes.total_allocated_cost_poisha)
  ) {
    return {
      valid: false,
      error: 'Starter assortment response has invalid budget or allocation monetary fields.',
    }
  }
  if (
    !isNonNegativeInt(applyRes.created_products_count) ||
    !isNonNegativeInt(applyRes.existing_products_skipped_count) ||
    !isNonNegativeInt(applyRes.created_batches_count)
  ) {
    return {
      valid: false,
      error: 'Starter assortment response has invalid product or batch counts.',
    }
  }
  if (
    !Array.isArray(applyRes.warnings) ||
    !applyRes.warnings.every((w) => typeof w === 'string')
  ) {
    return {
      valid: false,
      error: 'Starter assortment response warnings field must be an array of strings.',
    }
  }
  if (!Array.isArray(applyRes.items)) {
    return {
      valid: false,
      error: 'Starter assortment response items field must be an array.',
    }
  }
  for (const row of applyRes.items) {
    if (!row || typeof row !== 'object') {
      return {
        valid: false,
        error: 'Starter assortment response contains a malformed product entry.',
      }
    }
    if (!isNonEmptyString(row.product_id) || !isNonEmptyString(row.product_name)) {
      return {
        valid: false,
        error: 'Starter assortment item is missing required product_id or product_name.',
      }
    }
    if (
      !isNonNegativeInt(row.recommended_qty) ||
      !isNonNegativeFinite(row.unit_cost_bdt) ||
      typeof row.selling_price_bdt !== 'number' ||
      !Number.isFinite(row.selling_price_bdt) ||
      row.selling_price_bdt <= 0 ||
      !isNonNegativeInt(row.available_stock)
    ) {
      return {
        valid: false,
        error: `Starter assortment item '${row.product_id}' has invalid quantity, price, or stock fields.`,
      }
    }
    if (
      row.batch_id !== undefined &&
      row.batch_id !== null &&
      typeof row.batch_id !== 'string'
    ) {
      return {
        valid: false,
        error: `Starter assortment item '${row.product_id}' has invalid batch_id type.`,
      }
    }
  }
  return { valid: true }
}

export interface ApplySyncResult {
  synchronized: boolean
  source: 'refreshed_profile' | 'apply_fallback' | 'none'
  user: AuthUser | null
  warning: string | null
}

/**
 * Fetches and validates raw backend profile identity BEFORE any user mapping or localStorage persistence.
 * Never persists a mismatched or stale profile into localStorage.
 */
export async function refreshVerifiedProfileForUser(params: {
  expectedUserId: string
  currentUser: AuthUser | null
  hasAuthToken: boolean
  fetchProfileApi: () => Promise<any>
  mapBranchFn: (b: any) => AuthBranch
  storage?: StorageLike
  authStorageKey?: string
}): Promise<{
  identityMatched: boolean
  authoritativelyCompleted: boolean
  user: AuthUser | null
  error?: string
}> {
  const {
    expectedUserId,
    currentUser,
    hasAuthToken,
    fetchProfileApi,
    mapBranchFn,
    storage,
    authStorageKey = 'hb_current_user',
  } = params

  if (currentUser && currentUser.id !== expectedUserId) {
    return {
      identityMatched: false,
      authoritativelyCompleted: false,
      user: null,
      error: `Expected user '${expectedUserId}' does not match current session user '${currentUser.id}'.`,
    }
  }

  if (!hasAuthToken) {
    return {
      identityMatched: true,
      authoritativelyCompleted: false,
      user: null,
      error: 'Authentication token is missing during profile refresh.',
    }
  }

  let profile: any
  try {
    profile = await fetchProfileApi()
  } catch (err: any) {
    return {
      identityMatched: true,
      authoritativelyCompleted: false,
      user: null,
      error: err?.detail || err?.message || 'Server profile refresh failed.',
    }
  }

  if (!profile || !isNonEmptyString(profile.id)) {
    return {
      identityMatched: true,
      authoritativelyCompleted: false,
      user: null,
      error: 'Server profile refresh returned unavailable/empty profile.',
    }
  }

  // Validate raw backend identity BEFORE any mapping, setUser, or localStorage write
  if (profile.id !== expectedUserId || (currentUser && profile.id !== currentUser.id)) {
    return {
      identityMatched: false,
      authoritativelyCompleted: false,
      user: null,
      error: `Refreshed profile user '${profile.id}' does not match expected user '${expectedUserId}'.`,
    }
  }

  // Map in memory without persisting first; persist only when completion is authoritative
  const mapped = applyBackendProfileToUser(
    currentUser,
    profile,
    mapBranchFn,
    undefined,
    authStorageKey
  )
  if (isAuthoritativelyCompletedUser(mapped) && mapped) {
    try {
      storage?.setItem(authStorageKey, JSON.stringify(mapped))
    } catch {
      // ignore storage errors cleanly
    }
    return {
      identityMatched: true,
      authoritativelyCompleted: true,
      user: mapped,
    }
  }

  return {
    identityMatched: true,
    authoritativelyCompleted: false,
    user: mapped,
    error: 'Refreshed user profile is stale or missing authoritative completion flags.',
  }
}

/**
 * Synchronizes onboarding completion after a validated starter apply response.
 * Validates raw refreshed profile identity BEFORE any mapping or localStorage persistence.
 * Accepts refreshed profile ONLY when onboarding_completed===true and onboarding_status==='completed';
 * otherwise falls back safely for verified matching identity, or returns a clear non-blocking warning.
 */
export async function performApplyOnboardingSync(params: {
  applyRes: StarterAssortmentApplyResponse
  currentUser: AuthUser | null
  hasAuthToken: boolean
  fetchProfileApi: () => Promise<any>
  mapBranchFn: (b: any) => AuthBranch
  storage?: StorageLike
  authStorageKey?: string
}): Promise<ApplySyncResult> {
  const {
    applyRes,
    currentUser,
    hasAuthToken,
    fetchProfileApi,
    mapBranchFn,
    storage,
    authStorageKey = 'hb_current_user',
  } = params

  const applyCheck = validateStarterApplyResponse(applyRes)
  if (!applyCheck.valid) {
    return {
      synchronized: false,
      source: 'none',
      user: currentUser,
      warning: applyCheck.error || 'Cannot synchronize onboarding state from an invalid apply response.',
    }
  }

  if (currentUser && applyRes.user_id !== currentUser.id) {
    return {
      synchronized: false,
      source: 'none',
      user: currentUser,
      warning: `Starter assortment was saved on the server, but session synchronization failed because apply response user '${applyRes.user_id}' does not match current session user '${currentUser.id}'.`,
    }
  }

  const refreshOutcome = await refreshVerifiedProfileForUser({
    expectedUserId: applyRes.user_id,
    currentUser,
    hasAuthToken,
    fetchProfileApi,
    mapBranchFn,
    storage,
    authStorageKey,
  })

  if (!refreshOutcome.identityMatched) {
    return {
      synchronized: false,
      source: 'none',
      user: currentUser,
      warning: `Starter assortment was saved on the server, but ${refreshOutcome.error || 'profile identity verification failed.'}`,
    }
  }

  if (refreshOutcome.authoritativelyCompleted && refreshOutcome.user) {
    return {
      synchronized: true,
      source: 'refreshed_profile',
      user: refreshOutcome.user,
      warning: null,
    }
  }

  const candidateUser = refreshOutcome.user ?? currentUser
  const fallbackUser = applyCompletionFromStarterApplyResponse(
    candidateUser,
    applyRes,
    storage,
    authStorageKey
  )
  if (
    isAuthoritativelyCompletedUser(fallbackUser) &&
    fallbackUser?.id === applyRes.user_id &&
    (!currentUser || fallbackUser?.id === currentUser.id)
  ) {
    return {
      synchronized: true,
      source: 'apply_fallback',
      user: fallbackUser,
      warning: null,
    }
  }

  return {
    synchronized: false,
    source: 'none',
    user: currentUser,
    warning: refreshOutcome.error
      ? `Starter assortment was saved on the server, but session profile synchronization could not complete (${refreshOutcome.error}).`
      : 'Starter assortment was saved on the server, but session profile synchronization could not complete.',
  }
}

export interface StarterApplyExecutionResult {
  applySucceeded: boolean
  applyResponse: StarterAssortmentApplyResponse | null
  applyError: string | null
  profileSyncWarning: string | null
}

/**
 * Executes starter assortment apply, validates authoritative completion flags and structure before
 * surfacing success UI, and isolates post-apply profile-refresh errors from apply success.
 */
export async function executeStarterApplySubmission(params: {
  applyApiFn: () => Promise<StarterAssortmentApplyResponse>
  syncOnboardingFn: (
    applyRes: StarterAssortmentApplyResponse
  ) => Promise<ApplySyncResult | void>
}): Promise<StarterApplyExecutionResult> {
  let applyRes: StarterAssortmentApplyResponse
  try {
    applyRes = await params.applyApiFn()
  } catch (err: any) {
    return {
      applySucceeded: false,
      applyResponse: null,
      applyError:
        err?.detail || err?.message || 'Failed to apply starter assortment.',
      profileSyncWarning: null,
    }
  }

  const check = validateStarterApplyResponse(applyRes)
  if (!check.valid) {
    return {
      applySucceeded: false,
      applyResponse: null,
      applyError: check.error || 'Invalid starter assortment response from server.',
      profileSyncWarning: null,
    }
  }

  let profileSyncWarning: string | null = null
  try {
    const syncOutcome = await params.syncOnboardingFn(applyRes)
    if (syncOutcome && typeof syncOutcome === 'object' && !syncOutcome.synchronized) {
      profileSyncWarning =
        syncOutcome.warning ||
        'Starter assortment was saved on the server, but syncing your session profile failed.'
    }
  } catch (syncErr: any) {
    profileSyncWarning =
      syncErr?.detail ||
      syncErr?.message ||
      'Starter assortment was saved on the server, but syncing your session profile failed. Refreshing or navigating to Dashboard will reload your profile.'
  }

  return {
    applySucceeded: true,
    applyResponse: applyRes,
    applyError: null,
    profileSyncWarning,
  }
}

export function applyCompletionFromStarterApplyResponse(
  prevUser: AuthUser | null,
  applyRes: StarterAssortmentApplyResponse,
  storage?: StorageLike,
  authStorageKey: string = 'hb_current_user'
): AuthUser | null {
  if (
    !prevUser ||
    !validateStarterApplyResponse(applyRes).valid ||
    applyRes.user_id !== prevUser.id
  ) {
    return prevUser
  }

  const updatedBranches = prevUser.branches?.map((branch) => {
    const branchId = branch.outlet_id || branch.id
    if (branchId === applyRes.outlet_id) {
      return {
        ...branch,
        initial_budget_bdt: applyRes.confirmed_initial_budget_bdt,
      }
    }
    return branch
  })

  const updated: AuthUser = {
    ...prevUser,
    onboarding_completed: Boolean(applyRes.onboarding_completed),
    onboarding_status: applyRes.onboarding_status,
    branches: updatedBranches,
  }

  try {
    storage?.setItem(authStorageKey, JSON.stringify(updated))
  } catch {
    // ignore storage errors
  }
  return updated
}

export async function performManualOnboardingComplete(params: {
  currentUser: AuthUser | null
  hasAuthToken: boolean
  completeOnboardingApi: () => Promise<any>
  mapBranchFn: (b: any) => AuthBranch
  storage?: StorageLike
  authStorageKey?: string
}): Promise<{ success: boolean; user: AuthUser | null; error?: string }> {
  const {
    currentUser,
    hasAuthToken,
    completeOnboardingApi,
    mapBranchFn,
    storage,
    authStorageKey = 'hb_current_user',
  } = params

  if (!currentUser) {
    return { success: false, user: null, error: 'No authenticated user.' }
  }

  if (!hasAuthToken) {
    return {
      success: false,
      user: currentUser,
      error: 'Authentication token is required to confirm onboarding completion on the server.',
    }
  }

  try {
    const profile = await completeOnboardingApi()
    if (
      !profile ||
      profile.onboarding_completed !== true ||
      profile.onboarding_status !== 'completed'
    ) {
      return {
        success: false,
        user: currentUser,
        error: 'Backend did not confirm onboarding completion.',
      }
    }
    const updated = applyBackendProfileToUser(
      currentUser,
      profile,
      mapBranchFn,
      storage,
      authStorageKey
    )
    return { success: true, user: updated }
  } catch (err: any) {
    return {
      success: false,
      user: currentUser,
      error: err?.detail || err?.message || 'Could not complete onboarding on server.',
    }
  }
}

export async function executeManualOnboardingSkip(params: {
  completeOnboardingFn: () => Promise<{ success: boolean; error?: string }>
}): Promise<{ success: boolean; error?: string }> {
  return params.completeOnboardingFn()
}
