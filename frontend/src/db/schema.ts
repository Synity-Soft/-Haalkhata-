// Dexie IndexedDB schema for offline-first hybrid Haalkhata
import Dexie, { type Table } from 'dexie'
import type {
  Batch,
  Credit,
  Expense,
  OutboxEntry,
  Product,
  Sale,
  Shop,
  SupplierDue,
} from '@/types'

export class HaatBazaarDB extends Dexie {
  shops!: Table<Shop>
  products!: Table<Product>
  batches!: Table<Batch>
  sales!: Table<Sale>
  credits!: Table<Credit>
  supplierDues!: Table<SupplierDue>
  expenses!: Table<Expense>
  outbox!: Table<OutboxEntry>

  constructor() {
    super('HaatBazaarDB')
    this.version(1).stores({
      // & = primary key (unique), remaining = secondary indexes
      shops:    '&id, updatedAt, deleted',
      products: '&id, shopId, category, updatedAt, deleted',
      batches:  '&id, productId, shopId, expiryDate, updatedAt, deleted',
      sales:    '&id, batchId, productId, shopId, soldAt, updatedAt, deleted',
      credits:  '&id, shopId, isPaid, updatedAt, deleted',
      outbox:   '&id, table, recordId, createdAt',
    })

    this.version(2).stores({
      shops:        '&id, updatedAt, deleted',
      products:     '&id, shopId, userId, category, syncStatus, updatedAt, deleted',
      batches:      '&id, productId, shopId, userId, expiryDate, syncStatus, updatedAt, deleted',
      sales:        '&id, batchId, productId, shopId, userId, soldAt, syncStatus, updatedAt, deleted',
      credits:      '&id, shopId, userId, isPaid, syncStatus, updatedAt, deleted',
      supplierDues: '&id, shopId, userId, status, syncStatus, updatedAt, deleted',
      expenses:     '&id, shopId, userId, date, syncStatus, createdAt, deleted',
      outbox:       '&id, userId, shopId, table, recordId, status, createdAt',
    })
  }
}

export const db = new HaatBazaarDB()
