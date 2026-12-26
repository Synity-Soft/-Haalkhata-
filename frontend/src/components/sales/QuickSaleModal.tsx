// Quick POS & Cashier Checkout Modal / Drawer: 2-column POS grid + Cart wired to atomic FEFO backend & Dexie fallback
import { useState, useEffect, useCallback, useMemo } from 'react'
import { Drawer } from 'vaul'
import {
  ShoppingBag,
  ShoppingCart,
  Plus,
  Minus,
  Check,
  X,
  Search,
  AlertCircle,
} from 'lucide-react'
import { useShopContext } from '@/hooks/useShopContext'
import { useAuth } from '@/context/AuthContext'
import { useProducts, useBatches } from '@/db/hooks'
import { addSale } from '@/db/mutations'
import { api, getAuditedOutletId, type OutletInventoryItem } from '@/lib/api'
import { ProductIcon } from '@/components/ui'
import { CoinDrop, notifySave, triggerHaptic } from '@/components/motion'
import { toBengaliDigits, formatBengaliCurrency } from '@/lib/bn'
import { cn } from '@/lib/utils'

interface QuickSaleModalProps {
  isOpen: boolean
  onClose: () => void
}

interface CartItem {
  productId: string
  name: string
  category: string
  price: number
  quantity: number
  maxStock: number
}

interface DisplayProduct {
  id: string
  name: string
  category: string
  sellingPrice: number
  availableStock: number
  unit: string
}

const POS_BANNER_PALETTE = [
  'bg-[#D9AD35] text-[#2C1D11]',
  'bg-[#39865A] text-[#FFFDF8]',
  'bg-[#C58A28] text-[#FFFDF8]',
  'bg-[#4D7C8A] text-[#FFFDF8]',
  'bg-[#B94A42] text-[#FFFDF8]',
  'bg-[#7D6652] text-[#FFFDF8]',
]

function getBannerClass(category: string): string {
  let hash = 0
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0
  }
  return POS_BANNER_PALETTE[hash % POS_BANNER_PALETTE.length]
}

