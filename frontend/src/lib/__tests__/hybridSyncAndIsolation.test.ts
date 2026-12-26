import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  computeHybridCreditBreakdown,
  computeHybridSupplierDueBreakdown,
  computeHybridExpenseBreakdown,
  clearSyncedLocalCachesForLogout,
  hydrateOutletLedgerFromServer,
  syncPendingOutbox,
  getLastSyncAtForUser,
  setLastSyncAtForUser,
} from '../sync'
import { api, ApiError } from '../api'
import { db } from '@/db/schema'
import type { Credit, SupplierDue, Expense, OutboxEntry } from '@/types'

// ─── In-memory Dexie Table Mock Helper ────────────────────────────────────────

function makeMockTable<T extends { id: string }>(initial: T[] = []) {
  const store = new Map<string, T>(initial.map((r) => [r.id, { ...r }]))
  return {
    _store: store,
    async put(item: T) {
      store.set(item.id, { ...item })
      return item.id
    },
    async bulkPut(items: T[]) {
      for (const item of items) store.set(item.id, { ...item })
    },
    async update(id: string, patch: Partial<T>) {
      const prev = store.get(id)
      if (!prev) return 0
      store.set(id, { ...prev, ...patch })
      return 1
    },
    async delete(id: string) {
      store.delete(id)
    },
    async bulkDelete(ids: string[]) {
      for (const id of ids) store.delete(id)
    },
    async clear() {
      store.clear()
    },
    where(field: string) {
      return {
        equals(val: any) {
          return {
            filter(pred: (item: T) => boolean) {
              return {
                async toArray() {
                  return Array.from(store.values()).filter(
                    (row) => (row as any)[field] === val && pred(row)
                  )
                },
              }
            },
            async toArray() {
              return Array.from(store.values()).filter((row) => (row as any)[field] === val)
            },
          }
        },
      }
    },
    orderBy(_field: string) {
      return {
        filter(pred: (item: T) => boolean) {
          return {
            async toArray() {
              return Array.from(store.values()).filter(pred)
            },
          }
        },
      }
    },
    filter(pred: (item: T) => boolean) {
      return {
        async toArray() {
          return Array.from(store.values()).filter(pred)
        },
      }
    },
    async toArray() {
      return Array.from(store.values())
    },
  }
}

