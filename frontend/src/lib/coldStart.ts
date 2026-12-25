import type {
  ColdStartMonetaryInput,
  StarterAssortmentApplyRequest,
} from '@/lib/api'

/**
 * Display-only 5-day product purchasing budget hints aligned with backend
 * EDITABLE_BUDGET_SUGGESTIONS_BDT (Decision D4). Strictly non-authoritative hints;
 * requires explicit shopkeeper confirmation before calling the recommendation API.
 */
export const STARTER_BUDGET_HINTS_BDT: Readonly<Record<string, number>> = {
  Micro: 11000,
  Small: 30000,
  Medium: 43500,
  'Large supermarket': 230000,
  'Premium supermarket': 230000,
}

export interface EditableBudgetHint {
  businessSize: string | null
  suggestedBudgetBdt: number | null
  isEditable: true
  requiresExplicitConfirmation: true
}

export function getEditableBudgetHint(businessSize?: string | null): EditableBudgetHint {
  const clean = typeof businessSize === 'string' ? businessSize.trim() : ''
  const matchedKey = clean
    ? Object.keys(STARTER_BUDGET_HINTS_BDT).find(
        (key) => key.toLowerCase() === clean.toLowerCase()
      )
    : undefined

  return {
    businessSize: matchedKey ?? null,
    suggestedBudgetBdt: matchedKey ? STARTER_BUDGET_HINTS_BDT[matchedKey] : null,
    isEditable: true,
    requiresExplicitConfirmation: true,
  }
}

export interface BdtValidationResult {
  valid: boolean
  poisha?: number
  normalizedBdt?: string
  error?: string
}

/**
 * Validates BDT monetary input strictly on string/decimal digits (max 2 decimal places)
 * without float multiplication drift. Backend remains authoritative.
 */
export function validateBdtDecimal(
  value: unknown,
  options?: { fieldName?: string }
): BdtValidationResult {
  const fieldName = options?.fieldName || 'Amount (BDT)'

  if (value === null || value === undefined || typeof value === 'boolean') {
    return { valid: false, error: `${fieldName} is required.` }
  }

  let raw: string
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { valid: false, error: `${fieldName} must be a finite number.` }
    }
    raw = value.toString()
  } else if (typeof value === 'string') {
    raw = value.trim()
  } else {
    return { valid: false, error: `${fieldName} must be numeric.` }
  }

  if (!raw) {
    return { valid: false, error: `${fieldName} is required.` }
  }

  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) {
    return { valid: false, error: `${fieldName} must be a plain decimal number.` }
  }

  if (raw.startsWith('-')) {
    return { valid: false, error: `${fieldName} must be greater than 0 BDT.` }
  }

  const [wholePart, fracPart = ''] = raw.split('.')
  if (fracPart.length > 2) {
    return {
      valid: false,
      error: `${fieldName} can have at most 2 decimal places.`,
    }
  }

  const paddedFrac = fracPart.padEnd(2, '0')
  const poisha = Number(`${wholePart}${paddedFrac}`)
  if (!Number.isSafeInteger(poisha) || poisha <= 0) {
    return { valid: false, error: `${fieldName} must be greater than 0 BDT.` }
  }

  const normalizedWhole = String(BigInt(wholePart))
  const normalizedBdt =
    fracPart.length > 0 ? `${normalizedWhole}.${paddedFrac}` : normalizedWhole

  return {
    valid: true,
    poisha,
    normalizedBdt,
  }
}

