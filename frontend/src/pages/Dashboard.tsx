// Dashboard page: overview, key metrics, urgent actions, and quick insights
import { useMemo, useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  Package,
  AlertTriangle,
  Clock,
  TrendingUp,
  TrendingDown,
  ShoppingBag,
  ArrowRight,
  CheckCircle2,
  Calendar,
  ShoppingCart,
  Tag,
  CreditCard,
  Volume2,
  Sparkles,
  Server,
  Layers,
  Store,
  Mic,
  DollarSign,
  Wallet,
} from 'lucide-react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts'
import { format, subDays, startOfWeek, startOfMonth } from 'date-fns'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/providers/ThemeProvider'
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
import { calcPurchaseSuggestion } from '@/engines/purchase'
import { getUpcomingFestivals } from '@/engines/festival'
import { Card, Badge, SoftIcon, ProductIcon, DemoBadge } from '@/components/ui'
import { greetingTime, getRiskBadgeColor, getProductName } from '@/lib/utils'
import { TimeScene, SpringTabs, type TabItem, AnimatedNumber, Sparkline, StockBar, ProgressRing } from '@/components/motion'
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

export default function Dashboard() {
  const { t, lang, formatNum } = useLang()
  const { user, invalidateSession } = useAuth()
  const { isDark } = useTheme()
  const { currentShop } = useShopContext()
  const isOnline = useOnlineStatus()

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

  // Backend Integration State (Stage 4.9 + Phase 2 Authoritative SQLite Sync)
  const outletId = getAuditedOutletId(shopId)
  const isBackendAuth = Boolean(outletId && api.getAuthToken())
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
        api.outletInventory(outletId, { limit: 12 }).catch(() => null),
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

  // Real-time ticking clock for dashboard scenario
  const [liveClock, setLiveClock] = useState(() => {
    return new Date().toLocaleTimeString(lang === 'bn' ? 'bn-BD' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
  })

  useEffect(() => {
    const timer = setInterval(() => {
      setLiveClock(
        new Date().toLocaleTimeString(lang === 'bn' ? 'bn-BD' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        })
      )
    }, 1000)
    return () => clearInterval(timer)
  }, [lang])

  // Greeting
  const timeOfDay = greetingTime()
  const greeting = (t.dashboard.greeting as any)[timeOfDay] || (lang === 'bn' ? 'শুভ দিন' : 'Welcome')
  const todayFormatted = format(new Date(), 'EEEE, d MMMM yyyy')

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

  // Total Unpaid Credit (verified backend ledger + pending local delta)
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

  // Expiry risk analysis for all batches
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

  // Low stock products
  const lowStockProducts = useMemo(() => {
    return products.filter((p) => {
      const pBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
      const totalStock = pBatches.reduce((acc, b) => acc + (b.quantity ?? (b as any).currentQuantity ?? 0), 0)
      return totalStock > 0 && totalStock <= 15
    })
  }, [products, batches])

  // Sales totals by selected SpringTab (today / week / month)
  const { salesTotal: localSalesTotal, transactionCount: localTransactionCount } = useMemo(() => {
    const now = new Date()
    const todayStr = format(now, 'yyyy-MM-dd')
    const weekStart = startOfWeek(now, { weekStartsOn: 6 }) // Saturday in BD
    const monthStart = startOfMonth(now)

    let filtered = sales

    if (periodTab === 'today') {
      filtered = sales.filter((s) => s.soldAt && s.soldAt.startsWith(todayStr))
    } else if (periodTab === 'week') {
      filtered = sales.filter((s) => s.soldAt && new Date(s.soldAt) >= weekStart)
    } else {
      filtered = sales.filter((s) => s.soldAt && new Date(s.soldAt) >= monthStart)
    }

    const total = filtered.reduce((sum, s: any) => {
      const itemTotal = Number(s.totalAmount ?? s.totalPrice ?? (s.quantity * (s.pricePerUnit ?? s.unitPrice ?? 0))) || 0
      return sum + itemTotal
    }, 0)

    return {
      salesTotal: total,
      transactionCount: filtered.length,
    }
  }, [sales, periodTab])

  // Authoritative values from Backend SQLite when authenticated, falling back to Dexie only offline
  const salesTotal = useMemo(() => {
    if (backendSummary) {
      if (periodTab === 'today') {
        return Math.round(backendSummary.today_sales_revenue_bdt ?? 0)
      }
      if (periodTab === 'week' && backendTrend) {
        return Math.round(backendTrend.total_revenue_bdt)
      }
      if (periodTab === 'week') {
        return Math.round((backendSummary.sales_revenue_bdt / Math.max(backendSummary.reporting_period?.days || 30, 1)) * 7)
      }
      return Math.round(backendSummary.sales_revenue_bdt)
    }
    return localSalesTotal
  }, [backendSummary, backendTrend, periodTab, localSalesTotal])

  const transactionCount = useMemo(() => {
    if (backendSummary) {
      if (periodTab === 'today') {
        return backendSummary.today_transactions_count ?? 0
      }
      if (periodTab === 'week' && backendTrend) {
        return backendTrend.total_transactions
      }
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

  // Expenses, Cash Received, and Gross Profit derived strictly from real backend ledger & real Dexie entries (zero fake multipliers)
  const displayedExpenses = useMemo(() => {
    if (backendSummary && backendSummary.expenses_period_bdt !== undefined) {
      const base =
        periodTab === 'month'
          ? backendSummary.expenses_period_bdt
          : periodTab === 'week'
          ? (backendSummary.expenses_period_bdt / Math.max(backendSummary.reporting_period?.days || 30, 1)) * 7
          : (backendSummary.expenses_period_bdt / Math.max(backendSummary.reporting_period?.days || 30, 1))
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
    // Without backend COGS or known product cost prices, never fabricate a 22% profit margin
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

  // Sparkline data (last 7 daily totals from backend trend when available)
  const sparklineData = useMemo(() => {
    if (backendTrend && backendTrend.trend && backendTrend.trend.length > 0) {
      return backendTrend.trend.map((pt) => Math.round(pt.revenue_bdt))
    }
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = subDays(new Date(), 6 - i)
      const dayStr = format(d, 'yyyy-MM-dd')
      return sales
        .filter((s) => s.soldAt && s.soldAt.startsWith(dayStr))
        .reduce((sum, s: any) => sum + Number((s.totalAmount ?? s.totalPrice ?? (s.quantity * (s.pricePerUnit ?? s.unitPrice ?? 0))) || 0), 0)
    })
    return days
  }, [backendTrend, sales])

  // Top purchase recommendations preview
  const purchasePreview = useMemo(() => {
    if (!products.length) return []
    const area = currentShop?.areaType || 'student'
    return products
      .map((p) => {
        const pBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
        const currentStock = pBatches.reduce((sum, b) => sum + (b.quantity ?? (b as any).currentQuantity ?? 0), 0)
        const pSales = sales.filter((s) => s.productId === p.id)
        return calcPurchaseSuggestion({
          product: p,
          currentStock,
          recentSales: pSales,
          areaType: area,
          planningDays: 7,
          safetyStockDays: 2,
        })
      })
      .filter((s) => s.suggestedOrder > 0)
      .sort((a, b) => b.suggestedOrder - a.suggestedOrder)
      .slice(0, 3)
  }, [products, batches, sales, currentShop])

  // Key items for StockBar card (Live backend inventory first, Dexie real products when offline — never fabricated staples)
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

    if (products.length === 0) return []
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

  // Today's 3 Key Tasks
  const completedTasksCount = useMemo(() => {
    let count = 0
    if (displayedExpiringBatches === 0) count++
    if (displayedLowStockCount === 0) count++
    if (totalCreditUnpaid < 5000) count++
    return count
  }, [displayedExpiringBatches, displayedLowStockCount, totalCreditUnpaid])

  // Web Speech API Voice Readout for daily tasks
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

  // Next festival preview
  const upcomingFestival = useMemo(() => {
    const festivals = getUpcomingFestivals(90)
    return festivals[0] || null
  }, [])

  // Period Tabs items
  const periodTabs: TabItem[] = [
    { id: 'today', label: lang === 'bn' ? 'আজ' : 'Today' },
    { id: 'week', label: lang === 'bn' ? 'এই সপ্তাহ' : 'This Week' },
    { id: 'month', label: lang === 'bn' ? 'এই মাস' : 'This Month' },
  ]

  // Last 7 days sales for chart (Backend salesTrend first, Dexie fallback only when offline)
  const salesChartData = useMemo(() => {
    if (backendTrend && backendTrend.trend && backendTrend.trend.length > 0) {
      return backendTrend.trend.map((pt) => {
        let label = pt.date
        try {
          label = format(new Date(pt.date), 'dd MMM')
        } catch {
          label = pt.date
        }
        return { date: label, total: Math.round(pt.revenue_bdt) }
      })
    }

    return Array.from({ length: 7 }, (_, i) => {
      const d = subDays(new Date(), 6 - i)
      const dayStr = format(d, 'yyyy-MM-dd')
      const label = format(d, 'dd MMM')
      const total = sales
        .filter((s) => s.soldAt.startsWith(dayStr))
        .reduce((sum, s) => sum + (s.totalPrice || s.quantity * (s.unitPrice || 0)), 0)
      return { date: label, total }
    })
  }, [backendTrend, sales])

  return (
    <div className="space-y-6">
      {/* 1. Header Greeting & Dynamic TimeScene */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 card p-4 sm:p-6 bg-card border-border shadow-card">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold text-text">
              {greeting}, {lang === 'bn' ? (currentShop?.name || 'আপনার দোকান') : (currentShop?.nameEn || currentShop?.name || 'Your Shop')}!
            </h1>
            <DemoBadge
              source={dataSource}
              outletId={outletId}
              error={summaryError}
              onRetry={fetchDashboardSummary}
            />
            {outboxEntries.filter((e) => e.status === 'PENDING' || !e.status).length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-400/50">
                ⏳ {toBengaliDigits(outboxEntries.filter((e) => e.status === 'PENDING' || !e.status).length)}টি পেন্ডিং সিঙ্ক
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-text-secondary mt-1 flex items-center gap-2 flex-wrap">
            <span>{todayFormatted}</span>
            <span>•</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-accent/15 text-text font-bold text-xs border border-accent/30">
              <Clock className="w-3.5 h-3.5 text-accent" />
              <span>{liveClock}</span>
            </span>
            <span>•</span>
            <span className="font-bold text-accent">
              {currentShop?.areaType
                ? t.areaTypes[currentShop.areaType as keyof typeof t.areaTypes] || currentShop.areaType
                : ''}
            </span>
            {backendSummary?.outlet_name && (
              <span className="text-xs text-text-secondary">
                • {backendSummary.outlet_name}
              </span>
            )}
          </p>
        </div>

        {/* Dynamic SVG Time of Day Scene */}
        <div className="flex items-center gap-3">
          <TimeScene />
        </div>
      </div>

      {/* Backend Live Unit-Isolated Inventory Bar (Only rendered when backend data is present) */}
      {backendSummary && backendSummary.available_inventory_by_unit && Object.keys(backendSummary.available_inventory_by_unit).length > 0 && (
        <div className="card p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-brand-brown dark:text-brand-cream">
            <Layers className="w-4 h-4 text-brand-orange" />
            <span>উপলব্ধ স্টক (পরিমাপ একক অনুসারে পৃথকীকৃত):</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-brand-brown/80 dark:text-brand-cream/80">
            {Object.entries(backendSummary.available_inventory_by_unit).map(([unit, qty]) => (
              <span key={unit} className="px-2 py-0.5 rounded-lg bg-card text-text font-semibold border border-border">
                {unit}: {toBengaliDigits(qty)}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 2. SpringTabs: আজ / সপ্তাহ / মাস */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <SpringTabs
          tabs={periodTabs}
          activeTab={periodTab}
          onChange={(id) => setPeriodTab(id as any)}
        />

        <div className="text-xs font-semibold text-brand-brown/70 dark:text-brand-cream/70">
          হালনাগাদ: {toBengaliDigits(transactionCount)} টি বিক্রয় লেনদেন
        </div>
      </div>

      {/* 3. Dark Gradient Hero Card (#4A2E0F → #2E1B07) with AnimatedNumber + Sparkline */}
      <div className="hero-gradient p-5 sm:p-7 rounded-3xl shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative overflow-hidden">
        {/* Glow ambient background circle */}
        <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-brand-yellow/15 blur-2xl pointer-events-none" />

        <div className="space-y-2 z-10">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-brand-yellow text-xs font-bold uppercase tracking-wider border border-amber-400/30">
              {periodTab === 'today' ? 'আজকের বিক্রয়' : periodTab === 'week' ? 'এই সপ্তাহের বিক্রয়' : 'এই মাসের বিক্রয়'}
            </span>
          </div>

          <div className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-[#FBF4E4]">
            <AnimatedNumber value={salesTotal} isCurrency />
          </div>

          <p className="text-xs text-amber-200/80">
            নগদ আয় • মোট {toBengaliDigits(transactionCount)} টি পণ্যের সফল ডেলিভারি
          </p>
        </div>

        {/* Sparkline curve */}
        <div className="z-10 flex flex-col items-end">
          <span className="text-[11px] font-semibold text-amber-300/80 mb-1">
            গত ৭ দিনের বিক্রয় প্রবাহ
          </span>
          <Sparkline
            data={sparklineData}
            width={200}
            height={52}
            strokeColor="#F4A900"
          />
        </div>
      </div>

      {/* 3b. AI Voice Bookkeeping Banner (Section 4.1) */}
      <div className="card p-4 sm:p-5 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/5 border-2 border-brand-yellow/50 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="relative">
            <button
              onClick={() => setVoiceModalOpen(true)}
              className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-md hover:scale-105 active:scale-95 transition-all group cursor-pointer"
              title={lang === 'bn' ? 'ভয়েস খাতা চালু করুন' : 'Launch Voice Bookkeeping'}
            >
              <Mic className="w-6 h-6 animate-pulse" />
            </button>
            <span className="absolute -top-1 -right-1 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-brand-orange"></span>
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-extrabold text-brand-brown dark:text-brand-cream">
                {lang === 'bn' ? '🎙️ এআই ভয়েস খাতা (বাংলা ও ইংরেজি কথা বলে হিসাব)' : '🎙️ AI Voice Bookkeeping (Bangla & English)'}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-brand-orange border border-amber-400/30">
                ফিচার ৪.১
              </span>
            </div>
            <p className="text-xs text-brand-brown/70 dark:text-brand-cream/70 mt-0.5">
              {lang === 'bn'
                ? 'মুখে বলুন: "আজকে ১৫ হাজার টাকার বিক্রি হয়েছে। ৫ হাজার ক্যাশ, ১০ হাজার বাকি" — এআই নিজে লেনদেন বিশ্লেষণ করে ডিজিটাল খাতায় এন্ট্রি করবে।'
                : 'Say: "Today 15 thousand sold. 5 thousand cash, 10 thousand credit" — AI automatically parses and records into ledger.'}
            </p>
          </div>
        </div>

        <button
          onClick={() => setVoiceModalOpen(true)}
          className="w-full sm:w-auto py-2.5 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-all shrink-0 cursor-pointer"
        >
          <Mic className="w-4 h-4" />
          <span>{lang === 'bn' ? 'হিসাব বলুন' : 'Speak Entry'}</span>
        </button>
      </div>

      {/* 4. 5 Primary Action Buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* ভয়েস খাতা */}
        <button
          onClick={() => setVoiceModalOpen(true)}
          className="card p-3.5 sm:p-4 flex items-center gap-3 hover:border-brand-orange transition-all group text-left cursor-pointer"
        >
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
            <Mic className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-brand-brown dark:text-brand-cream group-hover:text-brand-orange transition-colors leading-tight">
              ভয়েস খাতা
            </div>
            <div className="text-[11px] text-brand-brown/65 dark:text-brand-cream/65 mt-0.5">
              কথা বলে হিসাব এন্ট্রি
            </div>
          </div>
        </button>

        {/* বিক্রি লিখুন */}
        <button
          onClick={() => setQuickSaleOpen(true)}
          className="card p-3.5 sm:p-4 flex items-center gap-3 hover:border-[#F4A900] transition-all group text-left cursor-pointer"
        >
          <SoftIcon icon={ShoppingBag} tone="yellow" size={56} delayIndex={0} />
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-brand-brown dark:text-brand-cream group-hover:text-[#F4A900] transition-colors leading-tight">
              বিক্রি লিখুন
            </div>
            <div className="text-[11px] text-brand-brown/65 dark:text-brand-cream/65 mt-0.5">
              দ্রুত বিক্রি ও রসিদ
            </div>
          </div>
        </button>

        {/* মাল ও ডিস্ট্রিবিউটর */}
        <Link
          to="/purchase"
          className="card p-3.5 sm:p-4 flex items-center gap-3 hover:border-[#2563EB] transition-all group text-left"
        >
          <SoftIcon icon={ShoppingCart} tone="blue" size={56} delayIndex={1} />
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-brand-brown dark:text-brand-cream group-hover:text-[#2563EB] transition-colors leading-tight">
              মাল ও ডিস্ট্রিবিউটর
            </div>
            <div className="text-[11px] text-brand-brown/65 dark:text-brand-cream/65 mt-0.5">
              চাহিদা পূর্বাভাস ও পাইকারি
            </div>
          </div>
        </Link>

        {/* বাকি খাতা ও এসএমএস */}
        <Link
          to="/credit"
          className="card p-3.5 sm:p-4 flex items-center gap-3 hover:border-[#16A34A] transition-all group text-left"
        >
          <SoftIcon icon={CreditCard} tone="green" size={56} delayIndex={2} />
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-brand-brown dark:text-brand-cream group-hover:text-[#16A34A] transition-colors leading-tight">
              বাকি খাতা ও এসএমএস
            </div>
            <div className="text-[11px] text-brand-brown/65 dark:text-brand-cream/65 mt-0.5">
              ডিজিটাল খাতা ও তাগাদা
            </div>
          </div>
        </Link>

        {/* দোকান নেটওয়ার্ক */}
        <Link
          to="/network"
          className="card p-3.5 sm:p-4 flex items-center gap-3 hover:border-amber-600 transition-all group text-left"
        >
          <SoftIcon icon={Store} tone="purple" size={56} delayIndex={3} />
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-brand-brown dark:text-brand-cream group-hover:text-amber-600 transition-colors leading-tight">
              দোকান নেটওয়ার্ক
            </div>
            <div className="text-[11px] text-brand-brown/65 dark:text-brand-cream/65 mt-0.5">
              অতিরিক্ত স্টক ও জরুরি ধার
            </div>
          </div>
        </Link>
      </div>

      {/* 5. Section 4.11 Business Performance Dashboard - 6 Centralized KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* মোট বিক্রি */}
        <Card className="p-4 flex flex-col justify-between border-l-4 border-l-[#F4A900]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
              {periodTab === 'today' ? 'আজকের বিক্রি' : periodTab === 'week' ? 'সাপ্তাহিক বিক্রি' : 'মাসিক বিক্রি'}
            </span>
            <div className="p-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-brand-orange">
              <ShoppingBag className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-lg sm:text-xl font-black text-brand-brown dark:text-brand-cream">
              <AnimatedNumber value={salesTotal} isCurrency />
            </span>
          </div>
        </Card>

        {/* নগদ আদায় (Cash Received) */}
        <Card className="p-4 flex flex-col justify-between border-l-4 border-l-[#10B981]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
              নগদ জমা
            </span>
            <div className="p-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-[#10B981]">
              <Wallet className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-lg sm:text-xl font-black text-[#10B981] dark:text-emerald-400">
              <AnimatedNumber value={displayedCashReceived} isCurrency />
            </span>
          </div>
        </Card>

        {/* দোকান খরচ (Expenses) */}
        <Card className="p-4 flex flex-col justify-between border-l-4 border-l-[#F59E0B]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
              দোকান খরচ
            </span>
            <div className="p-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-600">
              <TrendingDown className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-lg sm:text-xl font-black text-amber-700 dark:text-amber-400">
              <AnimatedNumber value={displayedExpenses} isCurrency />
            </span>
          </div>
        </Card>

        {/* আনুমানিক মোট লাভ (Estimated Gross Profit) */}
        <Card className="p-4 flex flex-col justify-between border-l-4 border-l-[#8B5CF6]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
              আনুমানিক মুনাফা
            </span>
            <div className="p-1.5 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-600">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-lg sm:text-xl font-black text-purple-700 dark:text-purple-400">
              <AnimatedNumber value={displayedGrossProfit} isCurrency />
            </span>
          </div>
        </Card>

        {/* মোট বাকি পাওনা (Customer Dues + Opening + Supplier Payables badge) */}
        <Card className="p-4 flex flex-col justify-between border-l-4 border-l-[#EF4444]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
              মোট বাকি পাওনা
            </span>
            <div className="p-1.5 rounded-lg bg-red-100 dark:bg-red-950/60 text-red-600">
              <CreditCard className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-lg sm:text-xl font-black text-red-600 dark:text-rose-400">
              <AnimatedNumber value={totalCreditUnpaid} isCurrency />
            </span>
            {totalSupplierUnpaid > 0 && (
              <div className="text-[10px] text-brand-brown/65 dark:text-brand-cream/65 mt-0.5">
                মহাজন দেনা: {formatBengaliCurrency(totalSupplierUnpaid)}
              </div>
            )}
          </div>
        </Card>

        {/* মজুদ ও মেয়াদ সতর্কতা (Inventory & Expiry) */}
        <Card className="p-4 flex flex-col justify-between border-l-4 border-l-[#2563EB]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
              মজুদ ও মেয়াদ
            </span>
            <div className="p-1.5 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-[#2563EB]">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-sm sm:text-base font-black text-[#2563EB] dark:text-blue-400 leading-tight block">
              {toBengaliDigits(displayedExpiringBatches)}টি ঝুঁকি • {toBengaliDigits(displayedLowStockCount)}টি কম
            </span>
          </div>
        </Card>
      </div>

      {/* 6. "আজকের ৩টি কাজ" with ProgressRing & Speech Listen Button */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <ProgressRing completed={completedTasksCount} total={3} />
            <div>
              <h3 className="font-extrabold text-base text-brand-brown dark:text-brand-cream">
                আজকের ৩টি গুরুত্বপূর্ণ কাজ
              </h3>
              <p className="text-xs text-brand-brown/70 dark:text-brand-cream/70">
                মুদি দোকানের দৈনিক ক্ষতি রোধ ও আয় বাড়ানোর রুটিন
              </p>
            </div>
          </div>

          {/* Web Speech API Listen Button (Hidden if not supported) */}
          {hasSpeechSupport && (
            <button
              onClick={handleListenTasks}
              className="py-2 px-3.5 rounded-xl bg-amber-100 hover:bg-brand-yellow text-brand-brown text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
              title="কাজে নির্দেশনা বাংলায় শুনুন"
            >
              <Volume2 className="w-4 h-4 text-brand-orange" />
              <span>▶ শুনুন</span>
            </button>
          )}
        </div>

        {/* 3 Action Rows with Color + Icon + Label */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          {/* Task 1 */}
          <Link
            to="/expiry"
            className="p-3.5 rounded-2xl bg-red-50/70 border border-red-200/80 hover:border-red-400 transition-all flex items-start gap-3 group"
          >
            <div className="w-9 h-9 rounded-xl bg-red-500 text-white flex items-center justify-center font-bold shrink-0 shadow-sm">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-red-800 group-hover:underline">
                ১. মেয়াদি পণ্যে ছাড় দিন
              </div>
              <div className="text-[11px] text-red-700/80 mt-0.5">
                {displayedExpiringBatches > 0
                  ? `${toBengaliDigits(displayedExpiringBatches)} টি পণ্যে ছাড় দরকার`
                  : 'সব পণ্যের মেয়াদ নিরাপদ আছে'}
              </div>
            </div>
          </Link>

          {/* Task 2 */}
          <Link
            to="/purchase"
            className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200/80 hover:border-blue-400 transition-all flex items-start gap-3 group"
          >
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold shrink-0 shadow-sm">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-blue-900 group-hover:underline">
                ২. কম মজুদের পণ্য তুলুন
              </div>
              <div className="text-[11px] text-blue-700/80 mt-0.5">
                {displayedLowStockCount > 0
                  ? `${toBengaliDigits(displayedLowStockCount)} টি পণ্যের স্টক ফুরিয়ে আসছে`
                  : 'পর্যাপ্ত মজুদ আছে'}
              </div>
            </div>
          </Link>

          {/* Task 3 */}
          <Link
            to="/credit"
            className="p-3.5 rounded-2xl bg-green-50/70 border border-green-200/80 hover:border-green-400 transition-all flex items-start gap-3 group"
          >
            <div className="w-9 h-9 rounded-xl bg-green-600 text-white flex items-center justify-center font-bold shrink-0 shadow-sm">
              <Tag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-green-900 group-hover:underline">
                ৩. বাকির খাতা চেক করুন
              </div>
              <div className="text-[11px] text-green-700/80 mt-0.5">
                মোট {formatBengaliCurrency(totalCreditUnpaid)} পাওনা বাকি
              </div>
            </div>
          </Link>
        </div>
      </Card>

      {/* 7. উৎসব কার্ড (Festival Preview) */}
      {upcomingFestival && (
        <Card className="p-4 sm:p-5 border-l-4 border-l-amber-500 bg-amber-50/60 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400/30 text-amber-800 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5 text-brand-orange" />
            </div>
            <div>
              <div className="text-xs font-bold text-brand-orange uppercase">
                আসন্ন উৎসবের বাড়তি চাহিদা
              </div>
              <div className="text-sm sm:text-base font-extrabold text-brand-brown">
                {lang === 'bn' ? (upcomingFestival.nameBn || upcomingFestival.name) : upcomingFestival.name}
                <span className="ml-2 text-xs font-normal text-brand-brown/70">
                  (আর {toBengaliDigits(upcomingFestival.daysUntil)} দিন বাকি)
                </span>
              </div>
            </div>
          </div>

          <Link
            to="/festivals"
            className="py-2 px-4 rounded-xl text-xs font-bold bg-brand-yellow hover:brightness-105 text-brand-brown shadow-sm transition-all"
          >
            উৎসব পরিকল্পনা দেখুন →
          </Link>
        </Card>
      )}

      {/* 8 & 9. Row: সাপ্তাহিক ৭-দিনের বিক্রয় গ্রাফ + চাল/ডাল/তেলের StockBar কার্ড */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Weekly Sales Chart */}
        <Card className="p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-extrabold text-brand-brown flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-brand-orange" />
                <span>সাপ্তাহিক ৭ দিনের বিক্রয় (৳)</span>
              </h4>
              <span className="text-xs text-brand-brown/60">দৈনিক মোট আয়</span>
            </div>

            <div className="h-44 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={salesChartData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#A0785A" />
                  <YAxis tick={{ fontSize: 10 }} stroke="#A0785A" />
                  <Tooltip
                    formatter={(val: number) => [formatBengaliCurrency(val), 'বিক্রয়']}
                    contentStyle={{
                      backgroundColor: '#FFFDF5',
                      borderColor: '#F0D080',
                      color: '#4A2E0F',
                      borderRadius: '12px',
                      fontSize: '12px',
                      boxShadow: '0 4px 16px rgba(74, 46, 15, 0.15)',
                    }}
                  />
                  <Bar dataKey="total" fill="#F4A900" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        {/* চাল/ডাল/তেলের StockBar কার্ড */}
        <Card className="p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h4 className="text-sm font-extrabold text-brand-brown flex items-center gap-2">
                <Package className="w-4 h-4 text-brand-orange" />
                <span>প্রধান পণ্যের বর্তমান মজুদ লেভেল</span>
              </h4>
              <Link to="/inventory" className="text-xs font-bold text-brand-orange hover:underline">
                ইনভেন্টরি →
              </Link>
            </div>
            <p className="text-xs text-brand-brown/60 mb-3">
              চাল, ডাল ও তেলের স্টক লেভেল পর্যবেক্ষণ
            </p>

            <div className="space-y-4">
              {stapleStock.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-amber-50/40 dark:bg-black/20 border border-dashed border-amber-300/60 text-xs text-brand-brown/70 dark:text-brand-cream/70">
                  এখনো কোনো পণ্য ইনভেন্টরিতে যুক্ত হয়নি। ইনভেন্টরি বা স্মার্ট স্টার্টার থেকে প্রথম পণ্য যোগ করুন।
                </div>
              ) : (
                stapleStock.map((item, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-200/50">
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <ProductIcon name={item.name} category={item.category} size={28} />
                      <span className="text-xs font-bold text-brand-brown">{item.name}</span>
                    </div>
                    <StockBar
                      current={item.current}
                      max={item.max}
                      threshold={(item as any).threshold || 15}
                      unit={item.unit}
                      showNumbers
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* 10. Top-Selling Products & AI Reorder Recommendations Preview (Live SQLite Backend) */}
      {(backendSummary?.top_selling_products?.length || (backendReorders && backendReorders.length > 0)) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {backendSummary?.top_selling_products && backendSummary.top_selling_products.length > 0 && (
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-brand-brown dark:text-brand-cream flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <span>{lang === 'bn' ? 'সর্বোচ্চ বিক্রিত পণ্য (লাইভ লেজার)' : 'Top-Selling Products (Live Ledger)'}</span>
                </h4>
                <span className="text-xs text-brand-brown/60 dark:text-brand-cream/60">
                  {toBengaliDigits(backendSummary.reporting_period.days)} দিন
                </span>
              </div>
              <div className="divide-y divide-amber-200/40 dark:divide-amber-900/40">
                {backendSummary.top_selling_products.slice(0, 5).map((tp) => (
                  <div key={tp.product_id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-brand-brown dark:text-brand-cream truncate">
                        {lang === 'bn' ? (tp.product_name_bn || tp.product_name) : tp.product_name}
                      </div>
                      <div className="text-[11px] text-brand-brown/60 dark:text-brand-cream/60">
                        বিক্রি পরিমাণ: {formatNum(tp.quantity_sold)} একক
                      </div>
                    </div>
                    <div className="font-extrabold text-brand-orange shrink-0">
                      {formatBengaliCurrency(tp.revenue_bdt)}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {backendReorders && backendReorders.length > 0 && (
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-brand-brown dark:text-brand-cream flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-brand-orange" />
                  <span>{lang === 'bn' ? 'চাহিদা পূর্বাভাস ও রিঅর্ডার পরামর্শ' : 'Demand Forecast & Reorder Alerts'}</span>
                </h4>
                <Link to="/purchase" className="text-xs font-bold text-brand-orange hover:underline">
                  বিস্তারিত →
                </Link>
              </div>
              <div className="space-y-2">
                {backendReorders.filter((r) => r.needs_reorder).slice(0, 4).map((rec) => (
                  <div
                    key={rec.product_id}
                    className="p-2.5 rounded-xl bg-amber-50/60 dark:bg-black/25 border border-amber-200/60 dark:border-amber-900/40 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-brand-brown dark:text-brand-cream truncate">
                          {lang === 'bn' ? (rec.product_name_bn || rec.product_name) : rec.product_name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            rec.forecast_method === 'ml_hgb'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {rec.forecast_method === 'ml_hgb' ? 'ML' : 'Statistical'}
                        </span>
                      </div>
                      <div className="text-[11px] text-brand-brown/70 dark:text-brand-cream/70 mt-0.5 truncate">
                        মজুদ: {formatNum(rec.current_stock)} {rec.unit} • ৭ দিনের চাহিদা: {formatNum(rec.forecast_7d)}
                      </div>
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-brand-yellow text-brand-brown font-extrabold shrink-0">
                      +{formatNum(rec.suggested_reorder_qty)}
                    </div>
                  </div>
                ))}
                {backendReorders.filter((r) => r.needs_reorder).length === 0 && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    সব পণ্যের মজুদ পূর্বাভাসকৃত চাহিদার তুলনায় পর্যাপ্ত রয়েছে।
                  </p>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Quick Cashier Sale Modal / Bottom Drawer */}
      <QuickSaleModal
        isOpen={quickSaleOpen}
        onClose={() => setQuickSaleOpen(false)}
      />

      {/* AI Voice Bookkeeping Modal (Section 4.1) */}
      <VoiceBookkeepingModal
        isOpen={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
      />
    </div>
  )
}