describe('Hybrid Ledger Breakdowns (Verified vs Pending vs Conflict)', () => {
  it('computes verified, pending delta, and estimated total for customer credits accurately', () => {
    const credits: Credit[] = [
      {
        id: 'CRD-1',
        shopId: 'OUT-A',
        userId: 'usr-a',
        customerName: 'Karim',
        amount: 500,
        originalAmount: 500,
        paidAmount: 0,
        isPaid: 0,
        syncStatus: 'SYNCED',
        updatedAt: '2026-12-20T00:00:00Z',
        deleted: 0,
      },
      {
        id: 'loc-crd-2',
        shopId: 'OUT-A',
        userId: 'usr-a',
        customerName: 'Rahim',
        amount: 250,
        originalAmount: 250,
        paidAmount: 0,
        isPaid: 0,
        syncStatus: 'PENDING',
        updatedAt: '2026-12-21T00:00:00Z',
        deleted: 0,
      },
    ]
    const outbox: OutboxEntry[] = [
      {
        id: 'ob-1',
        userId: 'usr-a',
        shopId: 'OUT-A',
        table: 'credits',
        recordId: 'loc-crd-2',
        operation: 'create',
        status: 'PENDING',
        payload: { amount_bdt: 250 },
        createdAt: '2026-12-21T00:00:00Z',
        attempts: 0,
      },
      {
        id: 'ob-2',
        userId: 'usr-a',
        shopId: 'OUT-A',
        table: 'credits',
        recordId: 'CRD-1',
        operation: 'pay',
        status: 'PENDING',
        payload: { amount_bdt: 100 },
        createdAt: '2026-12-21T00:01:00Z',
        attempts: 0,
      },
    ]

    const result = computeHybridCreditBreakdown(credits, outbox)
    expect(result.verifiedBdt).toBe(500)
    expect(result.pendingDeltaBdt).toBe(150) // +250 create - 100 pay
    expect(result.estimatedTotalBdt).toBe(650)
    expect(result.pendingCount).toBe(2)
    expect(result.conflictCount).toBe(0)
    expect(result.failedCount).toBe(0)
  })

  it('computes verified, pending delta, and conflict counts for supplier dues and expenses', () => {
    const dues: SupplierDue[] = [
      {
        id: 'DUE-1',
        shopId: 'OUT-A',
        userId: 'usr-a',
        supplierName: 'Jamal',
        companyName: 'City Mill',
        amount: 1000,
        paidAmount: 200,
        remainingAmount: 800,
        status: 'partial',
        syncStatus: 'SYNCED',
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
        deleted: 0,
      },
      {
        id: 'loc-due-2',
        shopId: 'OUT-A',
        userId: 'usr-a',
        supplierName: 'Kamal',
        companyName: 'Pran',
        amount: 300,
        paidAmount: 0,
        remainingAmount: 300,
        status: 'unpaid',
        syncStatus: 'PENDING',
        createdAt: '2026-12-21T00:00:00Z',
        updatedAt: '2026-12-21T00:00:00Z',
        deleted: 0,
      },
    ]
    const expenses: Expense[] = [
      {
        id: 'EXP-1',
        shopId: 'OUT-A',
        userId: 'usr-a',
        category: 'rent',
        title: 'Rent',
        amount: 4000,
        date: '2026-12-20',
        syncStatus: 'SYNCED',
      },
      {
        id: 'loc-exp-2',
        shopId: 'OUT-A',
        userId: 'usr-a',
        category: 'utility',
        title: 'Electricity',
        amount: 500,
        date: '2026-12-21',
        syncStatus: 'PENDING',
      },
    ]
    const outbox: OutboxEntry[] = [
      {
        id: 'ob-d1',
        userId: 'usr-a',
        shopId: 'OUT-A',
        table: 'supplierDues',
        recordId: 'loc-due-2',
        operation: 'create',
        status: 'CONFLICT',
        payload: {},
        createdAt: '2026-12-21T00:00:00Z',
        attempts: 1,
      },
      {
        id: 'ob-e1',
        userId: 'usr-a',
        shopId: 'OUT-A',
        table: 'expenses',
        recordId: 'loc-exp-2',
        operation: 'create',
        status: 'PENDING',
        payload: {},
        createdAt: '2026-12-21T00:00:00Z',
        attempts: 0,
      },
    ]

    const dueRes = computeHybridSupplierDueBreakdown(dues, outbox)
    expect(dueRes.verifiedBdt).toBe(800)
    expect(dueRes.pendingDeltaBdt).toBe(300)
    expect(dueRes.estimatedTotalBdt).toBe(1100)
    expect(dueRes.conflictCount).toBe(1)

    const expRes = computeHybridExpenseBreakdown(expenses, outbox)
    expect(expRes.verifiedBdt).toBe(4000)
    expect(expRes.pendingDeltaBdt).toBe(500)
    expect(expRes.estimatedTotalBdt).toBe(4500)
    expect(expRes.pendingCount).toBe(1)
  })
})

