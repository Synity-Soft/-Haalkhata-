// Global shop selection and sync state context — strictly isolated to authenticated user's branches
import { createContext, useContext, useState, useEffect, useMemo, type ReactNode } from 'react'
import type { Shop } from '@/types'
import { useAuth } from '@/context/AuthContext'
import { getLastSyncAtForUser, setLastSyncAtForUser } from '@/lib/sync'

interface ShopContextValue {
  currentShop: Shop | null
  shops: Shop[]
  setCurrentShop: (shop: Shop) => void
  selectShopId: (shopId: string) => void
  isSyncing: boolean
  setIsSyncing: (syncing: boolean) => void
  lastSyncAt: Date | null
  setLastSyncAt: (date: Date | null) => void
}

const ShopContext = createContext<ShopContextValue | null>(null)

export function ShopProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()

  // Shops are strictly derived from the authenticated user's authorized branches (zero demo shop fallback)
  const shops: Shop[] = useMemo(() => {
    if (!user?.branches || user.branches.length === 0) return []
    return user.branches.map((b) => {
      const branchId = (b.outlet_id || b.id || '').trim()
      return {
        id: branchId,
        name: b.outlet_name || b.name || branchId,
        nameEn: b.name || b.outlet_name || branchId,
        areaType: (b.area_type as any) || 'mixed',
        area: b.area || b.neighbourhood || '',
        location: [b.area || b.neighbourhood, b.district].filter(Boolean).join(', '),
        address: [b.area || b.neighbourhood, b.district].filter(Boolean).join(', ') || 'ঢাকা, বাংলাদেশ',
        ownerName: user.fullName || user.username,
        phone: user.phone || '',
        updatedAt: new Date().toISOString(),
        deleted: false,
      }
    })
  }, [user?.branches, user?.fullName, user?.username, user?.phone])

  const [currentShopId, setCurrentShopId] = useState<string>(() => {
    return localStorage.getItem('hb-selected-shop-id') || ''
  })

  const [isSyncing, setIsSyncing] = useState(false)
  const [lastSyncAt, setLastSyncAtState] = useState<Date | null>(() =>
    getLastSyncAtForUser(user?.id)
  )

  useEffect(() => {
    setLastSyncAtState(getLastSyncAtForUser(user?.id))
  }, [user?.id])

  const setLastSyncAt = (date: Date | null) => {
    setLastSyncAtState(date)
    if (date && user?.id) {
      setLastSyncAtForUser(user.id, date)
    }
  }

  // Reconcile selected shop ID strictly against user's authorized branches
  useEffect(() => {
    if (!user?.branches || user.branches.length === 0) {
      if (currentShopId) {
        setCurrentShopId('')
      }
      return
    }
    const authorizedIds = user.branches.map((b) => (b.outlet_id || b.id).trim())
    if (!authorizedIds.includes(currentShopId)) {
      const primary = user.branches.find((b) => b.is_primary) || user.branches[0]
      const targetId = primary ? (primary.outlet_id || primary.id).trim() : authorizedIds[0]
      if (targetId && targetId !== currentShopId) {
        setCurrentShopId(targetId)
        localStorage.setItem('hb-selected-shop-id', targetId)
      }
    }
  }, [user?.branches, currentShopId])

  const currentShop = shops.find((s) => s.id === currentShopId) || shops[0] || null

  const selectShopId = (shopId: string) => {
    if (!shopId) return
    if (!user?.branches || user.branches.length === 0) return

    const authorizedIds = user.branches.map((b) => (b.outlet_id || b.id).trim())
    if (!authorizedIds.includes(shopId)) {
      console.warn(`[ShopProvider] Access denied: Outlet '${shopId}' is not in user's authorized branches:`, authorizedIds)
      return
    }

    setCurrentShopId(shopId)
    localStorage.setItem('hb-selected-shop-id', shopId)
  }

  const setCurrentShop = (shop: Shop) => {
    if (shop?.id) {
      selectShopId(shop.id)
    }
  }

  return (
    <ShopContext.Provider
      value={{
        currentShop,
        shops,
        setCurrentShop,
        selectShopId,
        isSyncing,
        setIsSyncing,
        lastSyncAt,
        setLastSyncAt,
      }}
    >
      {children}
    </ShopContext.Provider>
  )
}

export function useShopContext(): ShopContextValue {
  const ctx = useContext(ShopContext)
  if (!ctx) {
    throw new Error('useShopContext must be used within ShopProvider')
  }
  return ctx
}
