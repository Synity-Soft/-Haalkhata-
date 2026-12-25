import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  STARTER_BUDGET_HINTS_BDT,
  getEditableBudgetHint,
  validateBdtDecimal,
  generateIdempotencyKey,
  resolveApplyIdempotencyKey,
  type StarterApplyFingerprintInput,
} from '../coldStart'

describe('Cold-Start Helpers (Step 3.2.2C.2)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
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

  describe('generateIdempotencyKey (F1 secure randomness)', () => {
    it('uses crypto.randomUUID when available', () => {
      const uuidSpy = vi
        .spyOn(globalThis.crypto, 'randomUUID')
        .mockReturnValue('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')

      expect(generateIdempotencyKey()).toBe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
      expect(uuidSpy).toHaveBeenCalledTimes(1)
    })

    it('falls back to crypto.getRandomValues UUIDv4 without Math.random when randomUUID is absent', () => {
      const mathRandomSpy = vi.spyOn(Math, 'random')
      const getRandomValuesMock = vi.fn((arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) {
          arr[i] = i + 1
        }
        return arr
      })

      vi.stubGlobal('crypto', {
        getRandomValues: getRandomValuesMock,
      })

      const key = generateIdempotencyKey()
      expect(getRandomValuesMock).toHaveBeenCalledTimes(1)
      expect(mathRandomSpy).not.toHaveBeenCalled()
      expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      expect(key.length).toBeLessThanOrEqual(64)
    })

    it('throws an explicit error when secure randomness is unavailable', () => {
      vi.stubGlobal('crypto', undefined)
      expect(() => generateIdempotencyKey()).toThrow(/Secure randomness unavailable/i)

      vi.stubGlobal('crypto', {})
      expect(() => generateIdempotencyKey()).toThrow(/Secure randomness unavailable/i)
    })
  })

  describe('idempotency fingerprint and key lifecycle (F2 & F3)', () => {
    const basePayload: StarterApplyFingerprintInput = {
      recommendation_token: 'snap-token-1',
      budget_confirmed: true,
      initial_product_budget_bdt: 30000,
      confirm_stock_received: true,
      items: [
        {
          product_id: 'PRD001',
          recommended_qty: 10,
          unit_cost_bdt: 68,
          selling_price_bdt: 75,
          received_qty: 5,
          batch_received_date: '2026-12-20',
          expiry_date: '2027-06-30',
        },
        {
          product_id: 'PRD002',
          recommended_qty: 4,
          unit_cost_bdt: 140,
          selling_price_bdt: 155,
          received_qty: 4,
          batch_received_date: '2026-12-20',
          expiry_date: '2027-08-15',
        },
      ],
    }

    it('reuses key on identical payloads, formatting equivalents, reordered items, and omitted vs explicit defaults', () => {
      let counter = 0
      vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(
        () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`
      )

      const first = resolveApplyIdempotencyKey({ key: null, fingerprint: null }, basePayload)
      expect(first.reused).toBe(false)

      // Formatting-equivalent BDT values + reversed item order (matches backend sort by product_id)
      const reorderedAndEquivalent = resolveApplyIdempotencyKey(first.nextState, {
        ...basePayload,
        initial_product_budget_bdt: '30000.00',
        items: [
          {
            ...basePayload.items[1],
            unit_cost_bdt: '140.0',
            selling_price_bdt: '155.00',
          },
          {
            ...basePayload.items[0],
            product_id: ' PRD001 ',
            unit_cost_bdt: '68.00',
            selling_price_bdt: '75.0',
          },
        ],
      })
      expect(reorderedAndEquivalent.reused).toBe(true)
      expect(reorderedAndEquivalent.idempotencyKey).toBe(first.idempotencyKey)

      // Omitted vs explicit defaults must produce identical fingerprints
      const omittedDefaults: StarterApplyFingerprintInput = {
        recommendation_token: 'snap-token-2',
        budget_confirmed: false,
        items: [{ product_id: 'PRD001', recommended_qty: 10 }],
      }
      const explicitDefaults: StarterApplyFingerprintInput = {
        recommendation_token: 'snap-token-2',
        budget_confirmed: false,
        initial_product_budget_bdt: null,
        confirm_stock_received: false,
        items: [
          {
            product_id: 'PRD001',
            recommended_qty: 10,
            unit_cost_bdt: null,
            selling_price_bdt: undefined,
            received_qty: 0,
            batch_received_date: '',
            expiry_date: null,
          },
        ],
      }
      const sOmitted = resolveApplyIdempotencyKey({ key: null, fingerprint: null }, omittedDefaults)
      const sExplicit = resolveApplyIdempotencyKey(sOmitted.nextState, explicitDefaults)
      expect(sExplicit.reused).toBe(true)
      expect(sExplicit.idempotencyKey).toBe(sOmitted.idempotencyKey)
    })

    it('F3.1: treats omitted unit_cost_bdt identically to explicit approved snapshot cost via options or JWT claims', () => {
      let counter = 0
      vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(
        () => `22222222-2222-4222-8222-${String(++counter).padStart(12, '0')}`
      )

      // 1. Explicit options.approvedUnitCostsPoisha + approvedBudgetPoisha
      const canonicalOpts = {
        approvedBudgetPoisha: 3000000,
        approvedUnitCostsPoisha: { PRD001: 6800 },
      }
      const omittedPayload: StarterApplyFingerprintInput = {
        recommendation_token: 'snap-token-opts',
        budget_confirmed: true,
        items: [{ product_id: 'PRD001', recommended_qty: 10 }],
      }
      const explicitApprovedPayload: StarterApplyFingerprintInput = {
        recommendation_token: 'snap-token-opts',
        budget_confirmed: true,
        initial_product_budget_bdt: '30000.00',
        items: [{ product_id: 'PRD001', recommended_qty: 10, unit_cost_bdt: 68 }],
      }

      const s1 = resolveApplyIdempotencyKey({ key: null, fingerprint: null }, omittedPayload, canonicalOpts)
      const s2 = resolveApplyIdempotencyKey(s1.nextState, explicitApprovedPayload, canonicalOpts)
      expect(s2.reused).toBe(true)
      expect(s2.idempotencyKey).toBe(s1.idempotencyKey)

      // Mismatched/modified unit_cost_bdt still regenerates key
      const s3 = resolveApplyIdempotencyKey(
        s2.nextState,
        {
          ...omittedPayload,
          items: [{ product_id: 'PRD001', recommended_qty: 10, unit_cost_bdt: 69 }],
        },
        canonicalOpts
      )
      expect(s3.reused).toBe(false)

      // 2. Automatically extracts snapshot cost & budget hints from a valid snapshot JWT payload when options omitted
      const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
      const claims = btoa(
        JSON.stringify({
          type: 'cold_start_snapshot',
          snapshot_id: 'SNAP-ABC',
          budget_poisha: 3000000,
          items: { PRD001: [10, 6800] },
        })
      )
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
      const jwtToken = `${header}.${claims}.fakesig`

      const j1 = resolveApplyIdempotencyKey(
        { key: null, fingerprint: null },
        {
          recommendation_token: jwtToken,
          budget_confirmed: true,
          items: [{ product_id: 'PRD001', recommended_qty: 10 }],
        }
      )
      const j2 = resolveApplyIdempotencyKey(j1.nextState, {
        recommendation_token: jwtToken,
        budget_confirmed: true,
        initial_product_budget_bdt: 30000,
        items: [{ product_id: 'PRD001', recommended_qty: 10, unit_cost_bdt: '68.00' }],
      })
      expect(j2.reused).toBe(true)
      expect(j2.idempotencyKey).toBe(j1.idempotencyKey)
    })

    it('F3.2: normalizes inactive receipt dates to null and avoids inventing client dates when omitted', () => {
      let counter = 0
      vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(
        () => `33333333-3333-4333-8333-${String(++counter).padStart(12, '0')}`
      )

      // Inactive batch receipt (confirm_stock_received=false or received_qty=0) ignores stray date strings
      const cleanNoReceipt = resolveApplyIdempotencyKey(
        { key: null, fingerprint: null },
        {
          recommendation_token: 'snap-date-1',
          budget_confirmed: true,
          confirm_stock_received: false,
          items: [{ product_id: 'PRD001', recommended_qty: 10, received_qty: 0 }],
        }
      )
      const leftoverDateNoReceipt = resolveApplyIdempotencyKey(cleanNoReceipt.nextState, {
        recommendation_token: 'snap-date-1',
        budget_confirmed: true,
        confirm_stock_received: false,
        items: [
          {
            product_id: 'PRD001',
            recommended_qty: 10,
            received_qty: 0,
            batch_received_date: '2026-12-20',
            expiry_date: '2027-06-30',
          },
        ],
      })
      expect(leftoverDateNoReceipt.reused).toBe(true)

      // Active receipt with omitted batch_received_date keeps key consistent with omitted retry,
      // and does NOT equate omitted date with an arbitrary client date string
      const activeOmittedDate = resolveApplyIdempotencyKey(
        { key: null, fingerprint: null },
        {
          recommendation_token: 'snap-date-2',
          budget_confirmed: true,
          confirm_stock_received: true,
          items: [{ product_id: 'PRD001', recommended_qty: 10, received_qty: 5 }],
        }
      )
      const activeOmittedRetry = resolveApplyIdempotencyKey(activeOmittedDate.nextState, {
        recommendation_token: 'snap-date-2',
        budget_confirmed: true,
        confirm_stock_received: true,
        items: [
          {
            product_id: 'PRD001',
            recommended_qty: 10,
            received_qty: 5,
            batch_received_date: '',
          },
        ],
      })
      expect(activeOmittedRetry.reused).toBe(true)

      const activeExplicitDate = resolveApplyIdempotencyKey(activeOmittedRetry.nextState, {
        recommendation_token: 'snap-date-2',
        budget_confirmed: true,
        confirm_stock_received: true,
        items: [
          {
            product_id: 'PRD001',
            recommended_qty: 10,
            received_qty: 5,
            batch_received_date: '2026-12-26',
          },
        ],
      })
      expect(activeExplicitDate.reused).toBe(false)
    })

    it('generates a new idempotency key when any field mutates independently', () => {
      let counter = 0
      const uuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(
        () => `11111111-1111-4111-8111-${String(++counter).padStart(12, '0')}`
      )

      const initial = resolveApplyIdempotencyKey({ key: null, fingerprint: null }, basePayload)
      const seenKeys = new Set<string>([initial.idempotencyKey])

      const mutations: Array<[string, StarterApplyFingerprintInput]> = [
        ['recommendation_token', { ...basePayload, recommendation_token: 'snap-token-2' }],
        ['budget_confirmed', { ...basePayload, budget_confirmed: false }],
        ['initial_product_budget_bdt', { ...basePayload, initial_product_budget_bdt: 32000 }],
        ['product selection (omitted)', { ...basePayload, items: [basePayload.items[0]] }],
        ['recommended_qty', { ...basePayload, items: [{ ...basePayload.items[0], recommended_qty: 12 }, basePayload.items[1]] }],
        ['unit_cost_bdt', { ...basePayload, items: [{ ...basePayload.items[0], unit_cost_bdt: 69 }, basePayload.items[1]] }],
        ['selling_price_bdt', { ...basePayload, items: [{ ...basePayload.items[0], selling_price_bdt: 79 }, basePayload.items[1]] }],
        ['confirm_stock_received', { ...basePayload, confirm_stock_received: false }],
        ['received_qty', { ...basePayload, items: [{ ...basePayload.items[0], received_qty: 6 }, basePayload.items[1]] }],
        ['batch_received_date', { ...basePayload, items: [{ ...basePayload.items[0], batch_received_date: '2026-12-21' }, basePayload.items[1]] }],
        ['expiry_date', { ...basePayload, items: [{ ...basePayload.items[0], expiry_date: '2027-07-15' }, basePayload.items[1]] }],
      ]

      for (const [label, mutatedPayload] of mutations) {
        const res = resolveApplyIdempotencyKey(initial.nextState, mutatedPayload)
        expect(res.reused, `Expected mutation of ${label} to regenerate key`).toBe(false)
        expect(seenKeys.has(res.idempotencyKey), `Duplicate key for ${label}`).toBe(false)
        seenKeys.add(res.idempotencyKey)
      }

      expect(uuidSpy).toHaveBeenCalledTimes(1 + mutations.length)
    })
  })
})
