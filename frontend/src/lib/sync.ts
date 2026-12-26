// Hybrid offline-first ledger synchronization & provenance helpers
import { db } from '@/db/schema'
import {
  api,
  type CustomerCreditApiItem,
  type ExpenseApiItem,
  type LedgerSyncOperationApi,
  type SupplierDueApiItem,
} from '@/lib/api'
import type { Credit, Expense, OutboxEntry, SupplierDue } from '@/types'

export function lastSyncStorageKey(userId: string): string {
  return `hb-last-sync-${userId}`
}

export function getLastSyncAtForUser(userId?: string | null): Date | null {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(lastSyncStorageKey(userId))
    return raw ? new Date(raw) : null
  } catch {
    return null
  }
}

export function setLastSyncAtForUser(userId: string, date: Date = new Date()): void {
  try {
    localStorage.setItem(lastSyncStorageKey(userId), date.toISOString())
    localStorage.setItem('hb-last-sync', date.toISOString())
  } catch {
    // ignore storage errors
  }
}

function mapCreditFromApi(c: CustomerCreditApiItem, userId: string): Credit {
  return {
    id: c.credit_id,
    shopId: c.outlet_id,
    userId,
    customerName: c.customer_name,
    customerPhone: c.customer_phone || undefined,
    amount: c.remaining_amount_bdt,
    originalAmount: c.original_amount_bdt,
    paidAmount: c.paid_amount_bdt,
    description: c.description || undefined,
    dueDate: c.due_date || undefined,
    isPaid: c.is_paid ? 1 : 0,
    paidAt: c.paid_at || undefined,
    isOpeningBalance: Boolean(c.is_opening_balance),
    openingBalanceDate: c.opening_balance_date || undefined,
    lastSmsSentAt: c.last_sms_sent_at || undefined,
    smsCount: c.sms_count || 0,
    version: c.version || 1,
    syncStatus: 'SYNCED',
    createdAt: c.created_at,
    updatedAt: c.updated_at,
    deleted: 0,
  }
}

function mapSupplierDueFromApi(d: SupplierDueApiItem, userId: string): SupplierDue {
  return {
    id: d.due_id,
    shopId: d.outlet_id,
    userId,
    supplierName: d.supplier_name,
    companyName: d.company_name,
    supplierPhone: d.supplier_phone || undefined,
    amount: d.amount_bdt,
    paidAmount: d.paid_amount_bdt,
    remainingAmount: d.remaining_amount_bdt,
    dueDate: d.due_date || undefined,
    status: (d.status as SupplierDue['status']) || 'unpaid',
    isOpeningBalance: Boolean(d.is_opening_balance),
    openingBalanceDate: d.opening_balance_date || undefined,
    note: d.note || undefined,
    version: d.version || 1,
    syncStatus: 'SYNCED',
    createdAt: d.created_at,
    updatedAt: d.updated_at,
    deleted: 0,
  }
}

function mapExpenseFromApi(e: ExpenseApiItem, userId: string): Expense {
  return {
    id: e.expense_id,
    shopId: e.outlet_id,
    userId,
    category: (e.category as Expense['category']) || 'other',
    title: e.title,
    amount: e.amount_bdt,
    date: e.expense_date,
    isOpeningBalance: Boolean(e.is_opening_balance),
    note: e.note || undefined,
    version: e.version || 1,
    syncStatus: 'SYNCED',
    createdAt: e.created_at,
    updatedAt: e.updated_at,
    deleted: 0,
  }
}

/**
 * Pulls authoritative ledger tables for (userId, outletId) into Dexie as SYNCED records,
 * strictly preserving any local PENDING, FAILED, or CONFLICT records not yet acknowledged by server.
 */
