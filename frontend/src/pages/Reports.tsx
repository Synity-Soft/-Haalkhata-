// Business reports and insights: redesigned Editorial Reports UI backed by live backend + Dexie offline data
import { useMemo, useState, useEffect, useCallback } from 'react'
import {
  TrendingUp,
  PieChart as PieIcon,
  AlertTriangle,
  Clock,
} from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import { format, subDays } from 'date-fns'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { useShopContext } from '@/hooks/useShopContext'
import { useProducts, useBatches, useSales } from '@/db/hooks'
import { calculateBatchRisk, calcExpiryStats } from '@/engines/expiry'
import { DemoBadge } from '@/components/ui'
import { toBengaliDigits } from '@/lib/bn'
import { CountUp, Sparkline } from '@/components/motion'
import {
  api,
  getAuditedOutletId,
  type SalesTrendResponse,
  type OutletInventoryItem,
  type ExpiryBatchItem,
} from '@/lib/api'
import type { Product, Batch, ProductCategory } from '@/types'

const CATEGORY_COLORS: Record<string, string> = {
  grain: '#D9AD35',
  oil: '#C58A28',
  dairy: '#4D7C8A',
  vegetables: '#39865A',
  spices: '#B94A42',
  beverages: '#6F5B97',
  snacks: '#E6B84C',
  cleaning: '#5E7C4D',
  other: '#7D6652',
}

const RISK_COLORS: Record<string, string> = {
  expired: '#B94A42',
  high: '#EA580C',
  medium: '#C58A28',
  low: '#D9AD35',
  safe: '#39865A',
}

