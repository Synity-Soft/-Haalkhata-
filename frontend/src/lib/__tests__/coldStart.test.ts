import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  STARTER_BUDGET_HINTS_BDT,
  getEditableBudgetHint,
  validateBdtDecimal,
  computeStarterApplyFingerprint,
  resolveApplyIdempotencyKey,
  type StarterApplyFingerprintInput,
} from '../coldStart'

describe('Cold-Start Helpers (Step 3.2.2C.2)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('validateBdtDecimal', () => {
    it('accepts positive integer and up-to-2-decimal BDT values without float drift', () => {
      expect(validateBdtDecimal('15000')).toEqual({
        valid: true,
        poisha: 1500000,
        normalizedBdt: '15000',
      })
      expect(validateBdtDecimal('1234.5')).toEqual({
        valid: true,
        poisha: 123450,
        normalizedBdt: '1234.50',
      })
      expect(validateBdtDecimal('19.99')).toEqual({
        valid: true,
        poisha: 1999,
        normalizedBdt: '19.99',
      })
      expect(validateBdtDecimal(0.01)).toEqual({
        valid: true,
        poisha: 1,
        normalizedBdt: '0.01',
      })
      expect(validateBdtDecimal('0050.20')).toEqual({
        valid: true,
        poisha: 5020,
        normalizedBdt: '50.20',
      })
    })

    it('rejects >2 decimal places, non-positive values, and non-finite/invalid inputs', () => {
      expect(validateBdtDecimal('10.123').valid).toBe(false)
      expect(validateBdtDecimal(10.005).valid).toBe(false)
      expect(validateBdtDecimal('0').valid).toBe(false)
      expect(validateBdtDecimal(0).valid).toBe(false)
      expect(validateBdtDecimal('-100').valid).toBe(false)
      expect(validateBdtDecimal('').valid).toBe(false)
      expect(validateBdtDecimal(null).valid).toBe(false)
      expect(validateBdtDecimal(true).valid).toBe(false)
      expect(validateBdtDecimal(Number.NaN).valid).toBe(false)
      expect(validateBdtDecimal(Number.POSITIVE_INFINITY).valid).toBe(false)
      expect(validateBdtDecimal('1e3').valid).toBe(false)
    })
  })

  describe('getEditableBudgetHint', () => {
    it('returns display-only editable hints aligned with backend business sizes', () => {
      expect(STARTER_BUDGET_HINTS_BDT.Small).toBe(30000)
      expect(getEditableBudgetHint('small')).toEqual({
        businessSize: 'Small',
        suggestedBudgetBdt: 30000,
        isEditable: true,
        requiresExplicitConfirmation: true,
      })
      expect(getEditableBudgetHint('Premium supermarket').suggestedBudgetBdt).toBe(230000)
      expect(getEditableBudgetHint('UnknownSize')).toEqual({
        businessSize: null,
        suggestedBudgetBdt: null,
        isEditable: true,
        requiresExplicitConfirmation: true,
      })
    })
  })

  describe('idempotency fingerprint and key lifecycle', () => {
    const basePayload: StarterApplyFingerprintInput = {
      recommendation_token: 'snap-token-1',
      budget_confirmed: true,
      initial_product_budget_bdt: 30000,
      confirm_stock_received: false,
      items: [
        {
          product_id: 'PRD001',
          recommended_qty: 10,
          unit_cost_bdt: 68,
          selling_price_bdt: 75,
          received_qty: 0,
        },
        {
          product_id: 'PRD002',
          recommended_qty: 5,
          unit_cost_bdt: 140,
          selling_price_bdt: 155,
          received_qty: 0,
        },
      ],
    }

    it('treats formatting-equivalent BDT numbers as identical payload and reuses idempotency key on retry', () => {
      const uuidSpy = vi
        .spyOn(globalThis.crypto, 'randomUUID')
        .mockReturnValue('11111111-1111-4111-8111-111111111111')

      const first = resolveApplyIdempotencyKey({ key: null, fingerprint: null }, basePayload)
      expect(first.reused).toBe(false)
      expect(first.idempotencyKey).toBe('11111111-1111-4111-8111-111111111111')
      expect(uuidSpy).toHaveBeenCalledTimes(1)

      const retrySame = resolveApplyIdempotencyKey(first.nextState, {
        ...basePayload,
        initial_product_budget_bdt: '30000.00',
        items: [
          {
            product_id: 'PRD001',
            recommended_qty: 10,
            unit_cost_bdt: '68.00',
            selling_price_bdt: '75.0',
            received_qty: 0,
          },
          ...basePayload.items.slice(1),
        ],
      })

      expect(retrySame.reused).toBe(true)
      expect(retrySame.idempotencyKey).toBe('11111111-1111-4111-8111-111111111111')
      expect(uuidSpy).toHaveBeenCalledTimes(1)
    })

    it('regenerates idempotency key when selection, selling price, receipt status, or snapshot changes', () => {
      const uuidSpy = vi
        .spyOn(globalThis.crypto, 'randomUUID')
        .mockReturnValueOnce('11111111-1111-4111-8111-111111111111')
        .mockReturnValueOnce('22222222-2222-4222-8222-222222222222')
        .mockReturnValueOnce('33333333-3333-4333-8333-333333333333')
        .mockReturnValueOnce('44444444-4444-4444-8444-444444444444')

      const s1 = resolveApplyIdempotencyKey({ key: null, fingerprint: null }, basePayload)

      // 1. Selling price edit -> new key
      const s2 = resolveApplyIdempotencyKey(s1.nextState, {
        ...basePayload,
        items: [{ ...basePayload.items[0], selling_price_bdt: 78 }, basePayload.items[1]],
      })
      expect(s2.reused).toBe(false)
      expect(s2.idempotencyKey).toBe('22222222-2222-4222-8222-222222222222')

      // 2. Omitting an item -> new key
      const s3 = resolveApplyIdempotencyKey(s2.nextState, {
        ...basePayload,
        items: [basePayload.items[0]],
      })
      expect(s3.reused).toBe(false)
      expect(s3.idempotencyKey).toBe('33333333-3333-4333-8333-333333333333')

      // 3. Toggling stock receipt or snapshot token -> new key
      const s4 = resolveApplyIdempotencyKey(s3.nextState, {
        ...basePayload,
        items: [basePayload.items[0]],
        confirm_stock_received: true,
      })
      expect(s4.reused).toBe(false)
      expect(s4.idempotencyKey).toBe('44444444-4444-4444-8444-444444444444')
      expect(uuidSpy).toHaveBeenCalledTimes(4)
      expect(computeStarterApplyFingerprint(basePayload)).not.toBe(s3.nextState.fingerprint)
    })
  })
})
