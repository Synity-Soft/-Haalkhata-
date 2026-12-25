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

function normalizeMonetaryForFingerprint(
  val: ColdStartMonetaryInput | null | undefined
): string | null {
  if (val === null || val === undefined || val === '') return null
  const res = validateBdtDecimal(val)
  if (res.valid && res.poisha !== undefined) {
    return String(res.poisha)
  }
  return String(val).trim()
}

export type StarterApplyFingerprintInput = Omit<
  StarterAssortmentApplyRequest,
  'idempotency_key'
>

/**
 * Produces a deterministic fingerprint string for an apply payload (excluding idempotency_key)
 * so identical retries reuse the same key while any mutation regenerates a new key.
 */
export function computeStarterApplyFingerprint(
  payload: StarterApplyFingerprintInput
): string {
  const canonical = {
    recommendation_token: payload.recommendation_token,
    budget_confirmed: Boolean(payload.budget_confirmed),
    initial_product_budget_poisha: normalizeMonetaryForFingerprint(
      payload.initial_product_budget_bdt
    ),
    confirm_stock_received: Boolean(payload.confirm_stock_received),
    items: (payload.items || []).map((item) => ({
      product_id: item.product_id,
      recommended_qty: item.recommended_qty,
      unit_cost_poisha: normalizeMonetaryForFingerprint(item.unit_cost_bdt),
      selling_price_poisha: normalizeMonetaryForFingerprint(item.selling_price_bdt),
      received_qty: item.received_qty ?? 0,
      batch_received_date: item.batch_received_date ?? null,
      expiry_date: item.expiry_date ?? null,
    })),
  }

  return JSON.stringify(canonical)
}

export function generateIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID()
  }
  const ts = Date.now().toString(36)
  const randA = Math.random().toString(36).slice(2, 10)
  const randB = Math.random().toString(36).slice(2, 10)
  return `cs-${ts}-${randA}-${randB}`.slice(0, 64)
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
  payload: StarterApplyFingerprintInput
): {
  idempotencyKey: string
  nextState: { key: string; fingerprint: string }
  reused: boolean
} {
  const nextFingerprint = computeStarterApplyFingerprint(payload)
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
