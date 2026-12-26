// DB mutation helpers — user- & outlet-scoped offline mutations with idempotent outbox queueing
import { v4 as uuidv4 } from 'uuid'
import { db } from './schema'
import type {
  Product,
  Batch,
  Sale,
  Credit,
  SupplierDue,
  Expense,
  OutboxEntry,
  OutboxTable,
  OutboxOperation,
} from '@/types'

function newIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`.slice(0, 64)
  }
  return `${prefix}-${uuidv4()}`.slice(0, 64)
}

async function pushOutbox(params: {
  userId?: string
  shopId?: string
  table: OutboxTable
  recordId: string
  operation: OutboxOperation
  idempotencyKey?: string
  expectedVersion?: number
  payload: unknown
}) {
  const entry: OutboxEntry = {
    id: uuidv4(),
    userId: params.userId,
    shopId: params.shopId,
    table: params.table,
    recordId: params.recordId,
    operation: params.operation,
    idempotencyKey: params.idempotencyKey,
    expectedVersion: params.expectedVersion,
    status: 'PENDING',
    payload: params.payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
  }
  await db.outbox.add(entry)
  return entry
}

// ─── Products ─────────────────────────────────────────────────────────────────

export async function addProduct(
  product: Omit<Product, 'id' | 'updatedAt' | 'deleted'>
): Promise<string> {
  const now = new Date().toISOString()
  const record: Product = {
    ...product,
    id: uuidv4(),
    syncStatus: product.syncStatus || 'PENDING',
    updatedAt: now,
    deleted: 0,
  }
  await db.products.add(record)
  if (record.syncStatus === 'PENDING') {
    await pushOutbox({
      userId: record.userId,
      shopId: record.shopId,
      table: 'products',
      recordId: record.id,
      operation: 'create',
      payload: record,
    })
  }
  return record.id
}

export async function updateProduct(
  id: string,
  updates: Partial<Omit<Product, 'id'>>
): Promise<void> {
  const now = new Date().toISOString()
  const patch = { ...updates, updatedAt: now }
  await db.products.update(id, patch)
  const updated = await db.products.get(id)
  if (updated) {
    await pushOutbox({
      userId: updated.userId,
      shopId: updated.shopId,
      table: 'products',
      recordId: id,
      operation: 'update',
      payload: updated,
    })
  }
}

export async function deleteProduct(id: string): Promise<void> {
  const now = new Date().toISOString()
  const existing = await db.products.get(id)
  await db.products.update(id, { deleted: 1, updatedAt: now })
  await pushOutbox({
    userId: existing?.userId,
    shopId: existing?.shopId,
    table: 'products',
    recordId: id,
    operation: 'delete',
    payload: { id, deletedAt: now },
  })
}

// ─── Batches ─────────────────────────────────────────────────────────────────

export async function addBatch(
  batch: Omit<Batch, 'id' | 'updatedAt' | 'deleted'>
): Promise<string> {
  const now = new Date().toISOString()
  const record: Batch = {
    ...batch,
    id: uuidv4(),
    syncStatus: batch.syncStatus || 'PENDING',
    updatedAt: now,
    deleted: 0,
  }
  await db.batches.add(record)
  if (record.syncStatus === 'PENDING') {
    await pushOutbox({
      userId: record.userId,
      shopId: record.shopId,
      table: 'batches',
      recordId: record.id,
      operation: 'create',
      payload: record,
    })
  }
  return record.id
}

export async function updateBatch(
  id: string,
  updates: Partial<Omit<Batch, 'id'>>
): Promise<void> {
  const now = new Date().toISOString()
  const patch = { ...updates, updatedAt: now }
  await db.batches.update(id, patch)
  const updated = await db.batches.get(id)
  if (updated) {
    await pushOutbox({
      userId: updated.userId,
      shopId: updated.shopId,
      table: 'batches',
      recordId: id,
      operation: 'update',
      payload: updated,
    })
  }
}

export async function deleteBatch(id: string): Promise<void> {
  const now = new Date().toISOString()
  const existing = await db.batches.get(id)
  await db.batches.update(id, { deleted: 1, updatedAt: now })
  await pushOutbox({
    userId: existing?.userId,
    shopId: existing?.shopId,
    table: 'batches',
    recordId: id,
    operation: 'delete',
    payload: { id, deletedAt: now },
  })
}

// ─── Sales ────────────────────────────────────────────────────────────────────

export async function addSale(
  sale: Omit<Sale, 'id' | 'updatedAt' | 'deleted'>
): Promise<string> {
  const now = new Date().toISOString()
  const idem = sale.idempotencyKey || newIdempotencyKey('TX-LOC')
  const record: Sale = {
    ...sale,
    id: uuidv4(),
    idempotencyKey: idem,
    syncStatus: sale.syncStatus || 'PENDING',
    updatedAt: now,
    deleted: 0,
  }
  await db.sales.add(record)
  if (record.syncStatus === 'PENDING') {
    await pushOutbox({
      userId: record.userId,
      shopId: record.shopId,
      table: 'sales',
      recordId: record.id,
      operation: 'create',
      idempotencyKey: idem,
      payload: record,
    })
  }
  return record.id
}

// ─── Customer Credits (Offline Pending + Sync Queue) ──────────────────────────

export async function addCredit(
  credit: Omit<Credit, 'id' | 'updatedAt' | 'deleted'>
): Promise<string> {
  const now = new Date().toISOString()
  const idem = credit.idempotencyKey || newIdempotencyKey('CRD-LOC')
  const id = `loc-crd-${uuidv4()}`
  const record: Credit = {
    ...credit,
    id,
    originalAmount: credit.originalAmount ?? credit.amount,
    paidAmount: credit.paidAmount ?? 0,
    version: credit.version ?? 1,
    idempotencyKey: idem,
    syncStatus: credit.syncStatus || 'PENDING',
    updatedAt: now,
    deleted: 0,
  }
  await db.credits.add(record)
  if (record.syncStatus === 'PENDING') {
    await pushOutbox({
      userId: record.userId,
      shopId: record.shopId,
      table: 'credits',
      recordId: id,
      operation: 'create',
      idempotencyKey: idem,
      payload: {
        customer_name: record.customerName,
        customer_phone: record.customerPhone,
        amount_bdt: record.amount,
        description: record.description,
        due_date: record.dueDate,
        is_opening_balance: Boolean(record.isOpeningBalance),
        opening_balance_date: record.openingBalanceDate,
      },
    })
  }
  return id
}

export async function queueCreditPaymentOffline(params: {
  credit: Credit
  paymentAmount: number
  note?: string
}): Promise<void> {
  const now = new Date().toISOString()
  const { credit, paymentAmount, note } = params
  const idem = newIdempotencyKey('CRDPAY')
  const nextRemaining = Math.max(0, Number(credit.amount) - Number(paymentAmount))
  const isNowPaid = nextRemaining === 0
  await db.credits.update(credit.id, {
    amount: nextRemaining,
    paidAmount: Number(credit.paidAmount ?? 0) + Number(paymentAmount),
    isPaid: isNowPaid ? 1 : 0,
    paidAt: isNowPaid ? now : credit.paidAt,
    note: note || credit.note,
    syncStatus: 'PENDING',
    updatedAt: now,
  })
  await pushOutbox({
    userId: credit.userId,
    shopId: credit.shopId,
    table: 'credits',
    recordId: credit.id,
    operation: 'pay',
    idempotencyKey: idem,
    expectedVersion: credit.version ?? 1,
    payload: {
      amount_bdt: paymentAmount,
      note,
    },
  })
}

export async function updateCredit(
  id: string,
  updates: Partial<Omit<Credit, 'id'>>
): Promise<void> {
  const now = new Date().toISOString()
  await db.credits.update(id, { ...updates, updatedAt: now })
}

export async function markCreditPaid(id: string): Promise<void> {
  const existing = await db.credits.get(id)
  if (!existing) return
  await queueCreditPaymentOffline({ credit: existing, paymentAmount: existing.amount })
}

// ─── Supplier Dues (Offline Pending + Sync Queue) ─────────────────────────────

export async function addSupplierDueOffline(
  due: Omit<SupplierDue, 'id' | 'updatedAt'>
): Promise<string> {
  const now = new Date().toISOString()
  const idem = due.idempotencyKey || newIdempotencyKey('DUE-LOC')
  const id = `loc-due-${uuidv4()}`
  const record: SupplierDue = {
    ...due,
    id,
    remainingAmount: due.remainingAmount ?? Math.max(0, due.amount - due.paidAmount),
    version: due.version ?? 1,
    idempotencyKey: idem,
    syncStatus: due.syncStatus || 'PENDING',
    updatedAt: now,
    deleted: 0,
  }
  await db.supplierDues.add(record)
  if (record.syncStatus === 'PENDING') {
    await pushOutbox({
      userId: record.userId,
      shopId: record.shopId,
      table: 'supplierDues',
      recordId: id,
      operation: 'create',
      idempotencyKey: idem,
      payload: {
        supplier_name: record.supplierName,
        company_name: record.companyName,
        supplier_phone: record.supplierPhone,
        amount_bdt: record.amount,
        due_date: record.dueDate,
        is_opening_balance: Boolean(record.isOpeningBalance),
        opening_balance_date: record.openingBalanceDate,
        note: record.note,
      },
    })
  }
  return id
}

export async function queueSupplierPaymentOffline(params: {
  due: SupplierDue
  paymentAmount: number
  note?: string
}): Promise<void> {
  const now = new Date().toISOString()
  const { due, paymentAmount, note } = params
  const idem = newIdempotencyKey('DUEPAY')
  const nextPaid = Number(due.paidAmount) + Number(paymentAmount)
  const nextStatus = nextPaid >= due.amount ? 'paid' : 'partial'
  await db.supplierDues.update(due.id, {
    paidAmount: nextPaid,
    remainingAmount: Math.max(0, Number(due.amount) - nextPaid),
    status: nextStatus,
    syncStatus: 'PENDING',
    updatedAt: now,
  })
  await pushOutbox({
    userId: due.userId,
    shopId: due.shopId,
    table: 'supplierDues',
    recordId: due.id,
    operation: 'pay',
    idempotencyKey: idem,
    expectedVersion: due.version ?? 1,
    payload: {
      amount_bdt: paymentAmount,
      note,
    },
  })
}

// ─── Expenses (Offline Pending + Sync Queue) ──────────────────────────────────

export async function addExpenseOffline(
  exp: Omit<Expense, 'id'>
): Promise<string> {
  const now = new Date().toISOString()
  const idem = exp.idempotencyKey || newIdempotencyKey('EXP-LOC')
  const id = `loc-exp-${uuidv4()}`
  const record: Expense = {
    ...exp,
    id,
    version: exp.version ?? 1,
    idempotencyKey: idem,
    syncStatus: exp.syncStatus || 'PENDING',
    updatedAt: now,
    deleted: 0,
  }
  await db.expenses.add(record)
  if (record.syncStatus === 'PENDING') {
    await pushOutbox({
      userId: record.userId,
      shopId: record.shopId,
      table: 'expenses',
      recordId: id,
      operation: 'create',
      idempotencyKey: idem,
      payload: {
        category: record.category,
        title: record.title,
        amount_bdt: record.amount,
        expense_date: record.date,
        is_opening_balance: Boolean(record.isOpeningBalance),
        note: record.note,
      },
    })
  }
  return id
}

// ─── Outbox management ───────────────────────────────────────────────────────

export async function removeOutboxEntry(id: string): Promise<void> {
  await db.outbox.delete(id)
}

export async function incrementOutboxAttempt(id: string, error?: string): Promise<void> {
  const entry = await db.outbox.get(id)
  if (!entry) return
  await db.outbox.update(id, {
    attempts: (entry.attempts ?? 0) + 1,
    lastAttemptAt: new Date().toISOString(),
    error,
  })
}