describe('Logout Cache Cleanup, Hydration & Sync Outbox Isolation', () => {
  let memStorage: Record<string, string> = {}

  beforeEach(() => {
    memStorage = {}
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k in memStorage ? memStorage[k] : null),
      setItem: (k: string, v: string) => {
        memStorage[k] = String(v)
      },
      removeItem: (k: string) => {
        delete memStorage[k]
      },
    })
    vi.restoreAllMocks()
    api.clearAuthToken()
  })

  it('clears SYNCED caches on logout while preserving PENDING/CONFLICT/FAILED records', async () => {
    localStorage.setItem('haalkhata_expenses', '[{"id":"old"}]')

    const mockShops = makeMockTable([{ id: 'OUT-A', name: 'Shop A' }])
    const mockProducts = makeMockTable([
      { id: 'P-SYNC', syncStatus: 'SYNCED' },
      { id: 'P-PEND', syncStatus: 'PENDING' },
    ])
    const mockBatches = makeMockTable([{ id: 'B-SYNC', syncStatus: 'SYNCED' }])
    const mockSales = makeMockTable([{ id: 'S-SYNC', syncStatus: 'SYNCED' }])
    const mockCredits = makeMockTable([
      { id: 'C-SYNC', userId: 'usr-a', syncStatus: 'SYNCED' },
      { id: 'C-PEND', userId: 'usr-a', syncStatus: 'PENDING' },
    ])
    const mockDues = makeMockTable([{ id: 'D-CONF', userId: 'usr-b', syncStatus: 'CONFLICT' }])
    const mockExpenses = makeMockTable([
      { id: 'E-SYNC', userId: 'usr-a', syncStatus: 'SYNCED' },
      { id: 'E-FAIL', userId: 'usr-a', syncStatus: 'FAILED' },
    ])

    vi.spyOn(db, 'transaction').mockImplementation(async (...args: any[]) => {
      const fn = args[args.length - 1]
      return fn()
    })
    Object.assign(db, {
      shops: mockShops,
      products: mockProducts,
      batches: mockBatches,
      sales: mockSales,
      credits: mockCredits,
      supplierDues: mockDues,
      expenses: mockExpenses,
    })

    await clearSyncedLocalCachesForLogout()

    expect(localStorage.getItem('haalkhata_expenses')).toBeNull()
    expect(mockShops._store.size).toBe(0)
    expect(mockProducts._store.has('P-SYNC')).toBe(false)
    expect(mockProducts._store.has('P-PEND')).toBe(true)
    expect(mockCredits._store.has('C-SYNC')).toBe(false)
    expect(mockCredits._store.has('C-PEND')).toBe(true)
    expect(mockDues._store.has('D-CONF')).toBe(true)
    expect(mockExpenses._store.has('E-SYNC')).toBe(false)
    expect(mockExpenses._store.has('E-FAIL')).toBe(true)
  })

  it('hydrates only authenticated user + outlet SYNCED rows without overwriting PENDING records', async () => {
    api.setAuthToken('jwt-test-token')
    setLastSyncAtForUser('usr-a', new Date('2026-12-20T00:00:00Z'))
    expect(getLastSyncAtForUser('usr-a')?.toISOString()).toBe('2026-12-20T00:00:00.000Z')
    expect(getLastSyncAtForUser('usr-b')).toBeNull()

    const mockCredits = makeMockTable([
      { id: 'CRD-OLD', shopId: 'OUT-A', userId: 'usr-a', syncStatus: 'SYNCED' } as any,
      { id: 'CRD-LOCAL', shopId: 'OUT-A', userId: 'usr-a', syncStatus: 'PENDING' } as any,
      { id: 'CRD-OTHER', shopId: 'OUT-B', userId: 'usr-b', syncStatus: 'SYNCED' } as any,
    ])
    const mockDues = makeMockTable([])
    const mockExpenses = makeMockTable([])

    vi.spyOn(db, 'transaction').mockImplementation(async (...args: any[]) => args[args.length - 1]())
    Object.assign(db, { credits: mockCredits, supplierDues: mockDues, expenses: mockExpenses })

    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/credits')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            outlet_id: 'OUT-A',
            outlet_name: 'Shop A',
            total_outstanding_bdt: 200,
            opening_outstanding_bdt: 0,
            subsequent_outstanding_bdt: 200,
            unpaid_count: 1,
            total_count: 1,
            items: [
              {
                credit_id: 'CRD-SRV-1',
                outlet_id: 'OUT-A',
                customer_name: 'Sajib',
                original_amount_bdt: 200,
                paid_amount_bdt: 0,
                remaining_amount_bdt: 200,
                is_paid: false,
                version: 1,
                created_at: '2026-12-26T00:00:00Z',
                updated_at: '2026-12-26T00:00:00Z',
              },
            ],
          }),
        } as any
      }
      return { ok: true, json: async () => ({ success: true, items: [] }) } as any
    })

    const res = await hydrateOutletLedgerFromServer('usr-a', 'OUT-A')
    expect(res.credits).toHaveLength(1)
    expect(mockCredits._store.has('CRD-OLD')).toBe(false)
    expect(mockCredits._store.has('CRD-SRV-1')).toBe(true)
    expect(mockCredits._store.has('CRD-LOCAL')).toBe(true)
    expect(mockCredits._store.has('CRD-OTHER')).toBe(true)
  })

  it('handles mixed SYNCED / CONFLICT / FAILED outcomes in syncPendingOutbox', async () => {
    api.setAuthToken('jwt-test-token')
    const mockCredits = makeMockTable([
      { id: 'loc-c1', shopId: 'OUT-A', userId: 'usr-a', syncStatus: 'PENDING' } as any,
      { id: 'CRD-2', shopId: 'OUT-A', userId: 'usr-a', syncStatus: 'PENDING' } as any,
    ])
    const mockDues = makeMockTable([])
    const mockExpenses = makeMockTable([
      { id: 'loc-e1', shopId: 'OUT-A', userId: 'usr-a', syncStatus: 'PENDING' } as any,
    ])
    const mockOutbox = makeMockTable<OutboxEntry>([
      {
        id: 'ob-1',
        userId: 'usr-a',
        shopId: 'OUT-A',
        table: 'credits',
        recordId: 'loc-c1',
        operation: 'create',
        idempotencyKey: 'k1',
        status: 'PENDING',
        payload: { customer_name: 'A', amount_bdt: 100 },
        createdAt: '2026-12-26T00:00:00Z',
        attempts: 0,
      },
      {
        id: 'ob-2',
        userId: 'usr-a',
        shopId: 'OUT-A',
        table: 'credits',
        recordId: 'CRD-2',
        operation: 'pay',
        idempotencyKey: 'k2',
        expectedVersion: 1,
        status: 'PENDING',
        payload: { amount_bdt: 50 },
        createdAt: '2026-12-26T00:01:00Z',
        attempts: 0,
      },
      {
        id: 'ob-3',
        userId: 'usr-a',
        shopId: 'OUT-A',
        table: 'expenses',
        recordId: 'loc-e1',
        operation: 'create',
        idempotencyKey: 'k3',
        status: 'PENDING',
        payload: { category: 'other', title: 'X', amount_bdt: -5 },
        createdAt: '2026-12-26T00:02:00Z',
        attempts: 0,
      },
    ])

    vi.spyOn(db, 'transaction').mockImplementation(async (...args: any[]) => args[args.length - 1]())
    Object.assign(db, {
      credits: mockCredits,
      supplierDues: mockDues,
      expenses: mockExpenses,
      outbox: mockOutbox,
    })

    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/ledger/sync')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            outlet_id: 'OUT-A',
            synced_count: 1,
            conflict_count: 1,
            failed_count: 1,
            results: [
              { operation_id: 'ob-1', status: 'SYNCED', entity_id: 'CRD-NEW' },
              {
                operation_id: 'ob-2',
                status: 'CONFLICT',
                error: 'Version mismatch',
                server_record: { version: 2, remaining_amount_bdt: 80 },
              },
              { operation_id: 'ob-3', status: 'FAILED', error: 'Amount must be positive' },
            ],
            summary: {},
          }),
        } as any
      }
      return { ok: true, json: async () => ({ success: true, items: [] }) } as any
    })

    const out = await syncPendingOutbox('usr-a', 'OUT-A')
    expect(out.syncedCount).toBe(1)
    expect(out.conflictCount).toBe(1)
    expect(out.failedCount).toBe(1)
    expect(mockOutbox._store.has('ob-1')).toBe(false)
    expect(mockOutbox._store.get('ob-2')?.status).toBe('CONFLICT')
    expect(mockOutbox._store.get('ob-3')?.status).toBe('FAILED')
    expect(mockCredits._store.get('CRD-2')?.syncStatus).toBe('CONFLICT')
    expect(mockExpenses._store.get('loc-e1')?.syncStatus).toBe('FAILED')
  })
})

