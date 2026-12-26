// Expiry & wastage risk management — Authoritative Backend Batch Tracking, FEFO Priority, and Dynamic Clearance Engine
import { useState, useMemo, useEffect, useCallback } from 'react'
import {
  Clock,
  AlertOctagon,
  AlertTriangle,
  Trash2,
  Tag,
  CheckCircle,
  Barcode,
  Plus,
  Sparkles,
  Zap,
  Gift,
} from 'lucide-react'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { useShopContext } from '@/hooks/useShopContext'
import { useProducts, useBatches, useSales } from '@/db/hooks'
import { addBatch, addProduct, deleteBatch } from '@/db/mutations'
import { calculateBatchRisk, calcExpiryStats, sortBatchesByRisk } from '@/engines/expiry'
import { Card, Badge, Button, DemoBadge, EmptyState, ProductIcon, Modal } from '@/components/ui'
import { getRiskBadgeColor, getProductName } from '@/lib/utils'
import { showSaveToast, Stagger } from '@/components/motion'
import { api, ApiError, getAuditedOutletId, type ExpiryBatchesResponse, type ExpiryBatchItem } from '@/lib/api'
import {
  generateBatchCode,
  calculateBatchClearingStrategy,
} from '@/mock/haalkhataFeatures'
import type { BatchWithRisk, Product, BatchStrategySuggestion } from '@/types'