function normalizeOptionalString(val: string | null | undefined): string | null {
  if (val === null || val === undefined) return null
  const trimmed = String(val).trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizeMonetaryForFingerprint(
  val: ColdStartMonetaryInput | null | undefined
): string | null {
  if (val === null || val === undefined) return null
  if (typeof val === 'string' && val.trim() === '') return null
  const res = validateBdtDecimal(val)
  if (res.valid && res.poisha !== undefined) {
    return String(res.poisha)
  }
  return String(val).trim()
}

export type StarterApplyFingerprintInput = Omit<
  StarterAssortmentApplyRequest,
  'idempotency_key'
> & {
  outlet_id?: string | null
}

export interface StarterApplyCanonicalOptions {
  /**
   * Approved unit costs by product_id in integer poisha (e.g., from
   * ColdStartRecommendationsResponse.items[].estimated_unit_cost_poisha).
   * Ensures omitting optional unit_cost_bdt matches explicitly passing the
   * snapshot-approved cost, mirroring backend starter_apply_service.
   */
  approvedUnitCostsPoisha?: Readonly<Record<string, number>>
  /**
   * Approved snapshot budget in integer poisha (e.g., from
   * budget_summary.initial_product_budget_poisha). Ensures omitting
   * initial_product_budget_bdt matches explicitly passing the approved budget.
   */
  approvedBudgetPoisha?: number | null
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    if (typeof globalThis.atob !== 'function') return null
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/')
    const padLen = (4 - (normalized.length % 4)) % 4
    const padded = normalized + '='.repeat(padLen)
    const binary = globalThis.atob(padded)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const text = new TextDecoder().decode(bytes)
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function extractSnapshotClaimsHints(token: string): {
  budgetPoisha: number | null
  unitCostsPoisha: Record<string, number>
} {
  const parts = token.trim().split('.')
  if (parts.length !== 3) {
    return { budgetPoisha: null, unitCostsPoisha: {} }
  }
  const claims = decodeBase64UrlJson(parts[1])
  if (!claims || claims.type !== 'cold_start_snapshot') {
    return { budgetPoisha: null, unitCostsPoisha: {} }
  }

  const budgetPoisha =
    typeof claims.budget_poisha === 'number' && Number.isSafeInteger(claims.budget_poisha)
      ? claims.budget_poisha
      : null

  const unitCostsPoisha: Record<string, number> = {}
  if (claims.items && typeof claims.items === 'object') {
    for (const [pid, pair] of Object.entries(claims.items as Record<string, unknown>)) {
      if (Array.isArray(pair) && pair.length >= 2 && typeof pair[1] === 'number' && Number.isSafeInteger(pair[1])) {
        unitCostsPoisha[pid.trim()] = pair[1]
      }
    }
  }

  return { budgetPoisha, unitCostsPoisha }
}

/**
 * Produces a deterministic fingerprint string for an apply payload (excluding idempotency_key)
 * aligned with backend starter_apply_service canonicalization:
 * - sorts items by trimmed product_id
 * - resolves omitted approved unit_cost_bdt and budget against snapshot hints when available
 * - normalizes inactive batch_received_date / expiry_date to null when not receiving stock
 * - preserves omitted batch_received_date as null when active (never invents client date.today())
 * - normalizes monetary fields into integer-poisha canonical strings
 */
export function computeStarterApplyFingerprint(
  payload: StarterApplyFingerprintInput,
  options?: StarterApplyCanonicalOptions
): string {
  const trimmedToken = String(payload.recommendation_token ?? '').trim()
  const tokenHints = extractSnapshotClaimsHints(trimmedToken)
  const confirmStockReceived = Boolean(payload.confirm_stock_received)

  let normalizedBudgetPoisha = normalizeMonetaryForFingerprint(
    payload.initial_product_budget_bdt
  )
  if (normalizedBudgetPoisha === null) {
    const fallbackBudget =
      options?.approvedBudgetPoisha ?? tokenHints.budgetPoisha
    if (
      fallbackBudget !== null &&
      fallbackBudget !== undefined &&
      Number.isSafeInteger(fallbackBudget) &&
      fallbackBudget > 0
    ) {
      normalizedBudgetPoisha = String(fallbackBudget)
    }
  }

  const normalizedItems = (payload.items || [])
    .map((item) => {
      const pid = String(item.product_id ?? '').trim()
      const receivedQty = Number(item.received_qty ?? 0)
      const isReceivingBatch = confirmStockReceived && receivedQty > 0

      let unitCostPoisha = normalizeMonetaryForFingerprint(item.unit_cost_bdt)
      if (unitCostPoisha === null) {
        const approvedCost =
          options?.approvedUnitCostsPoisha?.[pid] ?? tokenHints.unitCostsPoisha[pid]
        if (
          approvedCost !== undefined &&
          Number.isSafeInteger(approvedCost) &&
          approvedCost > 0
        ) {
          unitCostPoisha = String(approvedCost)
        }
      }

      return {
        product_id: pid,
        recommended_qty: Number(item.recommended_qty),
        unit_cost_poisha: unitCostPoisha,
        selling_price_poisha: normalizeMonetaryForFingerprint(item.selling_price_bdt),
        received_qty: receivedQty,
        batch_received_date: isReceivingBatch
          ? normalizeOptionalString(item.batch_received_date)
          : null,
        expiry_date: isReceivingBatch
          ? normalizeOptionalString(item.expiry_date)
          : null,
      }
    })
    .sort((a, b) =>
      a.product_id < b.product_id ? -1 : a.product_id > b.product_id ? 1 : 0
    )

  const canonical = {
    outlet_id: normalizeOptionalString(payload.outlet_id),
    recommendation_token: trimmedToken,
    budget_confirmed: Boolean(payload.budget_confirmed),
    initial_product_budget_poisha: normalizedBudgetPoisha,
    confirm_stock_received: confirmStockReceived,
    items: normalizedItems,
  }

  return JSON.stringify(canonical)
}

export function generateIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID()
  }

  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(16)
    cryptoObj.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }

  throw new Error(
    'Secure randomness unavailable: crypto.randomUUID or crypto.getRandomValues is required to generate an idempotency key.'
  )
}

export interface IdempotencyState {
  key: string | null
  fingerprint: string | null
}

/**
 * Reuses the existing idempotency key when retrying an identical apply payload,
 * and mints a fresh key whenever the snapshot or any item/price/receipt parameter changes.
 */
export function resolveApplyIdempotencyKey(
  currentState: IdempotencyState,
  payload: StarterApplyFingerprintInput,
  options?: StarterApplyCanonicalOptions
): {
  idempotencyKey: string
  nextState: { key: string; fingerprint: string }
  reused: boolean
} {
  const nextFingerprint = computeStarterApplyFingerprint(payload, options)
  if (currentState.key && currentState.fingerprint === nextFingerprint) {
    return {
      idempotencyKey: currentState.key,
      nextState: {
        key: currentState.key,
        fingerprint: nextFingerprint,
      },
      reused: true,
    }
  }

  const freshKey = generateIdempotencyKey()
  return {
    idempotencyKey: freshKey,
    nextState: {
      key: freshKey,
      fingerprint: nextFingerprint,
    },
    reused: false,
  }
}