describe('Auth Fail-Closed & New Endpoint API Contracts', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    api.clearAuthToken()
  })

  it('throws ApiError 401 when session is unauthorized on protected calls', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ detail: 'Token expired' }),
    } as any)

    await expect(api.aiChat('কোন কাস্টমারের কাছে সবচেয়ে বেশি টাকা বাকি?', 'OUT-1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    })
  })

  it('honestly parses /api/ai/health degraded state and never fakes Gemini connectivity', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'degraded',
        backend_available: true,
        ai_service_initialized: true,
        gemini_configured: false,
        gemini_reachable: false,
        gemini_status: 'not_configured',
        deterministic_fallback_ready: true,
        service: 'ai_copilot',
        chat_endpoint: '/api/ai/chat',
      }),
    } as any)

    const h = await api.aiHealth(true)
    expect(h.status).toBe('degraded')
    expect(h.gemini_configured).toBe(false)
    expect(h.deterministic_fallback_ready).toBe(true)
    expect(ApiError).toBeDefined()
  })
})

describe('No Mock / No Demo Fallback Guards Across Core Pages', () => {
  const srcRoot = path.resolve(__dirname, '../..')

  it('verifies main.tsx, Credit, Expiry, Dashboard, Assistant, and ShopNetwork do not reintroduce global demo leakage', () => {
    const mainSrc = fs.readFileSync(path.join(srcRoot, 'main.tsx'), 'utf-8')
    const creditSrc = fs.readFileSync(path.join(srcRoot, 'pages/Credit.tsx'), 'utf-8')
    const expirySrc = fs.readFileSync(path.join(srcRoot, 'pages/Expiry.tsx'), 'utf-8')
    const dashSrc = fs.readFileSync(path.join(srcRoot, 'pages/Dashboard.tsx'), 'utf-8')
    const asstSrc = fs.readFileSync(path.join(srcRoot, 'pages/Assistant.tsx'), 'utf-8')
    const netSrc = fs.readFileSync(path.join(srcRoot, 'pages/ShopNetwork.tsx'), 'utf-8')
    const authCtxSrc = fs.readFileSync(path.join(srcRoot, 'context/AuthContext.tsx'), 'utf-8')

    expect(mainSrc).not.toContain('seedIfEmpty')
    expect(creditSrc).not.toContain('INITIAL_SUPPLIER_DUES')
    expect(creditSrc).not.toContain('INITIAL_EXPENSES')
    expect(creditSrc).not.toContain('shop-student-01')
    expect(expirySrc).not.toContain('INITIAL_DEMO_BATCHES')
    expect(expirySrc).not.toContain('shop-student-01')
    expect(dashSrc).not.toContain('INITIAL_EXPENSES')
    expect(dashSrc).not.toContain('shop-student-01')
    expect(dashSrc).not.toContain('salesTotal * 0.85')
    expect(dashSrc).not.toContain('salesTotal * 0.22')
    expect(asstSrc).not.toContain('shop-student-01')
    expect(asstSrc).not.toContain('15000')
    expect(netSrc).not.toContain('INITIAL_PEER_EXCHANGES')
    expect(netSrc).not.toContain('shop-student-01')
    expect(authCtxSrc).not.toContain('INITIAL_DEFAULT_USERS')
    expect(authCtxSrc).not.toContain('password123')
  })
})
