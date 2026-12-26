// Dashboard page: redesigned Editorial Bento UI powered by real SQLite backend + Dexie offline infrastructure
import { useMemo, useState, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Calendar,
  CalendarClock,
  Clock,
  CreditCard,
  Layers,
  Mic,
  Package,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  TrendingDown,
  TrendingUp,
  Volume2,
  Wallet,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { format, subDays, startOfWeek, startOfMonth } from 'date-fns'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { useShopContext } from '@/hooks/useShopContext'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import {
  useProducts,
  useBatches,
  useSales,
  useCredits,
  useSupplierDues,
  useExpenses,
  useOutbox,
} from '@/db/hooks'
import {
  computeHybridCreditBreakdown,
  computeHybridSupplierDueBreakdown,
  computeHybridExpenseBreakdown,
  hydrateOutletLedgerFromServer,
} from '@/lib/sync'
import { calculateBatchRisk, calcExpiryStats } from '@/engines/expiry'
import { getUpcomingFestivals } from '@/engines/festival'
import { Button, DashboardSkeleton, DemoBadge, ProductIcon } from '@/components/ui'
import { greetingTime, getProductName } from '@/lib/utils'
import { CountUp, ProgressRing, StockBar } from '@/components/motion'
import { QuickSaleModal } from '@/components/sales/QuickSaleModal'
import { VoiceBookkeepingModal } from '@/components/voice/VoiceBookkeepingModal'
import { toBengaliDigits, formatBengaliCurrency } from '@/lib/bn'
import {
  api,
  getAuditedOutletId,
  type DashboardSummaryResponse,
  type SalesTrendResponse,
  type ReorderRecommendationItem,
  type OutletInventoryItem,
} from '@/lib/api'
import type { BatchWithRisk, Product, Expense, Credit, SupplierDue } from '@/types'

const CATEGORY_COLORS = ['#D9AD35', '#39865A', '#C58A28', '#4D7C8A', '#8C6239', '#B94A42']

export default function Dashboard() {
  const { t, lang, formatNum } = useLang()
  const { user, invalidateSession } = useAuth()
  const { currentShop, shops, setCurrentShop } = useShopContext()
  const isOnline = useOnlineStatus()
  const navigate = useNavigate()

  const [periodTab, setPeriodTab] = useState<'today' | 'week' | 'month'>('today')
  const [quickSaleOpen, setQuickSaleOpen] = useState(false)
  const [voiceModalOpen, setVoiceModalOpen] = useState(false)

  const shopId = currentShop?.id || ''
  const rawProducts = useProducts(shopId, user?.id) as Product[] | undefined
  const rawBatches = useBatches(shopId, user?.id)
  const rawSales = useSales(shopId, 30, user?.id)
  const rawCredits = useCredits(shopId, user?.id) as Credit[] | undefined
  const rawSupplierDues = useSupplierDues(shopId, user?.id) as SupplierDue[] | undefined
  const rawExpenses = useExpenses(shopId, user?.id) as Expense[] | undefined
  const outboxEntries = useOutbox(user?.id, shopId) || []

  const products = rawProducts || []
  const batches = rawBatches || []
  const sales = rawSales || []
  const credits = rawCredits || []
  const supplierDues = rawSupplierDues || []
  const expenses = rawExpenses || []

  // Authoritative SQLite Backend State
  const outletId = getAuditedOutletId(shopId)
  const [backendSummary, setBackendSummary] = useState<DashboardSummaryResponse | null>(null)
  const [backendTrend, setBackendTrend] = useState<SalesTrendResponse | null>(null)
  const [backendReorders, setBackendReorders] = useState<ReorderRecommendationItem[] | null>(null)
  const [backendInventorySample, setBackendInventorySample] = useState<OutletInventoryItem[] | null>(null)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [summaryError, setSummaryError] = useState<string | null>(null)

  const fetchDashboardSummary = useCallback(async () => {
    if (!outletId) {
      setBackendSummary(null)
      setBackendTrend(null)
      setBackendReorders(null)
      setBackendInventorySample(null)
      setSummaryLoading(false)
      setSummaryError(null)
      return
    }
    setSummaryLoading(true)
    setSummaryError(null)
    try {
      const [summaryRes, trendRes, invRes, reorderRes] = await Promise.all([
        api.dashboardSummary(outletId),
        api.salesTrend(outletId, { days: 7 }).catch(() => null),
        api.outletInventory(outletId, { limit: 40 }).catch(() => null),
        api.getAuthToken()
          ? api.reorderRecommendations(outletId, { planning_days: 7, safety_stock_days: 3 }).catch(() => null)
          : Promise.resolve(null),
      ])
      setBackendSummary(summaryRes)
      setBackendTrend(trendRes)
      setBackendInventorySample(invRes?.items || null)
      setBackendReorders(reorderRes?.items || null)
      if (user?.id && isOnline && api.getAuthToken()) {
        hydrateOutletLedgerFromServer(user.id, outletId).catch(() => {})
      }
    } catch (err: any) {
      if (err?.status === 401) {
        invalidateSession('সেশন মেয়াদোত্তীর্ণ হয়েছে, অনুগ্রহ করে পুনরায় লগইন করুন।')
        return
      }
      console.warn('Dashboard summary backend fetch failed, using local fallback:', err)
      setSummaryError(err.message || 'Backend unreachable')
      setBackendSummary(null)
      setBackendTrend(null)
      setBackendInventorySample(null)
      setBackendReorders(null)
    } finally {
      setSummaryLoading(false)
    }
  }, [outletId, user?.id, isOnline, invalidateSession])

  useEffect(() => {
    fetchDashboardSummary()
  }, [fetchDashboardSummary])

  useEffect(() => {
    const onUpdated = () => fetchDashboardSummary()
    window.addEventListener('haalkhata:data-updated', onUpdated)
    return () => window.removeEventListener('haalkhata:data-updated', onUpdated)
  }, [fetchDashboardSummary])

  const dataSource: 'backend' | 'local' | 'loading' | 'error' = summaryLoading
    ? 'loading'
    : summaryError
    ? 'error'
    : backendSummary
    ? 'backend'
    : 'local'

  const timeOfDay = greetingTime()
  const greeting = (t.dashboard.greeting as any)[timeOfDay] || (lang === 'bn' ? 'শুভ দিন' : 'Welcome')
  const todayFormatted = format(new Date(), 'EEEE, d MMMM yyyy')
  const formatMoney = useCallback(
    (v: number) =>
      lang === 'bn'
        ? formatBengaliCurrency(Math.round(v))
        : `৳${Math.round(v).toLocaleString('en-US')}`,
    [lang]
  )

  // Hybrid ledger breakdowns (verified SQLite + user-scoped Dexie PENDING deltas)
  const creditHybrid = useMemo(
    () => computeHybridCreditBreakdown(credits, outboxEntries),
    [credits, outboxEntries]
  )
  const supplierHybrid = useMemo(
    () => computeHybridSupplierDueBreakdown(supplierDues, outboxEntries),
    [supplierDues, outboxEntries]
  )
  const expenseHybrid = useMemo(
    () => computeHybridExpenseBreakdown(expenses, outboxEntries),
    [expenses, outboxEntries]
  )

  const totalCreditUnpaid = useMemo(() => {
    if (backendSummary && backendSummary.customer_dues_total_bdt !== undefined) {
      return Math.max(0, Math.round(backendSummary.customer_dues_total_bdt + creditHybrid.pendingDeltaBdt))
    }
    return Math.round(creditHybrid.estimatedTotalBdt)
  }, [backendSummary, creditHybrid])

  const totalSupplierUnpaid = useMemo(() => {
    if (backendSummary && backendSummary.supplier_dues_total_bdt !== undefined) {
      return Math.max(0, Math.round(backendSummary.supplier_dues_total_bdt + supplierHybrid.pendingDeltaBdt))
    }
    return Math.round(supplierHybrid.estimatedTotalBdt)
  }, [backendSummary, supplierHybrid])

  // Expiry risk analysis for offline/local batches
  const batchesWithRisk = useMemo<BatchWithRisk[]>(() => {
    if (!products.length || !batches.length) return []
    const prodMap = new Map(products.map((p) => [p.id, p]))
    return batches.map((b) => {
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
      const normalizedBatch = {
        ...b,
        currentQuantity: b.quantity ?? (b as any).currentQuantity ?? 0,
      }
      return calculateBatchRisk({ batch: normalizedBatch as any, product: p, recentSales: prodSales })
    })
  }, [products, batches, sales])

  const expiryStats = useMemo(() => calcExpiryStats(batchesWithRisk), [batchesWithRisk])

  const lowStockProducts = useMemo(() => {
    return products.filter((p) => {
      const pBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
      const totalStock = pBatches.reduce((acc, b) => acc + (b.quantity ?? (b as any).currentQuantity ?? 0), 0)
      return totalStock > 0 && totalStock <= 15
    })
  }, [products, batches])

  const { salesTotal: localSalesTotal, transactionCount: localTransactionCount } = useMemo(() => {
    const now = new Date()
    const todayStr = format(now, 'yyyy-MM-dd')
    const weekStart = startOfWeek(now, { weekStartsOn: 6 })
    const monthStart = startOfMonth(now)
    let filtered = sales
    if (periodTab === 'today') filtered = sales.filter((s) => s.soldAt && s.soldAt.startsWith(todayStr))
    else if (periodTab === 'week') filtered = sales.filter((s) => s.soldAt && new Date(s.soldAt) >= weekStart)
    else filtered = sales.filter((s) => s.soldAt && new Date(s.soldAt) >= monthStart)

    const total = filtered.reduce((sum, s: any) => {
      const itemTotal = Number(s.totalAmount ?? s.totalPrice ?? (s.quantity * (s.pricePerUnit ?? s.unitPrice ?? 0))) || 0
      return sum + itemTotal
    }, 0)

    return { salesTotal: total, transactionCount: filtered.length }
  }, [sales, periodTab])

  const salesTotal = useMemo(() => {
    if (backendSummary) {
      if (periodTab === 'today') return Math.round(backendSummary.today_sales_revenue_bdt ?? 0)
      if (periodTab === 'week' && backendTrend) return Math.round(backendTrend.total_revenue_bdt)
      if (periodTab === 'week') {
        return Math.round((backendSummary.sales_revenue_bdt / Math.max(backendSummary.reporting_period?.days || 30, 1)) * 7)
      }
      return Math.round(backendSummary.sales_revenue_bdt)
    }
    return localSalesTotal
  }, [backendSummary, backendTrend, periodTab, localSalesTotal])

  const transactionCount = useMemo(() => {
    if (backendSummary) {
      if (periodTab === 'today') return backendSummary.today_transactions_count ?? 0
      if (periodTab === 'week' && backendTrend) return backendTrend.total_transactions
      if (periodTab === 'week') {
        return Math.round((backendSummary.sales_transactions_count / Math.max(backendSummary.reporting_period?.days || 30, 1)) * 7)
      }
      return backendSummary.sales_transactions_count
    }
    return localTransactionCount
  }, [backendSummary, backendTrend, periodTab, localTransactionCount])

  const displayedLowStockCount = backendSummary
    ? backendSummary.low_stock_products_count
    : lowStockProducts.length

  const displayedExpiringBatches = backendSummary
    ? backendSummary.batches_expiring_7d
    : expiryStats.highRiskBatches

  const displayedExpenses = useMemo(() => {
    if (backendSummary && backendSummary.expenses_period_bdt !== undefined) {
      const base =
        periodTab === 'month'
          ? backendSummary.expenses_period_bdt
          : periodTab === 'week'
          ? (backendSummary.expenses_period_bdt / Math.max(backendSummary.reporting_period?.days || 30, 1)) * 7
          : backendSummary.expenses_period_bdt / Math.max(backendSummary.reporting_period?.days || 30, 1)
      return Math.max(0, Math.round(base + expenseHybrid.pendingDeltaBdt))
    }
    const now = new Date()
    const todayStr = format(now, 'yyyy-MM-dd')
    const weekStart = startOfWeek(now, { weekStartsOn: 6 })
    const monthStart = startOfMonth(now)
    return Math.round(
      expenses
        .filter((e) => {
          if (e.deleted) return false
          if (periodTab === 'today') return e.date === todayStr
          if (periodTab === 'week') return new Date(e.date) >= weekStart
          return new Date(e.date) >= monthStart
        })
        .reduce((acc, e) => acc + Number(e.amount || 0), 0)
    )
  }, [backendSummary, expenses, expenseHybrid.pendingDeltaBdt, periodTab])

  const displayedCashReceived = useMemo(() => {
    if (backendSummary && backendSummary.cash_sales_bdt !== undefined) {
      if (periodTab === 'month') return Math.round(backendSummary.cash_sales_bdt)
      const ratio = backendSummary.sales_revenue_bdt > 0
        ? backendSummary.cash_sales_bdt / backendSummary.sales_revenue_bdt
        : 0
      return Math.round(salesTotal * ratio)
    }
    const now = new Date()
    const todayStr = format(now, 'yyyy-MM-dd')
    const weekStart = startOfWeek(now, { weekStartsOn: 6 })
    const monthStart = startOfMonth(now)
    return Math.round(
      sales
        .filter((s) => {
          if (s.deleted) return false
          const pm = (s.paymentMethod || '').toLowerCase()
          if (pm && pm !== 'cash' && pm !== 'bkash' && pm !== 'nagad' && pm !== 'mobile') return false
          if (periodTab === 'today') return s.soldAt?.startsWith(todayStr)
          if (periodTab === 'week') return s.soldAt && new Date(s.soldAt) >= weekStart
          return s.soldAt && new Date(s.soldAt) >= monthStart
        })
        .reduce((sum, s: any) => sum + Number(s.totalAmount ?? s.totalPrice ?? s.quantity * (s.pricePerUnit ?? s.unitPrice ?? 0)), 0)
    )
  }, [backendSummary, periodTab, salesTotal, sales])

  const displayedGrossProfit = useMemo(() => {
    if (backendSummary && backendSummary.gross_profit_bdt !== undefined) {
      if (periodTab === 'month') return Math.round(backendSummary.gross_profit_bdt) - displayedExpenses
      const marginRatio = backendSummary.sales_revenue_bdt > 0
        ? backendSummary.gross_profit_bdt / backendSummary.sales_revenue_bdt
        : 0
      return Math.round(salesTotal * marginRatio) - displayedExpenses
    }
    const prodMap = new Map(products.map((p) => [p.id, p]))
    const localMargin = sales.reduce((sum, s: any) => {
      if (s.deleted) return sum
      const prod = prodMap.get(s.productId)
      if (!prod || !prod.costPrice) return sum
      const rev = Number(s.totalAmount ?? s.totalPrice ?? s.quantity * (s.pricePerUnit ?? 0))
      return sum + (rev - prod.costPrice * (s.quantity || 0))
    }, 0)
    return Math.round(localMargin) - displayedExpenses
  }, [backendSummary, periodTab, salesTotal, displayedExpenses, products, sales])

  const totalProductsCount = backendSummary
    ? backendSummary.total_registered_products ?? backendInventorySample?.length ?? products.length
    : products.length

  const periodRevenueHeadline = backendSummary
    ? Math.round(backendSummary.sales_revenue_bdt ?? 0)
    : salesTotal

  const periodGrossProfitHeadline = backendSummary
    ? Math.round((backendSummary.gross_profit_bdt ?? 0) - Math.max(0, Math.round((backendSummary.expenses_period_bdt ?? 0) + expenseHybrid.pendingDeltaBdt)))
    : displayedGrossProfit

  const revenueMarginPct =
    periodRevenueHeadline > 0
      ? Math.max(0, Math.round((periodGrossProfitHeadline / periodRevenueHeadline) * 100))
      : 0

  // 7-day trend chart data
  const salesChartData = useMemo(() => {
    if (backendTrend && backendTrend.trend && backendTrend.trend.length > 0) {
      return backendTrend.trend.map((pt) => {
        let label = pt.date
        try {
          label = format(new Date(pt.date + 'T00:00:00'), 'dd MMM')
        } catch {
          label = pt.date
        }
        return { date: label, total: Math.round(pt.revenue_bdt), transactions: pt.transaction_count }
      })
    }
    return Array.from({ length: 7 }, (_, i) => {
      const d = subDays(new Date(), 6 - i)
      const dayStr = format(d, 'yyyy-MM-dd')
      const label = format(d, 'dd MMM')
      const daySales = sales.filter((s) => s.soldAt && s.soldAt.startsWith(dayStr) && !s.deleted)
      const total = daySales.reduce((sum, s: any) => sum + Number(s.totalAmount ?? s.totalPrice ?? (s.quantity * (s.pricePerUnit ?? s.unitPrice ?? 0))), 0)
      return { date: label, total: Math.round(total), transactions: daySales.length }
    })
  }, [backendTrend, sales])

  // Category Donut distribution (real inventory value or quantity by category)
  const categoryChartData = useMemo(() => {
    const map = new Map<string, number>()
    if (backendInventorySample && backendInventorySample.length > 0) {
      for (const item of backendInventorySample) {
        if (item.available_quantity <= 0) continue
        const estVal = item.available_quantity * (item.selling_price_bdt || item.purchase_cost_bdt || 1)
        const key = item.category || 'other'
        map.set(key, (map.get(key) || 0) + estVal)
      }
    } else {
      for (const p of products) {
        const qty = batches
          .filter((b) => b.productId === p.id && !b.deleted)
          .reduce((sum, b) => sum + (b.quantity ?? (b as any).currentQuantity ?? 0), 0)
        if (qty <= 0) continue
        const estVal = qty * (p.sellingPrice || p.costPrice || 1)
        map.set(p.category || 'other', (map.get(p.category || 'other') || 0) + estVal)
      }
    }

    return Array.from(map.entries())
      .map(([key, value], idx) => ({
        key,
        name: t.categories[key as keyof typeof t.categories] || key,
        value: Math.round(value),
        color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6)
  }, [backendInventorySample, products, batches, t])

  // Key items for StockBar card
  const stapleStock = useMemo(() => {
    if (backendInventorySample && backendInventorySample.length > 0) {
      return backendInventorySample.slice(0, 4).map((item) => ({
        name: lang === 'bn' ? (item.product_name_bn || item.product_name) : item.product_name,
        category: item.category,
        current: item.available_quantity,
        max: Math.max(item.maximum_stock_level || 50, item.available_quantity, 10),
        threshold: item.reorder_point || 5,
        unit: item.unit,
      }))
    }
    return products.slice(0, 4).map((p) => {
      const current = batches
        .filter((b) => b.productId === p.id && !b.deleted)
        .reduce((sum, b) => sum + (b.quantity ?? (b as any).currentQuantity ?? 0), 0)
      return {
        name: getProductName(p, lang),
        category: p.category,
        current,
        max: Math.max(50, current, 10),
        threshold: p.lowStockThreshold || 5,
        unit: p.unit,
      }
    })
  }, [backendInventorySample, products, batches, lang])

  const completedTasksCount = useMemo(() => {
    let count = 0
    if (displayedExpiringBatches === 0) count++
    if (displayedLowStockCount === 0) count++
    if (totalCreditUnpaid < 5000) count++
    return count
  }, [displayedExpiringBatches, displayedLowStockCount, totalCreditUnpaid])

  const handleListenTasks = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      const text = `আজকের ৩টি জরুরি কাজ: প্রথমত, মেয়াদোত্তীর্ণ পণ্যে দ্রুত ছাড় দিন। দ্বিতীয়ত, কম মজুদের পণ্য ক্রয় অর্ডার করুন। তৃতীয়ত, বাকির খাতা পরীক্ষা করে টাকা সংগ্রহ করুন।`
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = 'bn-BD'
      utterance.rate = 0.95
      window.speechSynthesis.speak(utterance)
    }
  }

  const hasSpeechSupport = typeof window !== 'undefined' && 'speechSynthesis' in window
  const upcomingFestival = useMemo(() => getUpcomingFestivals(90)[0] || null, [])
  const pendingOutboxCount = outboxEntries.filter((e) => e.status === 'PENDING' || !e.status).length

  if (summaryLoading && !backendSummary && products.length === 0) {
    return <DashboardSkeleton />
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* 1. Editorial Hero Header */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-hk-muted">
            <span className="px-2.5 py-0.5 rounded-full bg-hk-primary/15 border border-hk-primary/30 font-semibold text-hk-text">
              {lang === 'bn'
                ? currentShop?.name || 'হালখাতা দোকান'
                : currentShop?.nameEn || currentShop?.name || 'Haalkhata Shop'}
            </span>
            <DemoBadge
              source={dataSource}
              outletId={outletId}
              error={summaryError}
              onRetry={fetchDashboardSummary}
            />
            {pendingOutboxCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-400/50">
                ⏳ {toBengaliDigits(pendingOutboxCount)}টি পেন্ডিং সিঙ্ক
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text leading-tight">
            {greeting}, {user?.fullName || (lang === 'bn' ? 'দোকানদার' : 'Shop Owner')}
          </h1>

          <p className="text-xs sm:text-sm text-hk-muted flex items-center gap-2 flex-wrap">
            <span>{todayFormatted}</span>
            {(currentShop?.location || backendSummary?.outlet_name) && (
              <>
                <span>•</span>
                <span>{currentShop?.location || backendSummary?.outlet_name}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
          {shops.length > 1 && (
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-full bg-hk-surface2 border border-hk-border">
              {shops.map((s) => {
                const active = s.id === currentShop?.id
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setCurrentShop(s)}
                    className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold transition-all ${
                      active
                        ? 'bg-hk-primary text-hk-primaryText shadow-hk-sm'
                        : 'text-hk-muted hover:text-hk-text'
                    }`}
                  >
                    {lang === 'bn' ? s.name : s.nameEn || s.name}
                  </button>
                )
              })}
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            onClick={() => setQuickSaleOpen(true)}
            className="min-h-[52px] px-6 text-base font-bold shadow-hk-md"
          >
            <ShoppingCart className="w-5 h-5 shrink-0" />
            <span>{lang === 'bn' ? 'বিক্রি ও পিওএস' : 'Open POS / Sale'}</span>
          </Button>

          <Button
            variant="glass"
            size="lg"
            onClick={() => setVoiceModalOpen(true)}
            className="min-h-[52px] px-5 text-sm font-bold"
          >
            <Mic className="w-4 h-4 text-hk-primary shrink-0" />
            <span>{lang === 'bn' ? 'ভয়েস খাতা' : 'Voice Ledger'}</span>
          </Button>

          <Button
            variant="glass"
            size="lg"
            onClick={() => navigate('/assistant')}
            className="min-h-[52px] px-5 text-sm font-bold border-2 border-[#39865A]/40 dark:border-[#6AD091]/40 bg-[#F3F8F5] dark:bg-[#1E2B24]"
          >
            <span className="w-7 h-7 rounded-full bg-[#39865A] dark:bg-[#6AD091] text-[#FFFDF8] dark:text-[#1B1B1B] inline-flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </span>
            <span>{lang === 'bn' ? 'এআই সহকারী' : 'AI Copilot'}</span>
          </Button>
        </div>
      </section>

      {/* 2. High-Contrast Summary Banner for Total Revenue & Estimated Gross Profit */}
      <section className="rounded-hk-xl bg-[#382719] text-[#FAF7EF] dark:bg-[#262626] dark:text-[#F5F2EB] border border-[#D9AD35]/40 dark:border-[#E6B84C]/40 p-5 sm:p-6 shadow-hk-md">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#D9AD35]/20 border border-[#D9AD35]/40 dark:bg-[#E6B84C]/18 dark:border-[#E6B84C]/40 inline-flex items-center justify-center shrink-0">
              <TrendingUp className="w-6 h-6 text-[#DDB33D] dark:text-[#E6B84C]" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D6C7B3] dark:text-[#B3ACA1]">
                {backendSummary
                  ? lang === 'bn'
                    ? `মোট আয় (${toBengaliDigits(backendSummary.reporting_period.days)} দিন)`
                    : `Total Revenue (${backendSummary.reporting_period.days}d)`
                  : lang === 'bn'
                  ? 'মোট আয়'
                  : 'Total Revenue'}
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-[#FFFDF8] dark:text-[#F5F2EB] mt-0.5">
                <CountUp value={periodRevenueHeadline} formatter={formatMoney} />
              </p>
            </div>
          </div>

          <div className="hidden lg:block lg:col-span-1 h-12 w-px bg-[#FAF7EF]/15 mx-auto" />

          <div className="lg:col-span-4 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#65B984]/20 border border-[#65B984]/40 dark:bg-[#6AD091]/18 dark:border-[#6AD091]/40 inline-flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6 text-[#65B984] dark:text-[#6AD091]" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D6C7B3] dark:text-[#B3ACA1]">
                {lang === 'bn' ? 'আনুমানিক নিট মুনাফা' : 'Est. Gross Profit'}
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-[#7CE0A1] dark:text-[#6AD091] mt-0.5">
                <CountUp value={periodGrossProfitHeadline} formatter={formatMoney} />
              </p>
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-2 flex lg:justify-end">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FAF7EF]/10 border border-[#FAF7EF]/15 text-xs font-semibold text-[#FAF7EF]">
              <span className="w-2 h-2 rounded-full bg-[#65B984]" />
              {periodRevenueHeadline > 0
                ? `${lang === 'bn' ? toBengaliDigits(revenueMarginPct) : revenueMarginPct}% ${
                    lang === 'bn' ? 'মার্জিন' : 'margin'
                  }`
                : lang === 'bn'
                ? 'সক্রিয় হিসাব'
                : 'Active Ledger'}
            </span>
          </div>
        </div>
      </section>

      {/* 3. Period Filter Pills + Ledger Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-full bg-hk-surface border border-hk-border shadow-hk-sm">
          {(
            [
              { id: 'today', label: lang === 'bn' ? 'আজ' : 'Today' },
              { id: 'week', label: lang === 'bn' ? 'এই সপ্তাহ' : 'This Week' },
              { id: 'month', label: lang === 'bn' ? 'এই মাস' : 'This Month' },
            ] as const
          ).map((tab) => {
            const active = periodTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodTab(tab.id)}
                className={`min-h-[38px] px-4 rounded-full text-xs font-bold transition-colors ${
                  active
                    ? 'bg-hk-primary text-hk-primaryText shadow-hk-sm'
                    : 'text-hk-muted hover:text-hk-text'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-hk-muted">
          <span className="px-3 py-1.5 rounded-full bg-hk-surface border border-hk-border font-semibold text-hk-text">
            {lang === 'bn'
              ? `লেনদেন: ${toBengaliDigits(transactionCount)} টি`
              : `Transactions: ${transactionCount}`}
          </span>
          <span className="px-3 py-1.5 rounded-full bg-hk-surface border border-hk-border font-semibold text-hk-text">
            {lang === 'bn' ? 'নগদ জমা:' : 'Cash:'}{' '}
            <strong className="text-hk-success">{formatMoney(displayedCashReceived)}</strong>
          </span>
          <span className="px-3 py-1.5 rounded-full bg-hk-surface border border-hk-border font-semibold text-hk-text">
            {lang === 'bn' ? 'খরচ:' : 'Expenses:'}{' '}
            <strong className="text-hk-warning">{formatMoney(displayedExpenses)}</strong>
          </span>
        </div>
      </div>

      {/* 4. Editorial KPI Bento Row */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-5 rounded-hk-xl bg-[#FFF8E8] dark:bg-[#2A261E] border border-hk-primary/50 p-6 shadow-hk-md flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-hk-text">
              {periodTab === 'today'
                ? lang === 'bn'
                  ? 'আজকের বিক্রি'
                  : "Today's Sales"
                : periodTab === 'week'
                ? lang === 'bn'
                  ? 'সাপ্তাহিক বিক্রি'
                  : 'Weekly Sales'
                : lang === 'bn'
                ? 'মাসিক বিক্রি'
                : 'Monthly Sales'}
            </span>
            <span className="w-11 h-11 rounded-2xl bg-hk-primary/20 border border-hk-primary/40 inline-flex items-center justify-center text-hk-primary">
              <TrendingUp className="w-5 h-5" />
            </span>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-bold text-hk-text tracking-tight">
              <CountUp value={salesTotal} formatter={formatMoney} />
            </p>
            <p className="mt-2 text-xs font-medium text-hk-muted">
              {lang === 'bn'
                ? `নগদ প্রাপ্তি ${formatMoney(displayedCashReceived)} • লাভ ${formatMoney(displayedGrossProfit)}`
                : `Cash ${formatMoney(displayedCashReceived)} • Est. Profit ${formatMoney(displayedGrossProfit)}`}
            </p>
          </div>
        </div>

        <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link
            to="/credit"
            className="text-left rounded-hk-xl bg-[#F2F7F4] dark:bg-[#1E2B23] border border-hk-success/35 hover:border-hk-success p-5 shadow-hk-sm flex flex-col justify-between transition-colors"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold text-hk-text">
                {lang === 'bn' ? 'মোট বাকি পাওনা' : 'Customer Credit'}
              </span>
              <span className="w-9 h-9 rounded-xl bg-hk-success/15 inline-flex items-center justify-center text-hk-success">
                <CreditCard className="w-4 h-4" />
              </span>
            </div>
            <p className="text-xl font-bold text-hk-text mt-3">
              <CountUp value={totalCreditUnpaid} formatter={formatMoney} />
            </p>
            <span className="text-xs font-medium text-hk-success mt-2 inline-flex items-center gap-1">
              <span>
                {totalSupplierUnpaid > 0
                  ? `${lang === 'bn' ? 'দেনা' : 'Supplier'}: ${formatMoney(totalSupplierUnpaid)}`
                  : lang === 'bn'
                  ? 'বাকির খাতা'
                  : 'Open Ledger'}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </Link>

          <Link
            to="/inventory"
            className="text-left rounded-hk-xl bg-[#FCF5E6] dark:bg-[#2B251C] border border-hk-warning/45 hover:border-hk-warning p-5 shadow-hk-sm flex flex-col justify-between transition-colors"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold text-hk-text">
                {t.dashboard.lowStock}
              </span>
              <span className="w-9 h-9 rounded-xl bg-hk-warning/15 inline-flex items-center justify-center text-hk-warning">
                <AlertTriangle className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-hk-warning mt-3">
              {formatNum(displayedLowStockCount)}
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-hk-text mt-2">
              <span>
                {formatNum(totalProductsCount)} {lang === 'bn' ? 'টি পণ্য' : 'SKUs'}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </Link>

          <Link
            to="/expiry"
            className="text-left rounded-hk-xl bg-[#FDF1F0] dark:bg-[#2E2020] border border-hk-danger/40 hover:border-hk-danger p-5 shadow-hk-sm flex flex-col justify-between transition-colors"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold text-hk-text">
                {t.dashboard.expiringSoon}
              </span>
              <span className="w-9 h-9 rounded-xl bg-hk-danger/15 inline-flex items-center justify-center text-hk-danger">
                <CalendarClock className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-hk-danger mt-3">
              {formatNum(displayedExpiringBatches)}
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-hk-text mt-2">
              <span>{lang === 'bn' ? 'মেয়াদ পরীক্ষা' : 'Check Expiry'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </Link>
        </div>
      </section>

      {/* 5. Main Analytics Charts Row (7-day Sales Area + Category Value Donut) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-hk-text">
              {lang === 'bn' ? 'সাপ্তাহিক ৭ দিনের বিক্রয় প্রবাহ' : 'Weekly Sales Trend'}
            </h2>
            <Link to="/reports" className="text-xs font-bold text-hk-primary hover:underline">
              {lang === 'bn' ? 'সব রিপোর্ট →' : 'Full Reports →'}
            </Link>
          </div>
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="hkDashSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D9AD35" stopOpacity={0.55} />
                    <stop offset="95%" stopColor="#D9AD35" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="date" stroke="var(--text-secondary)" fontSize={12} />
                <YAxis stroke="var(--text-secondary)" fontSize={11} />
                <Tooltip
                  formatter={(v: number) => [formatMoney(v), lang === 'bn' ? 'বিক্রয়' : 'Sales']}
                  itemStyle={{ color: 'var(--text-primary)' }}
                  labelStyle={{ color: 'var(--text-primary)', fontWeight: 'bold' }}
                  contentStyle={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border)',
                    borderRadius: '14px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  name={lang === 'bn' ? 'বিক্রয়' : 'Sales'}
                  stroke="#D9AD35"
                  strokeWidth={2.5}
                  fill="url(#hkDashSales)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col">
          <h2 className="text-lg font-bold text-hk-text mb-3">
            {lang === 'bn' ? 'ক্যাটাগরি অনুযায়ী মজুদ মূল্য' : 'Inventory Value by Category'}
          </h2>
          {categoryChartData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-sm text-hk-muted py-12">
              <Package className="w-8 h-8 mb-2 opacity-50" />
              <span>{t.common.noData}</span>
            </div>
          ) : (
            <>
              <div className="w-full h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {categoryChartData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number) => formatMoney(val)}
                      itemStyle={{ color: 'var(--text-primary)' }}
                      contentStyle={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--border)',
                        borderRadius: '14px',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {categoryChartData.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-hk-surface2/60"
                  >
                    <span className="flex items-center gap-1.5 truncate text-hk-text">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-semibold text-hk-muted shrink-0">
                      {formatMoney(item.value)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 6. Daily 3 Key Tasks + Quick Shortcut Row */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <ProgressRing completed={completedTasksCount} total={3} />
            <div>
              <h2 className="font-bold text-base text-hk-text">
                {lang === 'bn' ? 'আজকের ৩টি গুরুত্বপূর্ণ কাজ' : "Today's 3 Priority Actions"}
              </h2>
              <p className="text-xs text-hk-muted">
                {lang === 'bn'
                  ? 'দৈনিক ক্ষতি রোধ ও মুনাফা বাড়ানোর করণীয়'
                  : 'Daily checks to prevent wastage and protect margin'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {hasSpeechSupport && (
              <button
                type="button"
                onClick={handleListenTasks}
                className="min-h-[40px] py-2 px-3.5 rounded-full bg-hk-primary text-hk-primaryText text-xs font-bold flex items-center gap-1.5 shadow-hk-sm hover:bg-hk-primaryHover transition-colors"
              >
                <Volume2 className="w-4 h-4" />
                <span>▶ {lang === 'bn' ? 'শুনুন' : 'Listen'}</span>
              </button>
            )}
            <Link
              to="/purchase"
              className="min-h-[40px] py-2 px-3.5 rounded-full bg-hk-surface2 border border-hk-border text-xs font-bold text-hk-text hover:border-hk-primary inline-flex items-center gap-1.5"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-hk-primary" />
              <span>{lang === 'bn' ? 'মাল ও ডিস্ট্রিবিউটর' : 'Purchase'}</span>
            </Link>
            <Link
              to="/network"
              className="min-h-[40px] py-2 px-3.5 rounded-full bg-hk-surface2 border border-hk-border text-xs font-bold text-hk-text hover:border-hk-primary inline-flex items-center gap-1.5"
            >
              <Store className="w-3.5 h-3.5 text-hk-primary" />
              <span>{lang === 'bn' ? 'দোকান নেটওয়ার্ক' : 'Shop Network'}</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Link
            to="/expiry"
            className="p-3.5 rounded-hk-md bg-red-50/75 dark:bg-red-950/35 border border-red-200/80 dark:border-red-900/50 hover:border-red-400 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-xl bg-red-500 text-white flex items-center justify-center font-bold shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-red-900 dark:text-red-200">
                ১. মেয়াদি পণ্যে ছাড় দিন
              </div>
              <div className="text-[11px] text-red-800/85 dark:text-red-300/85 mt-0.5">
                {displayedExpiringBatches > 0
                  ? `${toBengaliDigits(displayedExpiringBatches)} টি পণ্যে ছাড় বা সরানো দরকার`
                  : 'সব পণ্যের মেয়াদ নিরাপদ আছে'}
              </div>
            </div>
          </Link>

          <Link
            to="/purchase"
            className="p-3.5 rounded-hk-md bg-blue-50/75 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-900/50 hover:border-blue-400 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold shrink-0">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-blue-950 dark:text-blue-200">
                ২. কম মজুদের পণ্য তুলুন
              </div>
              <div className="text-[11px] text-blue-800/85 dark:text-blue-300/85 mt-0.5">
                {displayedLowStockCount > 0
                  ? `${toBengaliDigits(displayedLowStockCount)} টি পণ্যের স্টক কম`
                  : 'পর্যাপ্ত মজুদ আছে'}
              </div>
            </div>
          </Link>

          <Link
            to="/credit"
            className="p-3.5 rounded-hk-md bg-emerald-50/75 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-900/50 hover:border-emerald-400 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
              <Tag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                ৩. বাকির খাতা চেক করুন
              </div>
              <div className="text-[11px] text-emerald-800/85 dark:text-emerald-300/85 mt-0.5">
                মোট {formatMoney(totalCreditUnpaid)} পাওনা বাকি
              </div>
            </div>
          </Link>
        </div>

        {upcomingFestival && (
          <div className="p-4 rounded-hk-lg border border-hk-primary/35 bg-hk-primary/10 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-hk-primary/20 text-hk-primary flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-hk-primary uppercase">
                  {lang === 'bn' ? 'আসন্ন উৎসবের বাড়তি চাহিদা' : 'Upcoming Festival Demand'}
                </div>
                <div className="text-sm font-bold text-hk-text">
                  {lang === 'bn' ? upcomingFestival.nameBn || upcomingFestival.name : upcomingFestival.name}
                  <span className="ml-2 text-xs font-normal text-hk-muted">
                    ({toBengaliDigits(upcomingFestival.daysUntil)} দিন বাকি)
                  </span>
                </div>
              </div>
            </div>
            <Link
              to="/festivals"
              className="min-h-[40px] py-2 px-4 rounded-full text-xs font-bold bg-hk-primary hover:bg-hk-primaryHover text-hk-primaryText shadow-hk-sm inline-flex items-center"
            >
              {lang === 'bn' ? 'উৎসব পরিকল্পনা →' : 'Festival Plan →'}
            </Link>
          </div>
        )}
      </section>

      {/* 7. Key Stock Levels + Live Top-Selling & ML Reorder Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-hk-text flex items-center gap-2">
              <Package className="w-4 h-4 text-hk-primary" />
              <span>{lang === 'bn' ? 'প্রধান পণ্যের মজুদ' : 'Key Stock Levels'}</span>
            </h2>
            <Link to="/inventory" className="text-xs font-bold text-hk-primary hover:underline">
              {lang === 'bn' ? 'ইনভেন্টরি →' : 'Inventory →'}
            </Link>
          </div>
          {stapleStock.length === 0 ? (
            <p className="text-xs text-hk-muted py-6 text-center">{t.common.noData}</p>
          ) : (
            <div className="space-y-3">
              {stapleStock.map((item, idx) => (
                <div key={idx} className="p-3 rounded-hk-md bg-hk-surface2/60 border border-hk-border/80">
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <ProductIcon name={item.name} category={item.category} size={26} />
                    <span className="text-xs font-bold text-hk-text truncate">{item.name}</span>
                  </div>
                  <StockBar
                    current={item.current}
                    max={item.max}
                    threshold={item.threshold || 15}
                    unit={item.unit}
                    showNumbers
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-hk-text flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-hk-primary" />
              <span>
                {backendSummary?.top_selling_products?.length
                  ? lang === 'bn'
                    ? 'সর্বোচ্চ বিক্রিত পণ্য (লাইভ লেজার)'
                    : 'Top-Selling Products (Live Ledger)'
                  : lang === 'bn'
                  ? 'এআই রিঅর্ডার পরামর্শ'
                  : 'Reorder Insights'}
              </span>
            </h2>
            <Link to="/purchase" className="text-xs font-bold text-hk-primary hover:underline">
              {lang === 'bn' ? 'ক্রয় পরামর্শ →' : 'Reorder →'}
            </Link>
          </div>

          {backendSummary?.top_selling_products && backendSummary.top_selling_products.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-hk-muted border-b border-hk-border">
                  <tr>
                    <th className="py-2 pr-4">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                    <th className="py-2 px-4 text-right">{lang === 'bn' ? 'পরিমাণ' : 'Sold Qty'}</th>
                    <th className="py-2 pl-4 text-right">{lang === 'bn' ? 'আয়' : 'Revenue'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hk-border/60">
                  {backendSummary.top_selling_products.slice(0, 5).map((tp) => (
                    <tr key={tp.product_id}>
                      <td className="py-2.5 pr-4 font-semibold text-hk-text">
                        {lang === 'bn' ? tp.product_name_bn || tp.product_name : tp.product_name}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs text-hk-muted">
                        {formatNum(tp.quantity_sold)}
                      </td>
                      <td className="py-2.5 pl-4 text-right font-bold text-hk-primary">
                        {formatMoney(tp.revenue_bdt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-hk-muted py-6 text-center">{t.common.noData}</p>
          )}

          {backendReorders && backendReorders.some((r) => r.needs_reorder) && (
            <div className="pt-3 border-t border-hk-border grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {backendReorders
                .filter((r) => r.needs_reorder)
                .slice(0, 2)
                .map((rec) => (
                  <div
                    key={rec.product_id}
                    className="p-3 rounded-hk-md bg-hk-surface2/60 border border-hk-border flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-hk-text truncate">
                        {lang === 'bn' ? rec.product_name_bn || rec.product_name : rec.product_name}
                      </p>
                      <p className="text-[11px] text-hk-muted">
                        {lang === 'bn' ? 'মজুদ' : 'Stock'}: {formatNum(rec.current_stock)} {rec.unit}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-hk-primary text-hk-primaryText font-bold shrink-0">
                      +{formatNum(rec.suggested_reorder_qty)}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      </section>

      {backendSummary?.available_inventory_by_unit &&
        Object.keys(backendSummary.available_inventory_by_unit).length > 0 && (
          <div className="rounded-hk-xl bg-hk-surface border border-hk-border px-5 py-3.5 shadow-hk-sm flex items-center justify-between flex-wrap gap-2 text-xs">
            <span className="flex items-center gap-2 font-bold text-hk-text">
              <Layers className="w-4 h-4 text-hk-primary" />
              <span>{lang === 'bn' ? 'একক অনুযায়ী মজুদ:' : 'Stock by Unit:'}</span>
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              {Object.entries(backendSummary.available_inventory_by_unit).map(([unit, qty]) => (
                <span
                  key={unit}
                  className="px-2.5 py-1 rounded-full bg-hk-surface2 border border-hk-border text-hk-text font-semibold"
                >
                  {unit}: {toBengaliDigits(qty)}
                </span>
              ))}
            </div>
          </div>
        )}

      {/* Quick Cashier Sale Modal / Bottom Drawer */}
      <QuickSaleModal isOpen={quickSaleOpen} onClose={() => setQuickSaleOpen(false)} />

      {/* AI Voice Bookkeeping Modal */}
      <VoiceBookkeepingModal isOpen={voiceModalOpen} onClose={() => setVoiceModalOpen(false)} />
    </div>
  )
}