export async function hydrateOutletLedgerFromServer(
  userId: string,
  outletId: string
): Promise<{
  credits: Credit[]
  supplierDues: SupplierDue[]
  expenses: Expense[]
}> {
  if (!userId || !outletId || !api.getAuthToken()) {
    throw new Error('Authentication and outlet ID are required to hydrate ledger.')
  }

  const [creditsRes, duesRes, expRes] = await Promise.all([
    api.outletCredits(outletId),
    api.outletSupplierDues(outletId),
    api.outletExpenses(outletId),
  ])

  const syncedCredits = (creditsRes.items || []).map((c) => mapCreditFromApi(c, userId))
  const syncedDues = (duesRes.items || []).map((d) => mapSupplierDueFromApi(d, userId))
  const syncedExpenses = (expRes.items || []).map((e) => mapExpenseFromApi(e, userId))

  await db.transaction('rw', [db.credits, db.supplierDues, db.expenses], async () => {
    // Only delete previously SYNCED rows for this (userId, outletId) so PENDING/CONFLICT/FAILED are preserved
    const pendingCreditIds = new Set(
      (
        await db.credits
          .where('shopId')
          .equals(outletId)
          .filter((c) => c.userId === userId && c.syncStatus !== 'SYNCED')
          .toArray()
      ).map((c) => c.id)
    )
    const oldSyncedCreditIds = (
      await db.credits
        .where('shopId')
        .equals(outletId)
        .filter((c) => c.userId === userId && c.syncStatus === 'SYNCED')
        .toArray()
    ).map((c) => c.id)
    if (oldSyncedCreditIds.length) await db.credits.bulkDelete(oldSyncedCreditIds)
    for (const c of syncedCredits) {
      if (!pendingCreditIds.has(c.id)) {
        await db.credits.put(c)
      }
    }

    const pendingDueIds = new Set(
      (
        await db.supplierDues
          .where('shopId')
          .equals(outletId)
          .filter((d) => d.userId === userId && d.syncStatus !== 'SYNCED')
          .toArray()
      ).map((d) => d.id)
    )
    const oldSyncedDueIds = (
      await db.supplierDues
        .where('shopId')
        .equals(outletId)
        .filter((d) => d.userId === userId && d.syncStatus === 'SYNCED')
        .toArray()
    ).map((d) => d.id)
    if (oldSyncedDueIds.length) await db.supplierDues.bulkDelete(oldSyncedDueIds)
    for (const d of syncedDues) {
      if (!pendingDueIds.has(d.id)) {
        await db.supplierDues.put(d)
      }
    }

    const oldSyncedExpIds = (
      await db.expenses
        .where('shopId')
        .equals(outletId)
        .filter((e) => e.userId === userId && e.syncStatus === 'SYNCED')
        .toArray()
    ).map((e) => e.id)
    if (oldSyncedExpIds.length) await db.expenses.bulkDelete(oldSyncedExpIds)
    if (syncedExpenses.length) await db.expenses.bulkPut(syncedExpenses)
  })

  setLastSyncAtForUser(userId, new Date())
  return { credits: syncedCredits, supplierDues: syncedDues, expenses: syncedExpenses }
}

/**
 * Flushes pending/failed ledger operations for (userId, outletId) to backend idempotently,
 * transitioning records to SYNCED, CONFLICT, or FAILED and refreshing server-verified totals.
 */