export default function Reports() {
  const { t, lang, formatNum, formatCurrency } = useLang()
  const { user, invalidateSession } = useAuth()
  const { currentShop } = useShopContext()

  const shopId = currentShop?.id || ''
  const rawProducts = useProducts(shopId, user?.id) as Product[] | undefined
  const rawBatches = useBatches(shopId, user?.id) as Batch[] | undefined
  const rawSales = useSales(shopId, 30, user?.id)

  const products = rawProducts || []
  const batches = rawBatches || []
  const sales = rawSales || []

  // Backend Integration State
  const outletId = getAuditedOutletId(shopId)
  const [backendTrend, setBackendTrend] = useState<SalesTrendResponse | null>(null)
  const [backendInventory, setBackendInventory] = useState<OutletInventoryItem[] | null>(null)
  const [backendExpiryBatches, setBackendExpiryBatches] = useState<ExpiryBatchItem[] | null>(null)
  const [trendLoading, setTrendLoading] = useState(false)
  const [trendError, setTrendError] = useState<string | null>(null)

  const fetchSalesTrend = useCallback(async () => {
    if (!outletId || !api.getAuthToken()) {
      setBackendTrend(null)
      setBackendInventory(null)
      setBackendExpiryBatches(null)
      setTrendLoading(false)
      setTrendError(null)
      return
    }
    setTrendLoading(true)
    setTrendError(null)
    try {
      const [trendRes, invRes, expRes] = await Promise.all([
        api.salesTrend(outletId, { days: 30 }),
        api.outletInventory(outletId, { include_out_of_stock: true, limit: 200 }).catch(() => null),
        api.expiryBatches(outletId).catch(() => null),
      ])
      setBackendTrend(trendRes)
      setBackendInventory(invRes?.items || null)
      setBackendExpiryBatches(
        expRes ? [...(expRes.upcoming_batches || []), ...(expRes.expired_batches || [])] : null
      )
    } catch (err: any) {
      if (err?.status === 401) {
        invalidateSession('সেশন মেয়াদোত্তীর্ণ হয়েছে, অনুগ্রহ করে পুনরায় লগইন করুন।')
        return
      }
      console.warn('Reports sales trend fetch failed, using local fallback:', err)
      setTrendError(err.message || 'Backend unreachable')
      setBackendTrend(null)
      setBackendInventory(null)
      setBackendExpiryBatches(null)
    } finally {
      setTrendLoading(false)
    }
  }, [outletId, invalidateSession])

  useEffect(() => {
    fetchSalesTrend()
  }, [fetchSalesTrend])

  const dataSource: 'backend' | 'local' | 'loading' | 'error' = trendLoading
    ? 'loading'
    : trendError
    ? 'error'
    : backendTrend
    ? 'backend'
    : 'local'

  const salesTrendData = useMemo(() => {
    return Array.from({ length: 30 }, (_, i) => {
      const d = subDays(new Date(), 29 - i)
      const dayStr = format(d, 'yyyy-MM-dd')
      const label = format(d, 'dd MMM')
      const total = sales
        .filter((s) => s.soldAt.startsWith(dayStr) && !s.deleted)
        .reduce((sum, s) => sum + s.quantity * s.pricePerUnit, 0)
      return { date: label, total }
    })
  }, [sales])

  const displayedTrendData = useMemo(() => {
    if (backendTrend && backendTrend.trend && backendTrend.trend.length > 0) {
      return backendTrend.trend.map((pt) => {
        const d = new Date(pt.date + 'T00:00:00')
        return {
          date: format(d, 'dd MMM'),
          total: pt.revenue_bdt,
          transactions: pt.transaction_count,
        }
      })
    }
    return salesTrendData
  }, [backendTrend, salesTrendData])

  const displayedTotalRevenue = backendTrend
    ? backendTrend.total_revenue_bdt
    : salesTrendData.reduce((acc, s) => acc + s.total, 0)

  const categoryData = useMemo(() => {
    const map = new Map<string, number>()
    if (backendInventory !== null) {
      for (const item of backendInventory) {
        if (item.available_quantity <= 0) continue
        map.set(item.category, (map.get(item.category) || 0) + item.available_quantity)
      }
    } else {
      for (const p of products) {
        const pBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
        const totalStock = pBatches.reduce((acc, b) => acc + b.quantity, 0)
        if (totalStock <= 0) continue
        map.set(p.category, (map.get(p.category) || 0) + totalStock)
      }
    }

    return Array.from(map.entries()).map(([cat, value]) => ({
      name: t.categories[cat as ProductCategory] || cat,
      category: cat,
      value,
    }))
  }, [backendInventory, products, batches, t])

  const lowStockData = useMemo(() => {
    if (backendInventory !== null) {
      return backendInventory
        .filter((item) => item.available_quantity <= Math.max(item.reorder_point || 5, 10))
        .sort((a, b) => a.available_quantity - b.available_quantity)
        .slice(0, 6)
        .map((item) => ({
          name: lang === 'bn' ? item.product_name_bn || item.product_name : item.product_name,
          stock: item.available_quantity,
        }))
    }
    return products
      .map((p) => {
        const pBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
        const totalStock = pBatches.reduce((acc, b) => acc + b.quantity, 0)
        return { name: p.name, stock: totalStock }
      })
      .filter((p) => p.stock <= 15)
      .sort((a, b) => a.stock - b.stock)
      .slice(0, 6)
  }, [backendInventory, products, batches, lang])

  const batchesWithRisk = useMemo(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]))
    return batches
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
  }, [products, batches, sales])

  const localExpiryStats = useMemo(() => calcExpiryStats(batchesWithRisk), [batchesWithRisk])

  const expiryStats = useMemo(() => {
    if (backendExpiryBatches !== null) {
      let estimatedLoss = 0
      let highRiskBatches = 0
      for (const b of backendExpiryBatches) {
        if (b.remaining_quantity <= 0) continue
        if (b.status === 'expired' || b.days_remaining <= 3) {
          estimatedLoss += Number(b.total_cost_exposure_bdt || 0)
          highRiskBatches += 1
        }
      }
      return { ...localExpiryStats, estimatedLoss: Math.round(estimatedLoss), highRiskBatches }
    }
    return localExpiryStats
  }, [backendExpiryBatches, localExpiryStats])

  const riskDistributionData = useMemo(() => {
    const counts: Record<string, number> = { expired: 0, high: 0, medium: 0, low: 0, safe: 0 }
    if (backendExpiryBatches !== null) {
      for (const b of backendExpiryBatches) {
        if (b.remaining_quantity <= 0) continue
        const rk =
          b.status === 'expired' || b.days_remaining < 0
            ? 'expired'
            : b.days_remaining <= 3
            ? 'high'
            : b.days_remaining <= 7
            ? 'medium'
            : b.days_remaining <= 15
            ? 'low'
            : 'safe'
        counts[rk] = (counts[rk] || 0) + 1
      }
    } else {
      for (const b of batchesWithRisk) {
        counts[b.risk] = (counts[b.risk] || 0) + 1
      }
    }

    return [
      { name: t.expiry.expired, key: 'expired', count: counts.expired },
      { name: t.expiry.highRisk, key: 'high', count: counts.high },
      { name: t.expiry.mediumRisk, key: 'medium', count: counts.medium },
      { name: t.expiry.lowRisk, key: 'low', count: counts.low },
      { name: t.expiry.safe, key: 'safe', count: counts.safe },
    ]
  }, [backendExpiryBatches, batchesWithRisk, t])

  const formatMoney = (v: number) => formatCurrency(Math.round(v))

  const tooltipContentStyle = {
    backgroundColor: 'var(--surface)',
    borderColor: 'var(--border)',
    color: 'var(--text-primary)',
    borderRadius: '14px',
    fontSize: '12px',
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">
            {t.reports.salesTrend || (lang === 'bn' ? 'রিপোর্ট ও বিশ্লেষণ' : 'Reports & Insights')}
          </h1>
          <DemoBadge
            source={dataSource}
            outletId={outletId}
            error={trendError}
            onRetry={fetchSalesTrend}
          />
        </div>
        <p className="text-sm text-hk-muted mt-1">
          {backendTrend
            ? lang === 'bn'
              ? `৩০ দিনের ক্যালেন্ডার রাজস্ব ও ইনভেন্টরি বিশ্লেষণ (${outletId})`
              : `30-day sales trend and inventory analytics (${outletId})`
            : lang === 'bn'
            ? 'বিক্রয়ের প্রবণতা, ইনভেন্টরি বিন্যাস ও ক্ষতি কমানোর বিশ্লেষণ'
            : 'Sales trends, stock distribution, and wastage reduction analytics'}
        </p>
      </section>

      {/* High-Contrast Dark Espresso Executive Banner */}
      <section className="rounded-hk-xl bg-[#382719] text-[#FAF7EF] dark:bg-[#262626] dark:text-[#F5F2EB] border border-[#D9AD35]/40 dark:border-[#E6B84C]/40 p-5 sm:p-6 shadow-hk-md grid grid-cols-1 sm:grid-cols-3 gap-5 items-center">
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#D6C7B3] dark:text-[#B3ACA1]">
              {lang === 'bn' ? 'মোট বিক্রয় (৩০ দিন)' : 'Total Sales (30 Days)'}
            </p>
            <Sparkline data={displayedTrendData.map((d) => d.total)} color="#65B984" width={68} height={20} />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#FFFDF8] dark:text-[#F5F2EB] mt-1">
            <CountUp value={displayedTotalRevenue} formatter={formatMoney} />
          </p>
          {backendTrend && (
            <p className="text-xs text-[#D6C7B3] mt-1">
              গড় দৈনিক: ৳{formatNum(backendTrend.average_daily_revenue_bdt)} • লেনদেন: {toBengaliDigits(backendTrend.total_transactions)} টি
            </p>
          )}
        </div>

        <div className="sm:border-l sm:border-[#FAF7EF]/15 sm:pl-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D6C7B3] dark:text-[#B3ACA1]">
            {t.dashboard.potentialWastage}
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-[#F27B72] mt-1">
            <CountUp value={expiryStats.estimatedLoss} formatter={formatMoney} />
          </p>
          <p className="text-xs text-[#D6C7B3] mt-1">
            {lang === 'bn' ? 'ছাড় ছাড়া সম্ভাব্য অপচয় ঝুঁকি' : 'Estimated if unsold before expiry'}
          </p>
        </div>

        <div className="sm:border-l sm:border-[#FAF7EF]/15 sm:pl-5 flex sm:justify-end">
          <div className="px-4 py-3 rounded-2xl bg-[#FAF7EF]/10 border border-[#FAF7EF]/15 sm:text-right">
            <p className="text-[11px] text-[#D6C7B3] dark:text-[#B3ACA1]">{t.expiry.highRiskBatches}</p>
            <p className="text-xl font-bold text-[#DDB33D] dark:text-[#E6B84C]">
              {formatNum(expiryStats.highRiskBatches)} {lang === 'bn' ? 'টি ব্যাচ' : 'batches'}
            </p>
          </div>
        </div>
      </section>

      {/* Main Sales Trend Chart */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-lg text-hk-text flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-hk-primary" />
              <span>{t.reports.salesTrend} (৳)</span>
            </h2>
            <p className="text-xs text-hk-muted">
              {backendTrend
                ? `ধারাবাহিক ৩০ দিনের ক্যালেন্ডার রাজস্ব প্রবাহ (${backendTrend.days} দিন)`
                : lang === 'bn'
                ? 'গত ৩০ দিনের দৈনিক বিক্রয়ের পরিমাণ'
                : 'Daily sales totals over the last 30 days'}
            </p>
          </div>
        </div>

        <div className="h-72 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={displayedTrendData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="var(--text-secondary)" />
              <YAxis tick={{ fontSize: 11 }} stroke="var(--text-secondary)" />
              <Tooltip
                formatter={(val: number) => [formatCurrency(val), lang === 'bn' ? 'বিক্রয়' : 'Sales']}
                contentStyle={tooltipContentStyle}
                itemStyle={{ color: 'var(--text-primary)' }}
                labelStyle={{ color: 'var(--text-primary)', fontWeight: 'bold' }}
              />
              <Line
                type="monotone"
                dataKey="total"
                stroke="#D9AD35"
                strokeWidth={3}
                dot={{ r: 3, fill: '#C58A28' }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Row 2: Category Donut + Low Stock Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col justify-between space-y-3">
          <div>
            <h2 className="font-bold text-lg text-hk-text flex items-center gap-2">
              <PieIcon className="w-5 h-5 text-hk-primary" />
              <span>{t.reports.inventoryDistribution}</span>
            </h2>
            <p className="text-xs text-hk-muted">
              {lang === 'bn' ? 'বিভাগভিত্তিক মোট পণ্যের মজুদ সংখ্যা' : 'Stock quantity by product category'}
            </p>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryData}
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={3}
                  dataKey="value"
                  label={(entry) => entry.name}
                >
                  {categoryData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={CATEGORY_COLORS[entry.category] || '#D9AD35'}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val: number) => [
                    `${formatNum(val)} ${lang === 'bn' ? 'একক' : 'units'}`,
                    lang === 'bn' ? 'মজুদ' : 'Stock',
                  ]}
                  contentStyle={tooltipContentStyle}
                  itemStyle={{ color: 'var(--text-primary)' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-7 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col justify-between space-y-3">
          <div>
            <h2 className="font-bold text-lg text-hk-text flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-hk-warning" />
              <span>{t.reports.lowStockAnalysis}</span>
            </h2>
            <p className="text-xs text-hk-muted">
              {lang === 'bn'
                ? 'যেসব পণ্যের মজুদ সবচেয়ে দ্রুত ফুরিয়ে আসছে'
                : 'Products with lowest current inventory'}
            </p>
          </div>

          <div className="h-64 w-full">
            {lowStockData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-hk-success">
                {lang === 'bn' ? 'সকল পণ্যের পর্যাপ্ত মজুদ আছে' : 'All products have healthy stock levels'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={lowStockData}
                  layout="vertical"
                  margin={{ top: 5, right: 20, left: 40, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                  <XAxis type="number" stroke="var(--text-secondary)" tick={{ fontSize: 11 }} />
                  <YAxis
                    dataKey="name"
                    type="category"
                    stroke="var(--text-secondary)"
                    tick={{ fontSize: 11 }}
                    width={96}
                  />
                  <Tooltip
                    formatter={(val: number) => [`${formatNum(val)} units`, 'Stock']}
                    contentStyle={tooltipContentStyle}
                    itemStyle={{ color: 'var(--text-primary)' }}
                  />
                  <Bar dataKey="stock" fill="#C58A28" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Row 3: Expiry Risk Distribution */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-3">
        <div>
          <h2 className="font-bold text-lg text-hk-text flex items-center gap-2">
            <Clock className="w-5 h-5 text-hk-primary" />
            <span>{t.reports.expiryRisk}</span>
          </h2>
          <p className="text-xs text-hk-muted">
            {lang === 'bn'
              ? 'ঝুঁকি স্তর অনুযায়ী ব্যাচগুলোর বণ্টন'
              : 'Batch count segmented by risk tier'}
          </p>
        </div>

        <div className="h-52 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={riskDistributionData} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="name" stroke="var(--text-secondary)" tick={{ fontSize: 11 }} />
              <YAxis stroke="var(--text-secondary)" tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(val: number) => [formatNum(val), lang === 'bn' ? 'ব্যাচ সংখ্যা' : 'Batches']}
                contentStyle={tooltipContentStyle}
                itemStyle={{ color: 'var(--text-primary)' }}
              />
              <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                {riskDistributionData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={RISK_COLORS[entry.key] || '#D9AD35'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  )
}
