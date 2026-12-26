// Dexie React hooks — strictly scoped live-query wrappers for Haalkhata tables
import { useLiveQuery } from 'dexie-react-hooks'
import { subDays, startOfDay } from 'date-fns'
import { db } from './schema'

function matchesOwner(recordUserId: string | undefined, activeUserId?: string | null): boolean {
  if (!activeUserId) return false
  return Boolean(recordUserId && recordUserId === activeUserId)
}

/** All non-deleted shops */
export function useShops() {
  return useLiveQuery(
    () => db.shops.where('deleted').equals(0).sortBy('name'),
    [],
    []
  )
}

/** All non-deleted products for a specific shop & user */
export function useProducts(shopId: string, userId?: string | null) {
  return useLiveQuery(
    () => {
      if (!shopId || !userId) return Promise.resolve([])
      return db.products
        .where('shopId')
        .equals(shopId)
        .filter((p) => (p.deleted === 0 || p.deleted === false) && matchesOwner(p.userId, userId))
        .sortBy('name')
    },
    [shopId, userId],
    []
  )
}

/** All non-deleted batches for a specific shop & user */
export function useBatches(shopId: string, userId?: string | null) {
  return useLiveQuery(
    () => {
      if (!shopId || !userId) return Promise.resolve([])
      return db.batches
        .where('shopId')
        .equals(shopId)
        .filter((b) => (b.deleted === 0 || b.deleted === false) && matchesOwner(b.userId, userId))
        .sortBy('expiryDate')
    },
    [shopId, userId],
    []
  )
}

/**
 * Sales for a shop within the last `days` days (default 90), scoped by shopId and userId.
 */
export function useSales(shopId: string, days = 90, userId?: string | null) {
  return useLiveQuery(
    () => {
      if (!shopId || !userId) return Promise.resolve([])
      const since = startOfDay(subDays(new Date(), days)).toISOString()
      return db.sales
        .where('shopId')
        .equals(shopId)
        .filter(
          (s) =>
            (s.deleted === 0 || s.deleted === false) &&
            s.soldAt >= since &&
            matchesOwner(s.userId, userId)
        )
        .sortBy('soldAt')
    },
    [shopId, days, userId],
    []
  )
}

/** All non-deleted customer credits for a specific shop & user */
export function useCredits(shopId: string, userId?: string | null) {
  return useLiveQuery(
    () => {
      if (!shopId || !userId) return Promise.resolve([])
      return db.credits
        .where('shopId')
        .equals(shopId)
        .filter((c) => (c.deleted === 0 || c.deleted === false) && matchesOwner(c.userId, userId))
        .sortBy('createdAt')
    },
    [shopId, userId],
    []
  )
}

/** All non-deleted supplier dues for a specific shop & user */
export function useSupplierDues(shopId: string, userId?: string | null) {
  return useLiveQuery(
    () => {
      if (!shopId || !userId) return Promise.resolve([])
      return db.supplierDues
        .where('shopId')
        .equals(shopId)
        .filter((d) => (!d.deleted || d.deleted === 0) && matchesOwner(d.userId, userId))
        .sortBy('createdAt')
    },
    [shopId, userId],
    []
  )
}

/** All non-deleted expenses for a specific shop & user */
export function useExpenses(shopId: string, userId?: string | null) {
  return useLiveQuery(
    () => {
      if (!shopId || !userId) return Promise.resolve([])
      return db.expenses
        .where('shopId')
        .equals(shopId)
        .filter((e) => (!e.deleted || e.deleted === 0) && matchesOwner(e.userId, userId))
        .sortBy('createdAt')
    },
    [shopId, userId],
    []
  )
}

/** A single product plus all its non-deleted batches */
export function useProductWithBatches(productId: string, userId?: string | null) {
  return useLiveQuery(async () => {
    if (!productId || !userId) return null
    const product = await db.products.get(productId)
    if (!product || product.deleted === 1 || !matchesOwner(product.userId, userId)) return null
    const batches = await db.batches
      .where('productId')
      .equals(productId)
      .filter((b) => (b.deleted === 0 || b.deleted === false) && matchesOwner(b.userId, userId))
      .sortBy('expiryDate')
    return { product, batches }
  }, [productId, userId])
}

/** Outbox entries scoped to active user & optional shopId, ordered by createdAt ascending */
export function useOutbox(userId?: string | null, shopId?: string | null) {
  return useLiveQuery(
    () => {
      if (!userId) return Promise.resolve([])
      return db.outbox
        .orderBy('createdAt')
        .filter((e) => {
          if (e.userId !== userId) return false
          if (shopId && e.shopId && e.shopId !== shopId) return false
          return true
        })
        .toArray()
    },
    [userId, shopId],
    []
  )
}