export async function syncPendingOutbox(
  userId: string,
  outletId: string
): Promise<{
  syncedCount: number
  conflictCount: number
  failedCount: number
}> {
  if (!userId || !outletId || !api.getAuthToken()) {
    return { syncedCount: 0, conflictCount: 0, failedCount: 0 }
  }

  const pendingEntries = await db.outbox
    .orderBy('createdAt')
    .filter(
      (e) =>
        e.userId === userId &&
        e.shopId === outletId &&
        (e.status === 'PENDING' || e.status === 'FAILED' || !e.status)
    )
    .toArray()

  if (pendingEntries.length === 0) {
    await hydrateOutletLedgerFromServer(userId, outletId)
    return { syncedCount: 0, conflictCount: 0, failedCount: 0 }
  }

  const ledgerEntries = pendingEntries.filter(
    (e) => e.table === 'credits' || e.table === 'supplierDues' || e.table === 'expenses'
  )

  let syncedCount = 0
  let conflictCount = 0
  let failedCount = 0

  if (ledgerEntries.length > 0) {
    const ops: LedgerSyncOperationApi[] = ledgerEntries.map((entry) => {
      const entityType: LedgerSyncOperationApi['entity_type'] =
        entry.table === 'credits'
          ? 'customer_credit'
          : entry.table === 'supplierDues'
          ? 'supplier_due'
          : 'expense'
      return {
        operation_id: entry.id,
        entity_type: entityType,
        action: entry.operation === 'pay' ? 'pay' : 'create',
        idempotency_key: entry.idempotencyKey || entry.id,
        target_id: entry.operation === 'pay' ? entry.recordId : undefined,
        expected_version: entry.expectedVersion,
        payload: (entry.payload as Record<string, unknown>) || {},
      }
    })

    const res = await api.syncLedger(outletId, ops)
    const entryById = new Map(ledgerEntries.map((e) => [e.id, e]))

    for (const r of res.results) {
      const entry = entryById.get(r.operation_id)
      if (!entry) continue

      if (r.status === 'SYNCED') {
        syncedCount += 1
        // Remove the local placeholder row if a new server ID was assigned, then delete outbox item
        if (entry.operation === 'create' && entry.recordId.startsWith('loc-')) {
          if (entry.table === 'credits') await db.credits.delete(entry.recordId)
          if (entry.table === 'supplierDues') await db.supplierDues.delete(entry.recordId)
          if (entry.table === 'expenses') await db.expenses.delete(entry.recordId)
        } else if (entry.operation === 'pay') {
          if (entry.table === 'credits') {
            await db.credits.update(entry.recordId, { syncStatus: 'SYNCED', lastError: undefined })
          }
          if (entry.table === 'supplierDues') {
            await db.supplierDues.update(entry.recordId, { syncStatus: 'SYNCED', lastError: undefined })
          }
        }
        await db.outbox.delete(entry.id)
      } else if (r.status === 'CONFLICT') {
        conflictCount += 1
        await db.outbox.update(entry.id, {
          status: 'CONFLICT',
          error: r.error || 'Version conflict with server record.',
          conflictServerRecord: r.server_record || null,
          attempts: (entry.attempts ?? 0) + 1,
          lastAttemptAt: new Date().toISOString(),
        })
        if (entry.table === 'credits') {
          await db.credits.update(entry.recordId, {
            syncStatus: 'CONFLICT',
            lastError: r.error || 'Conflict',
            conflictServerRecord: r.server_record || null,
          })
        } else if (entry.table === 'supplierDues') {
          await db.supplierDues.update(entry.recordId, {
            syncStatus: 'CONFLICT',
            lastError: r.error || 'Conflict',
            conflictServerRecord: r.server_record || null,
          })
        }
      } else {
        failedCount += 1
        await db.outbox.update(entry.id, {
          status: 'FAILED',
          error: r.error || 'Sync failed',
          attempts: (entry.attempts ?? 0) + 1,
          lastAttemptAt: new Date().toISOString(),
        })
        if (entry.table === 'credits') {
          await db.credits.update(entry.recordId, { syncStatus: 'FAILED', lastError: r.error || 'Failed' })
        } else if (entry.table === 'supplierDues') {
          await db.supplierDues.update(entry.recordId, { syncStatus: 'FAILED', lastError: r.error || 'Failed' })
        } else if (entry.table === 'expenses') {
          await db.expenses.update(entry.recordId, { syncStatus: 'FAILED', lastError: r.error || 'Failed' })
        }
      }
    }
  }

  // Also sync any pending offline sales if queued
  const saleEntries = pendingEntries.filter((e) => e.table === 'sales')
  for (const sEntry of saleEntries) {
    try {
      const payload = sEntry.payload as any
      if (payload?.productId && payload?.quantity > 0) {
        await api.createSale(outletId, {
          items: [
            {
              product_id: payload.productId,
              quantity: payload.quantity,
              unit_selling_price_bdt: payload.pricePerUnit,
            },
          ],
          payment_method: payload.paymentMethod || 'Cash',
          client_transaction_id: sEntry.idempotencyKey || sEntry.id.slice(0, 32),
        })
        await db.sales.update(sEntry.recordId, { syncStatus: 'SYNCED' })
        await db.outbox.delete(sEntry.id)
        syncedCount += 1
      } else {
        await db.outbox.update(sEntry.id, {
          status: 'FAILED',
          error: 'Missing product_id for backend sale sync.',
          attempts: (sEntry.attempts ?? 0) + 1,
          lastAttemptAt: new Date().toISOString(),
        })
        failedCount += 1
      }
    } catch (err: any) {
      failedCount += 1
      await db.outbox.update(sEntry.id, {
        status: 'FAILED',
        error: err?.detail || err?.message || 'Sale sync failed',
        attempts: (sEntry.attempts ?? 0) + 1,
        lastAttemptAt: new Date().toISOString(),
      })
    }
  }

  await hydrateOutletLedgerFromServer(userId, outletId)
  return { syncedCount, conflictCount, failedCount }
}