export default function Expiry() {
  const { t, lang, formatNum, formatCurrency } = useLang()
  const { user, sessionMode, invalidateSession } = useAuth()
  const { currentShop } = useShopContext()

  const shopId = currentShop?.id || ''
  const rawProducts = useProducts(shopId, user?.id) as Product[] | undefined
  const rawBatches = useBatches(shopId, user?.id)
  const rawSales = useSales(shopId, 30, user?.id)

  const products = rawProducts || []
  const batches = rawBatches || []
  const sales = rawSales || []

  const [activeTab, setActiveTab] = useState<'recognizer' | 'audit'>('recognizer')

  const outletId = getAuditedOutletId(shopId)
  const isBackendAuth = Boolean(outletId && api.getAuthToken() && sessionMode === 'online_verified')
  const [backendExpiry, setBackendExpiry] = useState<ExpiryBatchesResponse | null>(null)
  const [expiryLoading, setExpiryLoading] = useState(false)
  const [expiryError, setExpiryError] = useState<string | null>(null)

  const [isAddBatchModalOpen, setIsAddBatchModalOpen] = useState(false)
  const [savingBatch, setSavingBatch] = useState(false)

  // Form Fields
  const [newProductName, setNewProductName] = useState('')
  const [newBatchNumber, setNewBatchNumber] = useState<number>(1)
  const [newBatchCode, setNewBatchCode] = useState('BAT-001')
  const [newBarcode, setNewBarcode] = useState('')
  const [newReceiveDate, setNewReceiveDate] = useState(new Date().toISOString().slice(0, 10))
  const [newExpiryDate, setNewExpiryDate] = useState(
    new Date(Date.now() + 1000 * 60 * 60 * 24 * 12).toISOString().slice(0, 10)
  )
  const [newQty, setNewQty] = useState<number>(10)
  const [newUnit, setNewUnit] = useState('পিস')
  const [newCostPrice, setNewCostPrice] = useState<number>(20)
  const [newSellingPrice, setNewSellingPrice] = useState<number>(30)

  const fetchExpiryBatches = useCallback(async () => {
    if (!outletId || !api.getAuthToken()) {
      setBackendExpiry(null)
      setExpiryLoading(false)
      setExpiryError(null)
      return
    }
    setExpiryLoading(true)
    setExpiryError(null)
    try {
      const res = await api.expiryBatches(outletId, { days: 30 })
      setBackendExpiry(res)
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        invalidateSession('আপনার লগইন সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।')
        return
      }
      console.warn('Expiry backend fetch failed:', err)
      setExpiryError(err?.detail || err?.message || 'Backend unreachable')
      setBackendExpiry(null)
    } finally {
      setExpiryLoading(false)
    }
  }, [outletId, invalidateSession])

  useEffect(() => {
    fetchExpiryBatches()
  }, [fetchExpiryBatches])

  useEffect(() => {
    const onUpdated = () => fetchExpiryBatches()
    window.addEventListener('haalkhata:data-updated', onUpdated)
    return () => window.removeEventListener('haalkhata:data-updated', onUpdated)
  }, [fetchExpiryBatches])

  const dataSource: 'backend' | 'local' | 'loading' | 'error' = expiryLoading
    ? 'loading'
    : expiryError
    ? 'error'
    : backendExpiry
    ? 'backend'
    : 'local'

  const [selectedRiskFilter, setSelectedRiskFilter] = useState<string>('all')

  // Convert backend expiry items into BatchWithRisk when backend data is authoritative
  const backendBatchesWithRisk = useMemo<BatchWithRisk[]>(() => {
    if (!backendExpiry) return []
    const allItems: ExpiryBatchItem[] = [
      ...(backendExpiry.expired_batches || []),
      ...(backendExpiry.upcoming_batches || []),
    ]
    return sortBatchesByRisk(
      allItems.map((b) => {
        const days = b.days_remaining
        const risk: BatchWithRisk['risk'] =
          days < 0 ? 'expired' : days <= 3 ? 'high' : days <= 7 ? 'medium' : days <= 15 ? 'low' : 'safe'
        return {
          id: b.batch_id,
          productId: b.product_id,
          shopId: backendExpiry.outlet_id,
          quantity: b.remaining_quantity,
          remainingQty: b.remaining_quantity,
          expiryDate: b.expiry_date,
          purchasePrice: b.unit_cost_bdt,
          receivedDate: b.batch_received_date || undefined,
          productName: b.product_name,
          productNameEn: b.product_name,
          productCategory: (b.category as any) || 'other',
          daysRemaining: days,
          risk,
          expectedSalesBefore: 0,
          expectedUnsold: b.remaining_quantity,
          potentialLoss: b.total_cost_exposure_bdt,
          updatedAt: backendExpiry.reference_date,
          deleted: 0,
        }
      })
    )
  }, [backendExpiry])

  // Offline Dexie batches strictly scoped to (userId, shopId)
  const localBatchesWithRisk = useMemo<BatchWithRisk[]>(() => {
    if (!shopId || !user?.id || !products.length || !batches.length) return []
    const prodMap = new Map(products.map((p) => [p.id, p]))
    const calculated = batches
      .filter((b) => !b.deleted)
      .map((b) => {
        const p = prodMap.get(b.productId) || {
          id: b.productId,
          shopId: b.shopId,
          name: 'Unknown',
          category: 'other' as const,
          costPrice: 0,
          sellingPrice: 0,
          unit: 'unit',
          updatedAt: b.updatedAt,
          deleted: false,
        }
        const prodSales = sales.filter((s) => s.productId === b.productId)
        return calculateBatchRisk({ batch: b, product: p, recentSales: prodSales })
      })
    return sortBatchesByRisk(calculated)
  }, [shopId, user?.id, products, batches, sales])

  const batchesWithRisk = backendExpiry ? backendBatchesWithRisk : localBatchesWithRisk

  const stats = useMemo(() => calcExpiryStats(batchesWithRisk), [batchesWithRisk])

  const filteredBatches = useMemo(() => {
    if (selectedRiskFilter === 'all') return batchesWithRisk
    return batchesWithRisk.filter((b) => b.risk === selectedRiskFilter)
  }, [batchesWithRisk, selectedRiskFilter])

  // Dynamic Clearance Strategies computed exclusively from authoritative outlet batches (zero mock fallback)
  const strategySuggestions = useMemo<BatchStrategySuggestion[]>(() => {
    const fifoByProduct = new Map<string, number>()

    if (backendExpiry) {
      const combined = [
        ...(backendExpiry.expired_batches || []),
        ...(backendExpiry.upcoming_batches || []),
      ].sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))

      return combined.map((b) => {
        const nextFifo = (fifoByProduct.get(b.product_id) || 0) + 1
        fifoByProduct.set(b.product_id, nextFifo)
        return calculateBatchClearingStrategy({
          id: b.batch_id,
          productName: lang === 'bn' ? b.product_name_bn || b.product_name : b.product_name,
          batchCode: b.batch_id,
          barcode: b.product_id,
          quantity: b.remaining_quantity,
          unit: b.unit,
          purchasePrice: b.unit_cost_bdt,
          sellingPrice: b.selling_price_bdt ?? Math.round(b.unit_cost_bdt * 1.2),
          expiryDate: b.expiry_date,
          receiveDate: b.batch_received_date || undefined,
          fifoOrder: nextFifo,
        })
      })
    }

    // Offline strictly scoped local Dexie batches
    const orderedLocal = [...localBatchesWithRisk].sort((a, b) =>
      a.expiryDate.localeCompare(b.expiryDate)
    )
    return orderedLocal.map((b) => {
      const nextFifo = (fifoByProduct.get(b.productId) || 0) + 1
      fifoByProduct.set(b.productId, nextFifo)
      return calculateBatchClearingStrategy({
        id: b.id,
        productName: getProductName(b, lang),
        batchCode: b.batchCode || b.id.slice(0, 8),
        barcode: b.barcode || b.productId,
        quantity: b.remainingQty,
        unit: 'একক',
        purchasePrice: b.purchasePrice || 0,
        sellingPrice: b.purchasePrice ? Math.round(b.purchasePrice * 1.2) : 0,
        expiryDate: b.expiryDate,
        receiveDate: b.receivedDate,
        fifoOrder: nextFifo,
      })
    })
  }, [backendExpiry, localBatchesWithRisk, lang])

  const handleRemoveFromSale = async (batchId: string) => {
    if (
      !window.confirm(
        lang === 'bn'
          ? 'আপনি কি নিশ্চিত যে এই মেয়াদোত্তীর্ণ ব্যাচটি বিক্রয় থেকে সরাতে চান?'
          : 'Are you sure you want to remove this expired batch from sale?'
      )
    ) {
      return
    }

    try {
      if (isBackendAuth && outletId) {
        await api.quarantineExpiryBatch(batchId, outletId)
        await fetchExpiryBatches()
        window.dispatchEvent(new Event('haalkhata:data-updated'))
      } else {
        await deleteBatch(batchId)
      }
      showSaveToast(
        lang === 'bn'
          ? 'ব্যাচটি কোয়ারেন্টাইনে পাঠানো হয়েছে ও অপচয় নথিভুক্ত হয়েছে ✓'
          : 'Quarantined & logged to wastage ✓'
      )
    } catch (err: any) {
      showSaveToast(err?.detail || err?.message || 'Failed to quarantine batch')
    }
  }

  const handleGenerateCode = (prodName: string, batchNum: number) => {
    const { batchCode, barcode } = generateBatchCode(prodName || 'Batch', batchNum)
    setNewBatchCode(batchCode)
    setNewBarcode(barcode)
  }

  const handleSaveNewRecognizedBatch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newProductName.trim() || newQty <= 0 || !shopId || !user?.id || savingBatch) return

    setSavingBatch(true)
    try {
      if (isBackendAuth && outletId) {
        await api.createProduct(outletId, {
          product_name: newProductName.trim(),
          product_name_bn: newProductName.trim(),
          category: 'other',
          unit: newUnit,
          purchase_cost_bdt: Number(newCostPrice),
          selling_price_bdt: Number(newSellingPrice),
          initial_quantity: Number(newQty),
          initial_expiry_date: newExpiryDate,
        })
        await fetchExpiryBatches()
        window.dispatchEvent(new Event('haalkhata:data-updated'))
      } else {
        const prodId = await addProduct({
          shopId,
          userId: user.id,
          name: newProductName.trim(),
          category: 'other',
          costPrice: Number(newCostPrice),
          sellingPrice: Number(newSellingPrice),
          unit: newUnit,
          syncStatus: 'PENDING',
        })
        await addBatch({
          productId: prodId,
          shopId,
          userId: user.id,
          quantity: Number(newQty),
          purchasePrice: Number(newCostPrice),
          batchCode: newBatchCode,
          barcode: newBarcode,
          receivedDate: newReceiveDate,
          expiryDate: newExpiryDate,
          addedAt: new Date().toISOString(),
          syncStatus: 'PENDING',
        })
      }

      setIsAddBatchModalOpen(false)
      setNewProductName('')
      showSaveToast(
        lang === 'bn'
          ? `নতুন ব্যাচ (${newBatchCode}) সফলভাবে সংরক্ষিত হয়েছে ✓`
          : `New batch (${newBatchCode}) saved ✓`
      )
    } catch (err: any) {
      showSaveToast(err?.detail || err?.message || 'Failed to save batch')
    } finally {
      setSavingBatch(false)
    }
  }

  const handleApplyStrategy = (strategy: BatchStrategySuggestion) => {
    showSaveToast(
      lang === 'bn'
        ? `${strategy.productName} (${strategy.batchCode})-এ ${strategy.discountPercent}% ছাড়ের সুপারিশ প্রয়োগ হয়েছে ✓`
        : `Applied ${strategy.discountPercent}% clearance guidance for ${strategy.batchCode} ✓`
    )
  }

  const riskFilters = [
    { id: 'all', label: lang === 'bn' ? 'সব ব্যাচ' : 'All Batches', count: batchesWithRisk.length },
    { id: 'expired', label: t.expiry.expired, count: batchesWithRisk.filter((b) => b.risk === 'expired').length },
    { id: 'high', label: t.expiry.highRisk, count: batchesWithRisk.filter((b) => b.risk === 'high').length },
    { id: 'medium', label: t.expiry.mediumRisk, count: batchesWithRisk.filter((b) => b.risk === 'medium').length },
    { id: 'low', label: t.expiry.lowRisk, count: batchesWithRisk.filter((b) => b.risk === 'low').length },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-brand-brown dark:text-brand-cream">
              {lang === 'bn'
                ? '🏷️ হালখাতা ব্যাচ রিকগনিশন ও লোকসান রোধ কৌশল'
                : '🏷️ Batch Recognizer & FIFO Loss-Prevention'}
            </h1>
            <DemoBadge
              source={dataSource}
              outletId={outletId}
              error={expiryError}
              onRetry={fetchExpiryBatches}
            />
          </div>
          <p className="text-sm text-brand-brown/70 dark:text-brand-cream/70 mt-1">
            {lang === 'bn'
              ? 'দোকানের প্রকৃত ব্যাচ ট্র্যাকিং, FEFO সেল অগ্রাধিকার এবং মেয়াদ ভিত্তিক ডায়নামিক ছাড়ে অপচয় রোধ'
              : 'Outlet-verified batch tracking, FEFO release order, and dynamic clearance recommendations'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            onClick={() => {
              handleGenerateCode(newProductName || 'Batch', strategySuggestions.length + 1)
              setIsAddBatchModalOpen(true)
            }}
            disabled={!shopId}
            className="bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold flex items-center gap-1.5 px-4 py-2.5 rounded-xl shadow-sm text-xs sm:text-sm"
          >
            <Barcode className="w-4 h-4 text-brand-brown" />
            <span>{lang === 'bn' ? 'নতুন ব্যাচ যোগ করুন' : 'Add Batch'}</span>
          </Button>
        </div>
      </div>

      {/* Safety Banner */}
      <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 flex items-center gap-3">
        <AlertOctagon className="w-5 h-5 text-amber-700 dark:text-amber-400 flex-shrink-0" />
        <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <strong>{lang === 'bn' ? 'খাদ্য নিরাপত্তা ও ব্যবসায়িক নীতি:' : 'Food Safety & Business Rule:'}</strong>{' '}
          {lang === 'bn'
            ? 'মেয়াদোত্তীর্ণ বা আজই মেয়াদ শেষ হওয়া পণ্য কখনো বিক্রি বা ছাড় দেওয়া যাবে না — অবিলম্বে কোয়ারেন্টাইন করুন।'
            : 'Expired or expiring-today items must never be discounted or sold — quarantine them immediately.'}
        </p>
      </div>

      {/* Main Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab('recognizer')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-all ${
            activeTab === 'recognizer'
              ? 'bg-brand-yellow text-brand-brown shadow-sm'
              : 'text-text-secondary hover:text-text hover:bg-background-secondary'
          }`}
        >
          <Barcode className="w-4 h-4" />
          <span>{lang === 'bn' ? 'ব্যাচ রিকগনিশন ও FEFO ক্লিয়ারেন্স' : 'Batch Recognizer & FEFO'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-brand-orange text-white text-[10px] font-bold">
            {formatNum(strategySuggestions.length)} {lang === 'bn' ? 'ব্যাচ' : 'batches'}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-all ${
            activeTab === 'audit'
              ? 'bg-brand-yellow text-brand-brown shadow-sm'
              : 'text-text-secondary hover:text-text hover:bg-background-secondary'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>{lang === 'bn' ? 'সকল ইনভেন্টরি মেয়াদ অডিট' : 'Full Inventory Expiry Audit'}</span>
        </button>
      </div>

      {/* TAB 1: BATCH RECOGNIZER & FEFO */}
      {activeTab === 'recognizer' && (
        <div className="space-y-6">
          {expiryLoading ? (
            <Card className="p-8 text-center text-brand-brown/70 dark:text-brand-cream/70">
              <div className="animate-spin w-8 h-8 border-4 border-brand-orange border-t-transparent rounded-full mx-auto mb-3" />
              <p className="font-semibold text-sm">
                {lang === 'bn' ? 'ব্যাকএন্ড ব্যাচ ডাটা লোড হচ্ছে...' : 'Loading outlet expiry batches...'}
              </p>
            </Card>
          ) : strategySuggestions.length === 0 ? (
            <EmptyState
              icon={CheckCircle}
              title={lang === 'bn' ? 'আপনার দোকানে কোনো মেয়াদ ঝুঁকিপূর্ণ ব্যাচ নেই' : 'No batches tracked for expiry'}
              description={
                lang === 'bn'
                  ? 'নতুন পণ্যের ব্যাচ যোগ করলে এখানে FEFO ক্রম ও মেয়াদ সতর্কতা প্রদর্শিত হবে।'
                  : 'Once you receive inventory batches with expiry dates, FEFO priority and clearance advice will appear here.'
              }
              action={{
                label: lang === 'bn' ? 'প্রথম ব্যাচ যোগ করুন' : 'Add First Batch',
                onClick: () => {
                  handleGenerateCode('Batch', 1)
                  setIsAddBatchModalOpen(true)
                },
              }}
            />
          ) : (
            <div className="space-y-4">
              {strategySuggestions.map((item) => {
                const isUrgent = item.daysUntilExpiry <= 7
                const isFifoFirst = item.fifoOrder === 1

                return (
                  <Card
                    key={item.batchId}
                    className={`p-5 transition-all ${
                      isUrgent
                        ? 'border-l-4 border-l-red-500 bg-red-50/10'
                        : 'border-l-4 border-l-brand-orange'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-brand-orange flex items-center justify-center font-bold flex-shrink-0">
                            <Barcode className="w-7 h-7" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-extrabold text-base sm:text-lg text-brand-brown dark:text-brand-cream">
                                {item.productName}
                              </h3>

                              {isFifoFirst ? (
                                <span className="px-2.5 py-0.5 rounded-full bg-red-600 text-white font-extrabold text-xs flex items-center gap-1 shadow-sm">
                                  <Zap className="w-3.5 h-3.5" />
                                  <span>FEFO অগ্রাধিকার: আগে এই ব্যাচটি রিলিজ করুন</span>
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-gray-200 text-gray-800 dark:bg-gray-800 dark:text-gray-300 font-semibold text-xs">
                                  FEFO ক্রম #{formatNum(item.fifoOrder)}
                                </span>
                              )}

                              <span className="px-2 py-0.5 rounded-lg bg-brand-cream dark:bg-stone-800 font-mono text-xs font-bold text-brand-brown dark:text-brand-cream border border-border">
                                {item.batchCode}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 mt-1.5 text-xs text-brand-brown/70 dark:text-brand-cream/70 flex-wrap">
                              <span>প্রবেশ: {item.receiveDate}</span>
                              <span>•</span>
                              <span className={isUrgent ? 'text-red-600 font-bold' : ''}>
                                মেয়াদ: {item.expiryDate} ({formatNum(item.daysUntilExpiry)} দিন বাকি)
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs">
                          <div>
                            <span className="text-brand-brown/60 dark:text-brand-cream/60 block">বর্তমান স্টক</span>
                            <strong className="text-sm text-brand-brown dark:text-brand-cream">
                              {formatNum(item.quantity)} {item.unit}
                            </strong>
                          </div>
                          <div>
                            <span className="text-brand-brown/60 dark:text-brand-cream/60 block">ক্রয় খরচ (একক)</span>
                            <strong className="text-sm text-brand-brown dark:text-brand-cream">
                              ৳{formatNum(item.purchaseCost)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-brand-brown/60 dark:text-brand-cream/60 block">খুচরা দর</span>
                            <strong className="text-sm text-brand-brown dark:text-brand-cream">
                              ৳{formatNum(item.retailPrice)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-brand-brown/60 dark:text-brand-cream/60 block">প্রত্যাশিত উদ্ধার মূল্য</span>
                            <strong className="text-sm text-green-600 font-bold">
                              ৳{formatNum(item.projectedProfitOrLoss)}
                            </strong>
                          </div>
                        </div>

                        <div className="mt-3 p-3 rounded-xl bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-300 dark:border-amber-700/60 text-xs">
                          <div className="flex items-start gap-2">
                            <Sparkles className="w-4 h-4 text-brand-orange flex-shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold text-brand-orange">হালখাতা ক্লিয়ারেন্স পলিসি: </span>
                              <span className="text-brand-brown dark:text-brand-cream">{item.advice}</span>
                              {item.bundleOffer && (
                                <div className="mt-1 font-bold text-red-600 flex items-center gap-1">
                                  <Gift className="w-3.5 h-3.5" />
                                  <span>অফার: {item.bundleOffer}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex lg:flex-col items-center justify-between lg:justify-center border-t lg:border-t-0 pt-3 lg:pt-0 min-w-[170px] gap-3">
                        {item.daysUntilExpiry < 0 ? (
                          <div className="text-center w-full">
                            <span className="px-3 py-1 rounded-full bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 font-extrabold text-xs block mb-2 border border-red-300">
                              🚫 বিক্রি সম্পূর্ণ নিষিদ্ধ
                            </span>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => handleRemoveFromSale(item.batchId)}
                              className="w-full text-xs font-bold"
                            >
                              <Trash2 className="w-3.5 h-3.5 mr-1" />
                              <span>কোয়ারেন্টাইন / অপচয় লগ</span>
                            </Button>
                          </div>
                        ) : item.daysUntilExpiry === 0 ? (
                          <div className="text-center w-full">
                            <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300 font-extrabold text-xs block mb-2 border border-amber-300">
                              ⚠️ আজই মেয়াদ শেষ
                            </span>
                            <Button
                              size="sm"
                              onClick={() => handleRemoveFromSale(item.batchId)}
                              className="w-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 mr-1" />
                              <span>তাক থেকে প্রত্যাহার করুন</span>
                            </Button>
                          </div>
                        ) : (
                          <>
                            <div className="text-center">
                              <span className="text-xs font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70 block">
                                প্রস্তাবিত ছাড়
                              </span>
                              <div className="px-4 py-2 rounded-2xl bg-brand-yellow border-2 border-brand-orange text-brand-brown font-black text-2xl mt-0.5 shadow-sm">
                                {formatNum(item.discountPercent)}% OFF
                              </div>
                            </div>
                            <Button
                              size="sm"
                              onClick={() => handleApplyStrategy(item)}
                              className="bg-brand-orange hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 px-3.5 py-2 rounded-xl shadow-sm whitespace-nowrap"
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>ছাড় কার্যকর করুন</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FULL INVENTORY EXPIRY AUDIT */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            <Card className="p-4 border-l-4 border-l-red-500">
              <span className="text-xs font-semibold uppercase text-red-600">{t.expiry.totalExpired}</span>
              <p className="text-2xl font-bold text-red-600 mt-2">
                {backendExpiry ? formatNum(backendExpiry.summary.expired_batches_count) : formatNum(stats.totalExpired)}
              </p>
              <span className="text-xs text-red-700 dark:text-red-400 font-medium mt-1 block">
                {t.expiry.removeFromSale}
              </span>
            </Card>

            <Card className="p-4 border-l-4 border-l-orange-500">
              <span className="text-xs font-semibold uppercase text-orange-600">
                {backendExpiry ? 'আসন্ন মেয়াদ (৩০ দিন)' : t.expiry.totalExpiringSoon}
              </span>
              <p className="text-2xl font-bold text-orange-600 mt-2">
                {backendExpiry ? formatNum(backendExpiry.summary.upcoming_batches_count) : formatNum(stats.totalExpiringSoon)}
              </p>
            </Card>

            <Card className="p-4 border-l-4 border-l-amber-500">
              <span className="text-xs font-semibold uppercase text-amber-600">
                {backendExpiry ? 'আসন্ন ঝুঁকি মূল্য' : t.expiry.highRiskBatches}
              </span>
              <p className="text-2xl font-bold text-amber-600 mt-2">
                {backendExpiry ? `৳${formatNum(backendExpiry.summary.upcoming_cost_exposure_bdt)}` : formatNum(stats.highRiskBatches)}
              </p>
            </Card>

            <Card className="p-4 border-l-4 border-l-red-600">
              <span className="text-xs font-semibold uppercase text-red-600">
                {backendExpiry ? 'মেয়াদোত্তীর্ণ ক্ষতি' : t.expiry.estimatedLoss}
              </span>
              <p className="text-2xl font-bold text-red-600 mt-2">
                {backendExpiry ? `৳${formatNum(backendExpiry.summary.expired_cost_exposure_bdt)}` : formatCurrency(stats.estimatedLoss)}
              </p>
            </Card>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {riskFilters.map((rf) => (
              <button
                key={rf.id}
                onClick={() => setSelectedRiskFilter(rf.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  selectedRiskFilter === rf.id
                    ? 'bg-brand-yellow text-brand-brown shadow-sm'
                    : 'bg-white dark:bg-[#1a0f07] text-brand-brown/70 dark:text-brand-cream/70 border border-[#F0D080]/60 hover:bg-brand-cream/40'
                }`}
              >
                <span>{rf.label}</span>
                <span className="px-1.5 py-0.2 rounded-full bg-black/10 dark:bg-white/10 text-[10px]">
                  {formatNum(rf.count)}
                </span>
              </button>
            ))}
          </div>

          {filteredBatches.length === 0 ? (
            <EmptyState
              icon={CheckCircle}
              title={lang === 'bn' ? 'কোনো মেয়াদ ঝুঁকিপূর্ণ ব্যাচ নেই!' : 'No expiry risks found!'}
              description={
                lang === 'bn'
                  ? 'আপনার দোকানের ইনভেন্টরিতে বর্তমানে কোনো মেয়াদোত্তীর্ণ বা আসন্ন-মেয়াদ ব্যাচ নেই।'
                  : 'No expired or upcoming expiry batches exist for this shop.'
              }
            />
          ) : (
            <Stagger className="space-y-3">
              {filteredBatches.map((item) => {
                const isExpired = item.risk === 'expired'
                return (
                  <Card
                    key={item.id}
                    className={`p-4 sm:p-5 transition-all ${
                      isExpired
                        ? 'border-l-4 border-l-red-600 bg-red-50/20 dark:bg-red-950/10'
                        : item.risk === 'high'
                        ? 'border-l-4 border-l-orange-500'
                        : ''
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3">
                          <ProductIcon name={item.productName || ''} category={item.productCategory} size={36} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-bold text-base sm:text-lg text-brand-brown dark:text-brand-cream">
                                {getProductName(item, lang)}
                              </h3>
                              <Badge
                                className={
                                  item.daysRemaining < 0
                                    ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200 font-bold'
                                    : item.daysRemaining === 0
                                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-200 font-bold'
                                    : getRiskBadgeColor(item.risk)
                                }
                              >
                                {item.daysRemaining < 0
                                  ? '🚫 মেয়াদোত্তীর্ণ (বিক্রি নিষিদ্ধ)'
                                  : item.daysRemaining === 0
                                  ? '⚠️ আজই মেয়াদ শেষ (বিক্রি বন্ধ)'
                                  : item.risk === 'high'
                                  ? t.expiry.highRisk
                                  : item.risk === 'medium'
                                  ? t.expiry.mediumRisk
                                  : item.risk === 'low'
                                  ? t.expiry.lowRisk
                                  : t.expiry.safe}
                              </Badge>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 text-xs">
                          <div>
                            <span className="text-brand-brown/60 dark:text-brand-cream/60 block">{t.inventory.quantity}</span>
                            <strong className="text-sm text-brand-brown dark:text-brand-cream">{formatNum(item.remainingQty)}</strong>
                          </div>
                          <div>
                            <span className="text-brand-brown/60 dark:text-brand-cream/60 block">{t.expiry.daysRemaining}</span>
                            <strong className={`text-sm ${isExpired ? 'text-red-600 font-bold' : 'text-brand-brown dark:text-brand-cream'}`}>
                              {isExpired ? `${formatNum(Math.abs(item.daysRemaining))} দিন আগে শেষ` : `${formatNum(item.daysRemaining)} দিন`}
                            </strong>
                          </div>
                          <div>
                            <span className="text-brand-brown/60 dark:text-brand-cream/60 block">{t.expiry.potentialLoss}</span>
                            <strong className="text-sm text-red-600">{formatCurrency(item.potentialLoss)}</strong>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 border-t md:border-t-0 pt-3 md:pt-0">
                        {item.daysRemaining <= 0 ? (
                          <Button
                            variant={item.daysRemaining < 0 ? 'danger' : 'primary'}
                            size="sm"
                            onClick={() => handleRemoveFromSale(item.id)}
                            className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>{t.expiry.removeFromSale}</span>
                          </Button>
                        ) : (
                          <button
                            onClick={() => setActiveTab('recognizer')}
                            className="px-4 py-2 rounded-xl bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                          >
                            <Tag className="w-4 h-4" />
                            <span>ক্লিয়ারেন্স ছাড় দিন</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </Card>
                )
              })}
            </Stagger>
          )}
        </div>
      )}

      {/* ADD BATCH MODAL */}
      <Modal
        isOpen={isAddBatchModalOpen}
        onClose={() => setIsAddBatchModalOpen(false)}
        title={lang === 'bn' ? '🏷️ নতুন ব্যাচ যোগ করুন' : '🏷️ Add Product Batch'}
      >
        <form onSubmit={handleSaveNewRecognizedBatch} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream mb-1">
              পণ্যের নাম *
            </label>
            <input
              type="text"
              required
              value={newProductName}
              onChange={(e) => {
                setNewProductName(e.target.value)
                handleGenerateCode(e.target.value, newBatchNumber)
              }}
              placeholder="e.g. ফ্রেশ বান (Fresh Bun)"
              className="w-full px-3 py-2 rounded-xl border border-[#F0D080] dark:border-[#4D2A00] bg-white dark:bg-[#1a0f07] text-sm focus:ring-2 focus:ring-brand-yellow font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream mb-1">
                পণ্য গ্রহণের তারিখ
              </label>
              <input
                type="date"
                required
                value={newReceiveDate}
                onChange={(e) => setNewReceiveDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#F0D080] dark:border-[#4D2A00] bg-white dark:bg-[#1a0f07] text-sm focus:ring-2 focus:ring-brand-yellow"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream mb-1">
                মেয়াদ উত্তীর্ণের তারিখ *
              </label>
              <input
                type="date"
                required
                value={newExpiryDate}
                onChange={(e) => setNewExpiryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#F0D080] dark:border-[#4D2A00] bg-white dark:bg-[#1a0f07] text-sm focus:ring-2 focus:ring-brand-yellow font-bold text-red-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream mb-1">
                পরিমাণ *
              </label>
              <input
                type="number"
                min="1"
                required
                value={newQty}
                onChange={(e) => setNewQty(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#F0D080] dark:border-[#4D2A00] bg-white dark:bg-[#1a0f07] text-sm focus:ring-2 focus:ring-brand-yellow font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream mb-1">
                কেনা দর (৳)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={newCostPrice}
                onChange={(e) => setNewCostPrice(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#F0D080] dark:border-[#4D2A00] bg-white dark:bg-[#1a0f07] text-sm focus:ring-2 focus:ring-brand-yellow"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream mb-1">
                বিক্রি দর (৳)
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={newSellingPrice}
                onChange={(e) => setNewSellingPrice(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#F0D080] dark:border-[#4D2A00] bg-white dark:bg-[#1a0f07] text-sm focus:ring-2 focus:ring-brand-yellow"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" onClick={() => setIsAddBatchModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              disabled={savingBatch}
              className="bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{savingBatch ? 'সংরক্ষণ হচ্ছে...' : 'ব্যাচ যুক্ত করুন'}</span>
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