export function QuickSaleModal({ isOpen, onClose }: QuickSaleModalProps) {
  const { user, invalidateSession } = useAuth()
  const { currentShop } = useShopContext()
  const shopId = currentShop?.id || ''
  const localProducts = useProducts(shopId, user?.id) || []
  const localBatches = useBatches(shopId, user?.id) || []
  const auditedOutletId = shopId ? getAuditedOutletId(shopId) : null
  const isBackendAuth = Boolean(auditedOutletId && api.getAuthToken())

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  )
  const [backendProducts, setBackendProducts] = useState<OutletInventoryItem[]>([])
  const [loadingInventory, setLoadingInventory] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'bKash' | 'Card'>('Cash')
  const [cart, setCart] = useState<Record<string, CartItem>>({})
  const [tappedProductId, setTappedProductId] = useState<string | null>(null)
  const [showCoinDrop, setShowCoinDrop] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 1023px)')
    const update = () => setIsMobile(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  const loadBackendInventory = useCallback(async () => {
    if (!auditedOutletId || !api.getAuthToken()) return
    setLoadingInventory(true)
    try {
      const res = await api.outletInventory(auditedOutletId, { limit: 200 })
      setBackendProducts(res.items || [])
    } catch (err: any) {
      if (err?.status === 401) {
        invalidateSession()
        return
      }
      console.warn('Could not load backend inventory for QuickSaleModal:', err)
    } finally {
      setLoadingInventory(false)
    }
  }, [auditedOutletId, invalidateSession])

  useEffect(() => {
    if (isOpen && isBackendAuth) {
      loadBackendInventory()
    }
  }, [isOpen, isBackendAuth, loadBackendInventory])

  useEffect(() => {
    const onUpdated = () => {
      if (isBackendAuth) loadBackendInventory()
    }
    window.addEventListener('haalkhata:data-updated', onUpdated)
    return () => window.removeEventListener('haalkhata:data-updated', onUpdated)
  }, [isBackendAuth, loadBackendInventory])

  const displayProducts: DisplayProduct[] = useMemo(
    () =>
      isBackendAuth
        ? backendProducts.map((item) => ({
            id: item.product_id,
            name: item.product_name_bn || item.product_name,
            category: item.category,
            sellingPrice: item.selling_price_bdt ?? 0,
            availableStock: item.available_quantity,
            unit: item.unit,
          }))
        : localProducts.map((p) => {
            const stock = localBatches
              .filter((b) => b.productId === p.id && !b.deleted)
              .reduce((sum, b) => sum + (b.quantity ?? (b as any).currentQuantity ?? 0), 0)
            return {
              id: p.id,
              name: p.name,
              category: p.category,
              sellingPrice: p.sellingPrice || 100,
              availableStock: stock,
              unit: p.unit || 'পিস',
            }
          }),
    [isBackendAuth, backendProducts, localProducts, localBatches]
  )

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const p of displayProducts) {
      if (p.category) set.add(p.category)
    }
    return Array.from(set).slice(0, 7)
  }, [displayProducts])

  const filteredProducts = useMemo(
    () =>
      displayProducts.filter((p) => {
        if (categoryFilter !== 'all' && p.category !== categoryFilter) return false
        if (!searchQuery.trim()) return true
        const q = searchQuery.toLowerCase()
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q)
        )
      }),
    [displayProducts, categoryFilter, searchQuery]
  )

  const resetIdempotencyKey = () => {
    setIdempotencyKey(`TXN-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  }

  const handleProductTap = (p: DisplayProduct) => {
    triggerHaptic()
    setErrorMsg(null)

    if (p.availableStock <= 0) {
      setErrorMsg(`${p.name} এর পর্যাপ্ত স্টক নেই (০ ${p.unit})`)
      return
    }

    const existing = cart[p.id]
    const nextQty = existing ? existing.quantity + 1 : 1
    if (nextQty > p.availableStock) {
      setErrorMsg(`${p.name} এর সর্বোচ্চ মজুদ ${toBengaliDigits(p.availableStock)} ${p.unit}`)
      return
    }

    setTappedProductId(p.id)
    setTimeout(() => setTappedProductId(null), 260)
    resetIdempotencyKey()

    setCart((prev) => ({
      ...prev,
      [p.id]: {
        productId: p.id,
        name: p.name,
        category: p.category,
        price: p.sellingPrice || 100,
        quantity: nextQty,
        maxStock: p.availableStock,
      },
    }))
  }

  const updateQuantity = (productId: string, delta: number) => {
    triggerHaptic()
    setErrorMsg(null)
    resetIdempotencyKey()
    setCart((prev) => {
      const existing = prev[productId]
      if (!existing) return prev
      const newQty = existing.quantity + delta
      if (newQty <= 0) {
        const copy = { ...prev }
        delete copy[productId]
        return copy
      }
      if (newQty > existing.maxStock) {
        setErrorMsg(`${existing.name} এর সর্বোচ্চ মজুদ ${toBengaliDigits(existing.maxStock)} একক`)
        return prev
      }
      return {
        ...prev,
        [productId]: { ...existing, quantity: newQty },
      }
    })
  }

  const cartList = Object.values(cart)
  const totalAmount = cartList.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const totalUnits = cartList.reduce((sum, item) => sum + item.quantity, 0)

  const handleCompleteSale = async () => {
    if (cartList.length === 0 || isSubmitting) return

    setErrorMsg(null)
    setIsSubmitting(true)
    try {
      if (isBackendAuth && auditedOutletId) {
        const response = await api.createSale(auditedOutletId, {
          items: cartList.map((item) => ({
            product_id: item.productId,
            quantity: item.quantity,
            unit_selling_price_bdt: item.price,
          })),
          payment_method: paymentMethod,
          client_transaction_id: idempotencyKey,
        })

        setShowCoinDrop(true)
        notifySave(`বিক্রি সেভ হয়েছে (${formatBengaliCurrency(response.total_amount_bdt)}) ✓`)
        window.dispatchEvent(new Event('haalkhata:data-updated'))
        await loadBackendInventory()
      } else {
        const now = new Date().toISOString()

        for (const item of cartList) {
          const matchingBatch = localBatches.find(
            (b) =>
              b.productId === item.productId &&
              (b.quantity ?? (b as any).currentQuantity ?? 0) > 0
          )

          await addSale({
            shopId,
            userId: user?.id,
            productId: item.productId,
            batchId: matchingBatch?.id || 'batch-default',
            quantity: item.quantity,
            pricePerUnit: item.price,
            totalAmount: item.price * item.quantity,
            soldAt: now,
            paymentMethod: paymentMethod.toLowerCase(),
          })

          if (matchingBatch) {
            const curQty = matchingBatch.quantity ?? (matchingBatch as any).currentQuantity ?? 0
            const newQty = Math.max(curQty - item.quantity, 0)
            const { db } = await import('@/db/schema')
            await db.batches.update(matchingBatch.id, {
              quantity: newQty,
              updatedAt: now,
            })
          }
        }

        setShowCoinDrop(true)
        notifySave(`বিক্রি সেভ হয়েছে (${formatBengaliCurrency(totalAmount)}) ✓`)
      }

      setCart({})
      resetIdempotencyKey()
      setTimeout(() => {
        setIsSubmitting(false)
        setShowCoinDrop(false)
        onClose()
      }, 700)
    } catch (err: any) {
      console.error('Failed to complete quick sale:', err)
      setErrorMsg(err?.detail || err?.message || 'বিক্রি সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

  const content = (
    <div className="flex flex-col h-full max-h-[90dvh] bg-hk-surface text-hk-text">
      {/* Header */}
      <div className="p-4 sm:px-6 border-b border-hk-border flex items-center justify-between bg-hk-surface2/70">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-hk-primary text-hk-primaryText flex items-center justify-center shadow-hk-sm font-bold">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-xl font-bold text-hk-text">
              পিওএস ও দ্রুত বিক্রি (Quick POS)
            </h2>
            <p className="text-xs text-hk-muted">
              পণ্যে ট্যাপ করে কার্টে যোগ করুন • FEFO অটো-ব্যাচ সমন্বয়
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close POS"
          className="min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center text-hk-muted hover:text-hk-text hover:bg-hk-surface border border-transparent hover:border-hk-border transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Split POS Layout */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {errorMsg && (
          <div className="mb-4 p-3 rounded-hk-md bg-hk-danger-soft border border-hk-danger/40 text-hk-danger text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Search, Category Pills & Colorful Product Grid */}
          <div className="lg:col-span-7 space-y-3.5">
            <div className="relative">
              <Search className="w-4 h-4 text-hk-muted absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="পণ্য খুঁজুন (নাম বা কোড)..."
                className="w-full min-h-[44px] pl-11 pr-4 text-sm rounded-full border border-hk-border bg-hk-surface2/60 text-hk-text focus:outline-none focus:ring-2 focus:ring-hk-primary"
              />
            </div>

            {categories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={cn(
                    'min-h-[36px] px-3.5 py-1 rounded-full text-xs font-bold border transition-colors',
                    categoryFilter === 'all'
                      ? 'bg-[#382719] text-[#FAF7EF] border-[#382719] dark:bg-hk-primary dark:text-hk-primaryText dark:border-hk-primary'
                      : 'bg-hk-surface2/60 border-hk-border text-hk-muted hover:text-hk-text'
                  )}
                >
                  সব পণ্য
                </button>
                {categories.map((cat) => {
                  const active = categoryFilter === cat
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={cn(
                        'min-h-[36px] px-3.5 py-1 rounded-full text-xs font-bold border transition-colors',
                        active
                          ? 'bg-[#382719] text-[#FAF7EF] border-[#382719] dark:bg-hk-primary dark:text-hk-primaryText dark:border-hk-primary'
                          : 'bg-hk-surface2/60 border-hk-border text-hk-muted hover:text-hk-text'
                      )}
                    >
                      {cat}
                    </button>
                  )
                })}
              </div>
            )}

            {loadingInventory ? (
              <div className="py-10 text-center text-xs text-hk-muted">লোড হচ্ছে...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="text-center py-8 text-xs text-hk-muted rounded-hk-lg border border-hk-border bg-hk-surface2/40">
                বিক্রির জন্য কোনো পণ্য পাওয়া যায়নি।
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[46dvh] lg:max-h-[54dvh] overflow-y-auto pr-1">
                {filteredProducts.slice(0, 24).map((p) => {
                  const inCart = cart[p.id]
                  const isTilted = tappedProductId === p.id

                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={p.availableStock <= 0}
                      onClick={() => handleProductTap(p)}
                      style={{
                        transform: isTilted ? 'scale(0.96)' : 'none',
                        transition: 'transform 0.14s ease',
                      }}
                      className={cn(
                        'text-left rounded-hk-lg bg-hk-surface border overflow-hidden shadow-hk-sm transition-all disabled:opacity-45 flex flex-col justify-between',
                        inCart
                          ? 'border-hk-primary ring-2 ring-hk-primary/35'
                          : 'border-hk-border hover:border-hk-primary/70'
                      )}
                    >
                      <div
                        className={cn(
                          'w-full px-3 py-1.5 text-[11px] font-bold flex items-center justify-between gap-1.5',
                          getBannerClass(p.category)
                        )}
                      >
                        <span className="truncate">{p.category}</span>
                        {inCart && (
                          <span className="px-2 py-0.5 rounded-full bg-[#241A13] dark:bg-[#1B1B1B] text-[#FAF7EF] text-[10px] font-bold shrink-0">
                            কার্টে: {toBengaliDigits(inCart.quantity)}
                          </span>
                        )}
                      </div>
                      <div className="p-3 flex-1 flex flex-col justify-between gap-2 w-full">
                        <div className="flex items-start gap-2">
                          <ProductIcon name={p.name} category={p.category} size={30} />
                          <p className="font-bold text-xs sm:text-sm text-hk-text line-clamp-2 leading-snug">
                            {p.name}
                          </p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-hk-border/50 w-full">
                          <span className="font-bold text-hk-primary text-sm sm:text-base">
                            {formatBengaliCurrency(p.sellingPrice || 100)}
                          </span>
                          <span className="text-[11px] text-hk-muted">
                            স্টক: <strong className="text-hk-text">{toBengaliDigits(p.availableStock)}</strong>
                          </span>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Right: Live Cart & Payment Panel */}
          <div className="lg:col-span-5 rounded-hk-xl bg-hk-surface2/55 border border-hk-border p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-hk-border">
              <h3 className="text-base font-bold text-hk-text flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-hk-primary" />
                <span>বিক্রয় কার্ট</span>
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-hk-primary/20 text-hk-text">
                  {toBengaliDigits(totalUnits)} একক
                </span>
                {cartList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart({})}
                    className="text-xs font-semibold text-hk-danger hover:underline"
                  >
                    খালি করুন
                  </button>
                )}
              </div>
            </div>

            {cartList.length === 0 ? (
              <p className="text-xs text-hk-muted py-10 text-center">
                বাম পাশ থেকে যেকোনো পণ্যে ট্যাপ করে কার্টে যোগ করুন
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {cartList.map((item) => (
                  <div
                    key={item.productId}
                    className="p-3 rounded-hk-md bg-hk-surface border border-hk-border flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-bold text-hk-text truncate">{item.name}</p>
                      <p className="text-[11px] text-hk-muted">
                        {formatBengaliCurrency(item.price)} × {toBengaliDigits(item.quantity)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.productId, -1)}
                        aria-label="Decrease quantity"
                        className="w-12 h-12 sm:w-10 sm:h-10 rounded-full bg-hk-surface2 border border-hk-border flex items-center justify-center text-hk-text hover:border-hk-primary"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-6 text-center text-xs font-extrabold text-hk-text">
                        {toBengaliDigits(item.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.productId, 1)}
                        aria-label="Increase quantity"
                        className="w-12 h-12 sm:w-10 sm:h-10 rounded-full bg-hk-primary flex items-center justify-center text-hk-primaryText font-bold hover:bg-hk-primaryHover"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isBackendAuth && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-hk-muted block">পেমেন্ট মাধ্যম</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'Cash', label: 'নগদ (Cash)' },
                      { id: 'bKash', label: 'বিকাশ' },
                      { id: 'Card', label: 'কার্ড' },
                    ] as const
                  ).map((pm) => {
                    const active = paymentMethod === pm.id
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={cn(
                          'min-h-[40px] px-2.5 py-1.5 rounded-full text-xs font-bold border transition-colors',
                          active
                            ? 'bg-hk-primary text-hk-primaryText border-hk-primary'
                            : 'bg-hk-surface border-hk-border text-hk-muted hover:text-hk-text'
                        )}
                      >
                        {pm.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-hk-border flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-hk-muted">সর্বমোট বিল</div>
                <div className="text-2xl font-extrabold text-hk-success">
                  {formatBengaliCurrency(totalAmount)}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCompleteSale}
                disabled={cartList.length === 0 || isSubmitting}
                className="flex-1 min-h-[48px] py-3 px-5 rounded-full font-bold text-sm sm:text-base text-hk-primaryText bg-hk-primary hover:bg-hk-primaryHover active:scale-[0.98] shadow-hk-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Check className="w-5 h-5 stroke-[2.5]" />
                <span>{isSubmitting ? 'সেভ হচ্ছে...' : 'বিক্রি সম্পন্ন করুন'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {showCoinDrop && <CoinDrop />}
    </div>
  )

  if (isMobile) {
    return (
      <Drawer.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
          <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 bg-hk-surface rounded-t-3xl border-t border-hk-border overflow-hidden outline-none">
            <div className="mx-auto w-12 h-1.5 flex-shrink-0 rounded-full bg-hk-border my-2.5" />
            {content}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-5xl bg-hk-surface rounded-hk-xl shadow-hk-lg border border-hk-border overflow-hidden">
        {content}
      </div>
    </div>
  )
}