export async function resolveConflictAcceptServer(
  outboxEntry: OutboxEntry,
  userId: string,
  outletId: string
): Promise<void> {
  if (outboxEntry.table === 'credits') {
    await db.credits.update(outboxEntry.recordId, {
      syncStatus: 'SYNCED',
      lastError: undefined,
      conflictServerRecord: undefined,
    })
  } else if (outboxEntry.table === 'supplierDues') {
    await db.supplierDues.update(outboxEntry.recordId, {
      syncStatus: 'SYNCED',
      lastError: undefined,
      conflictServerRecord: undefined,
    })
  }
  await db.outbox.delete(outboxEntry.id)
  await hydrateOutletLedgerFromServer(userId, outletId)
}

export interface HybridMetricBreakdown {
  verifiedBdt: number
  pendingDeltaBdt: number
  estimatedTotalBdt: number
  pendingCount: number
  conflictCount: number
  failedCount: number
}

export function computeHybridCreditBreakdown(
  credits: Credit[],
  outboxEntries: OutboxEntry[]
): HybridMetricBreakdown {
  const active = credits.filter((c) => !c.deleted)
  const verifiedBdt = active
    .filter((c) => c.syncStatus === 'SYNCED' && !c.isPaid)
    .reduce((sum, c) => sum + Number(c.amount || 0), 0)

  const creditOutbox = outboxEntries.filter((e) => e.table === 'credits')
  const pendingCount = creditOutbox.filter((e) => e.status === 'PENDING' || !e.status).length
  const conflictCount = creditOutbox.filter((e) => e.status === 'CONFLICT').length
  const failedCount = creditOutbox.filter((e) => e.status === 'FAILED').length

  const pendingCreateDelta = active
    .filter((c) => c.syncStatus === 'PENDING' && c.id.startsWith('loc-') && !c.isPaid)
    .reduce((sum, c) => sum + Number(c.amount || 0), 0)

  const pendingPayDelta = creditOutbox
    .filter((e) => e.operation === 'pay' && (e.status === 'PENDING' || !e.status))
    .reduce((sum, e) => sum + Number((e.payload as any)?.amount_bdt || 0), 0)

  const pendingDeltaBdt = Number((pendingCreateDelta - pendingPayDelta).toFixed(2))
  const estimatedTotalBdt = Math.max(0, Number((verifiedBdt + pendingDeltaBdt).toFixed(2)))

  return {
    verifiedBdt: Number(verifiedBdt.toFixed(2)),
    pendingDeltaBdt,
    estimatedTotalBdt,
    pendingCount,
    conflictCount,
    failedCount,
  }
}

export function computeHybridSupplierDueBreakdown(
  dues: SupplierDue[],
  outboxEntries: OutboxEntry[]
): HybridMetricBreakdown {
  const active = dues.filter((d) => !d.deleted)
  const verifiedBdt = active
    .filter((d) => d.syncStatus === 'SYNCED' && d.status !== 'paid')
    .reduce((sum, d) => sum + Number(d.remainingAmount ?? Math.max(0, d.amount - d.paidAmount)), 0)

  const dueOutbox = outboxEntries.filter((e) => e.table === 'supplierDues')
  const pendingCount = dueOutbox.filter((e) => e.status === 'PENDING' || !e.status).length
  const conflictCount = dueOutbox.filter((e) => e.status === 'CONFLICT').length
  const failedCount = dueOutbox.filter((e) => e.status === 'FAILED').length

  const pendingCreateDelta = active
    .filter((d) => d.syncStatus === 'PENDING' && d.id.startsWith('loc-') && d.status !== 'paid')
    .reduce((sum, d) => sum + Number(d.remainingAmount ?? Math.max(0, d.amount - d.paidAmount)), 0)

  const pendingPayDelta = dueOutbox
    .filter((e) => e.operation === 'pay' && (e.status === 'PENDING' || !e.status))
    .reduce((sum, e) => sum + Number((e.payload as any)?.amount_bdt || 0), 0)

  const pendingDeltaBdt = Number((pendingCreateDelta - pendingPayDelta).toFixed(2))
  const estimatedTotalBdt = Math.max(0, Number((verifiedBdt + pendingDeltaBdt).toFixed(2)))

  return {
    verifiedBdt: Number(verifiedBdt.toFixed(2)),
    pendingDeltaBdt,
    estimatedTotalBdt,
    pendingCount,
    conflictCount,
    failedCount,
  }
}

export function computeHybridExpenseBreakdown(
  expenses: Expense[],
  outboxEntries: OutboxEntry[]
): HybridMetricBreakdown {
  const active = expenses.filter((e) => !e.deleted)
  const verifiedBdt = active
    .filter((e) => e.syncStatus === 'SYNCED')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0)

  const pendingDeltaBdt = active
    .filter((e) => e.syncStatus !== 'SYNCED')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0)

  const expOutbox = outboxEntries.filter((e) => e.table === 'expenses')
  return {
    verifiedBdt: Number(verifiedBdt.toFixed(2)),
    pendingDeltaBdt: Number(pendingDeltaBdt.toFixed(2)),
    estimatedTotalBdt: Number((verifiedBdt + pendingDeltaBdt).toFixed(2)),
    pendingCount: expOutbox.filter((e) => e.status === 'PENDING' || !e.status).length,
    conflictCount: expOutbox.filter((e) => e.status === 'CONFLICT').length,
    failedCount: expOutbox.filter((e) => e.status === 'FAILED').length,
  }
}

export async function clearSyncedLocalCachesForLogout(): Promise<void> {
  try {
    localStorage.removeItem('haalkhata_expenses')
    await db.transaction(
      'rw',
      [db.shops, db.products, db.batches, db.sales, db.credits, db.supplierDues, db.expenses],
      async () => {
        await db.shops.clear()
        const syncedProd = (await db.products.filter((r) => r.syncStatus !== 'PENDING' && r.syncStatus !== 'CONFLICT' && r.syncStatus !== 'FAILED').toArray()).map((r) => r.id)
        if (syncedProd.length) await db.products.bulkDelete(syncedProd)

        const syncedBatch = (await db.batches.filter((r) => r.syncStatus !== 'PENDING' && r.syncStatus !== 'CONFLICT' && r.syncStatus !== 'FAILED').toArray()).map((r) => r.id)
        if (syncedBatch.length) await db.batches.bulkDelete(syncedBatch)

        const syncedSale = (await db.sales.filter((r) => r.syncStatus !== 'PENDING' && r.syncStatus !== 'CONFLICT' && r.syncStatus !== 'FAILED').toArray()).map((r) => r.id)
        if (syncedSale.length) await db.sales.bulkDelete(syncedSale)

        const syncedCred = (await db.credits.filter((r) => r.syncStatus !== 'PENDING' && r.syncStatus !== 'CONFLICT' && r.syncStatus !== 'FAILED').toArray()).map((r) => r.id)
        if (syncedCred.length) await db.credits.bulkDelete(syncedCred)

        const syncedDue = (await db.supplierDues.filter((r) => r.syncStatus !== 'PENDING' && r.syncStatus !== 'CONFLICT' && r.syncStatus !== 'FAILED').toArray()).map((r) => r.id)
        if (syncedDue.length) await db.supplierDues.bulkDelete(syncedDue)

        const syncedExp = (await db.expenses.filter((r) => r.syncStatus !== 'PENDING' && r.syncStatus !== 'CONFLICT' && r.syncStatus !== 'FAILED').toArray()).map((r) => r.id)
        if (syncedExp.length) await db.expenses.bulkDelete(syncedExp)
      }
    )
  } catch (err) {
    console.warn('Could not clear synced local caches on logout:', err)
  }
}
