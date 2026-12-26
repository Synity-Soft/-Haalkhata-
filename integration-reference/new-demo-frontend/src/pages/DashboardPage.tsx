import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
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
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CalendarClock,
  Package,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '@/store/AppContext';
import { useTranslation } from '@/locales/i18n';
import { formatBDT, formatDateLocalized, formatLocalizedNumber, MOTION_EASE } from '@/lib/core';
import {
  buildCategoryDistribution,
  buildRevenueTrendData,
  computeDashboardMetrics,
} from '@/services/mockServices';
import { Button, CountUp, DashboardSkeleton, VoiceAssistantFab } from '@/components/ui/UI';

export const DashboardPage: React.FC = () => {
  const { t, language } = useTranslation();
  const {
    owner,
    branches,
    activeBranch,
    activeBranchId,
    setActiveBranchId,
    products,
    sales,
  } = useApp();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title =
      language === 'bn'
        ? 'ড্যাশবোর্ড | হালখাতা'
        : 'Dashboard | Haalkhata';
    const timer = window.setTimeout(() => setLoading(false), 320);
    return () => window.clearTimeout(timer);
  }, [language]);

  const metrics = useMemo(
    () => computeDashboardMetrics(products, sales, activeBranchId),
    [products, sales, activeBranchId]
  );

  const categoryData = useMemo(
    () => buildCategoryDistribution(products, activeBranchId, language),
    [products, activeBranchId, language]
  );

  const branchIdx = Math.max(
    0,
    branches.findIndex((b) => b.id === activeBranchId)
  );
  const trendData = useMemo(
    () => buildRevenueTrendData(language, branchIdx === 0 ? 1 : 0.72),
    [language, branchIdx]
  );

  const branchSales = useMemo(
    () => sales.filter((s) => s.branchId === activeBranchId).slice(0, 5),
    [sales, activeBranchId]
  );

  const todayFormatted = formatDateLocalized(new Date().toISOString(), language);

  if (loading) {
    return <DashboardSkeleton />;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: MOTION_EASE.out }}
      className="max-w-7xl mx-auto space-y-6"
    >
      {/* Editorial Hero Header */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-hk-muted">
            <span className="px-2.5 py-0.5 rounded-full bg-hk-primary-soft font-semibold text-hk-text">
              {activeBranch?.name}
            </span>
            <span>•</span>
            <span>{todayFormatted}</span>
          </div>
          <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">
            {t.dashboard.greeting}, {owner?.ownerName ?? 'দোকানদার'}
          </h1>
          <p className="text-sm text-hk-muted">
            {owner?.shopName} — {activeBranch?.area}, {activeBranch?.district}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
          {branches.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-full bg-hk-surface2 border border-hk-border">
              {branches.map((b) => {
                const active = b.id === activeBranchId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setActiveBranchId(b.id)}
                    className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold transition-all duration-200 ease-out ${
                      active
                        ? 'bg-hk-primary text-hk-primaryText shadow-hk-sm'
                        : 'text-hk-muted hover:text-hk-text'
                    }`}
                  >
                    {b.name}
                  </button>
                );
              })}
            </div>
          )}
          <Button
            variant="primary"
            size="lg"
            onClick={() => navigate('/pos')}
            icon={<ShoppingCart className="w-5 h-5" />}
            className="min-h-[60px] px-8 py-4 text-[17px] font-bold shadow-hk-md"
          >
            {t.dashboard.openPos}
          </Button>
          <Button
            variant="glass"
            size="lg"
            onClick={() => navigate('/copilot')}
            icon={
              <span className="w-8 h-8 rounded-full bg-[#39865A] dark:bg-[#6AD091] text-[#FFFDF8] dark:text-[#1B1B1B] inline-flex items-center justify-center shrink-0 shadow-hk-sm">
                <Bot className="w-5 h-5" />
              </span>
            }
            className="min-h-[60px] px-7 py-3.5 text-[17px] font-bold border-2 border-[#39865A]/45 dark:border-[#6AD091]/45 bg-[#F3F8F5] dark:bg-[#1E2B24] hover:border-[#39865A] shadow-hk-md gap-3"
          >
            {t.dashboard.askCopilot}
          </Button>
        </div>
      </section>

      {/* Dedicated High-Contrast Summary Banner for Total Revenue & Estimated Gross Profit */}
      <section className="rounded-hk-xl bg-[#382719] text-[#FAF7EF] dark:bg-[#262626] dark:text-[#F5F2EB] border border-[#D9AD35]/40 dark:border-[#E6B84C]/40 p-5 sm:p-6 shadow-hk-md">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#D9AD35]/20 border border-[#D9AD35]/40 dark:bg-[#E6B84C]/18 dark:border-[#E6B84C]/40 inline-flex items-center justify-center shrink-0">
              <TrendingUp className="w-6 h-6 text-[#DDB33D] dark:text-[#E6B84C]" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D6C7B3] dark:text-[#B3ACA1]">
                {t.dashboard.totalRevenue}
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-[#FFFDF8] dark:text-[#F5F2EB] mt-0.5">
                <CountUp
                  value={metrics.totalRevenue}
                  formatter={(v) => formatBDT(v, language)}
                />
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
                {t.dashboard.estGrossProfit}
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-[#7CE0A1] dark:text-[#6AD091] mt-0.5">
                <CountUp
                  value={metrics.estimatedGrossProfit}
                  formatter={(v) => formatBDT(v, language)}
                />
              </p>
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-2 flex lg:justify-end">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FAF7EF]/10 border border-[#FAF7EF]/15 text-xs font-semibold text-[#FAF7EF]">
              <span className="w-2 h-2 rounded-full bg-[#65B984]" />
              {metrics.totalRevenue > 0
                ? `${Math.round((metrics.estimatedGrossProfit / metrics.totalRevenue) * 100)}% ${
                    language === 'bn' ? 'মার্জিন' : 'margin'
                  }`
                : language === 'bn'
                  ? 'সক্রিয় হিসাব'
                  : 'Active Ledger'}
            </span>
          </div>
        </div>
      </section>

      {/* Varied Editorial KPI Bento Row — Distinct Surfaces & Clean Editorial Icons */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-4">
        {/* Highlighted Primary Today's Sales Card (Warm Amber-Gold Surface) */}
        <motion.div
          whileHover={{ y: -2 }}
          transition={MOTION_EASE.springGentle}
          className="md:col-span-5 rounded-hk-xl bg-[#FFF8E8] dark:bg-[#2A261E] border border-hk-primary/50 p-6 shadow-hk-md flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-hk-text">
              {t.dashboard.todaySales}
            </span>
            <span className="w-11 h-11 rounded-2xl bg-hk-primary/20 border border-hk-primary/40 inline-flex items-center justify-center text-hk-primary">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 18V11M10 18V7M16 18V13M22 18V5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </span>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-bold text-hk-text tracking-tight">
              <CountUp
                value={metrics.todaySales}
                formatter={(v) => formatBDT(v, language)}
              />
            </p>
            <p className="mt-2 text-xs font-medium text-hk-muted">
              {language === 'bn'
                ? 'আজকের নগদ, বিকাশ, নগদ ও বাকি বিক্রি মিলিয়ে'
                : 'Combined Cash, bKash, Nagad & Credit sales today'}
            </p>
          </div>
        </motion.div>

        {/* Secondary KPI Cluster */}
        <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <motion.div
            whileHover={{ y: -2 }}
            transition={MOTION_EASE.springGentle}
            className="rounded-hk-xl bg-[#F2F7F4] dark:bg-[#1E2B23] border border-hk-success/35 p-5 shadow-hk-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-hk-text">
                {t.dashboard.inventoryValue}
              </span>
              <span className="w-9 h-9 rounded-xl bg-hk-success-soft inline-flex items-center justify-center text-hk-success">
                <Package className="w-4 h-4" />
              </span>
            </div>
            <p className="text-xl font-bold text-hk-text mt-3">
              <CountUp
                value={metrics.inventoryValue}
                formatter={(v) => formatBDT(v, language, 0)}
              />
            </p>
            <span className="text-xs font-medium text-hk-success mt-2">
              {formatLocalizedNumber(products.length, language)} {t.common.items}
            </span>
          </motion.div>

          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            transition={MOTION_EASE.springGentle}
            onClick={() => navigate('/inventory')}
            className="text-left rounded-hk-xl bg-[#FCF5E6] dark:bg-[#2B251C] border border-hk-warning/45 hover:border-hk-warning p-5 shadow-hk-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold text-hk-text">
                {t.dashboard.lowStock}
              </span>
              <span className="w-9 h-9 rounded-xl bg-hk-warning-soft inline-flex items-center justify-center text-hk-warning">
                <AlertTriangle className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-hk-warning mt-3">
              {formatLocalizedNumber(metrics.lowStockCount, language)}
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-hk-text mt-2">
              <span>{t.nav.inventory}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            transition={MOTION_EASE.springGentle}
            onClick={() => navigate('/expiry')}
            className="text-left rounded-hk-xl bg-[#FDF1F0] dark:bg-[#2E2020] border border-hk-danger/40 hover:border-hk-danger p-5 shadow-hk-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold text-hk-text">
                {t.dashboard.expiringSoon}
              </span>
              <span className="w-9 h-9 rounded-xl bg-hk-danger-soft inline-flex items-center justify-center text-hk-danger">
                <CalendarClock className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-hk-danger mt-3">
              {formatLocalizedNumber(metrics.expiringCount, language)}
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-hk-text mt-2">
              <span>{t.dashboard.checkExpiry}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </motion.button>
        </div>
      </section>

      {/* Main Analytics Charts Row (Stacked Area + Donut) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-hk-text">
              {t.dashboard.revenueTrend}
            </h2>
            <span className="text-xs text-hk-muted">
              {language === 'bn' ? 'সাপ্তাহিক ধারা' : '7-day trend'}
            </span>
          </div>
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="hkStaples" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D9AD35" stopOpacity={0.55} />
                    <stop offset="95%" stopColor="#D9AD35" stopOpacity={0.05} />
                  </linearGradient>
                  <linearGradient id="hkFmcg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#39865A" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="#39865A" stopOpacity={0.05} />
                  </linearGradient>
                  <linearGradient id="hkDairy" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C58A28" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#C58A28" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="day" stroke="var(--text-secondary)" fontSize={12} />
                <YAxis stroke="var(--text-secondary)" fontSize={11} />
                <Tooltip
                  formatter={(v: number) => formatBDT(v, language, 0)}
                  itemStyle={{ color: 'var(--text-primary)' }}
                  contentStyle={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border)',
                    borderRadius: '14px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="staples"
                  stackId="1"
                  name={t.categories.rice_pulses}
                  stroke="#D9AD35"
                  strokeWidth={2}
                  fill="url(#hkStaples)"
                />
                <Area
                  type="monotone"
                  dataKey="fmcg"
                  stackId="1"
                  name={t.categories.snacks_biscuits}
                  stroke="#39865A"
                  strokeWidth={2}
                  fill="url(#hkFmcg)"
                />
                <Area
                  type="monotone"
                  dataKey="dairy"
                  stackId="1"
                  name={t.categories.beverages_dairy}
                  stroke="#C58A28"
                  strokeWidth={2}
                  fill="url(#hkDairy)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col">
          <h2 className="text-lg font-bold text-hk-text mb-3">
            {t.dashboard.categoryDistribution}
          </h2>
          {categoryData.length === 0 ? (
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
                      data={categoryData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {categoryData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number) => formatBDT(val, language, 0)}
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
                {categoryData.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-hk-surface2/55"
                  >
                    <span className="flex items-center gap-1.5 truncate text-hk-text">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-semibold text-hk-muted shrink-0">
                      {formatBDT(item.value, language, 0)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Recent Transactions */}
      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-hk-text">
            {t.dashboard.recentSales}
          </h2>
          <Button variant="ghost" size="sm" onClick={() => navigate('/reports')}>
            {t.nav.reports}
          </Button>
        </div>

        {branchSales.length === 0 ? (
          <p className="text-sm text-hk-muted py-6 text-center">{t.common.noData}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-hk-muted border-b border-hk-border">
                <tr>
                  <th className="py-2.5 pr-4">{language === 'bn' ? 'রসিদ নং' : 'Invoice'}</th>
                  <th className="py-2.5 px-4">{language === 'bn' ? 'তারিখ' : 'Date'}</th>
                  <th className="py-2.5 px-4">{language === 'bn' ? 'মাধ্যম' : 'Method'}</th>
                  <th className="py-2.5 px-4 text-right">{language === 'bn' ? 'মোট' : 'Total'}</th>
                  <th className="py-2.5 pl-4 text-right">{language === 'bn' ? 'লাভ' : 'Est. Profit'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hk-border/60">
                {branchSales.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-4 font-latin font-semibold text-hk-text">
                      {s.invoiceNo}
                    </td>
                    <td className="py-3 px-4 text-xs text-hk-muted">
                      {formatDateLocalized(s.createdAt, language)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-hk-surface2 border border-hk-border text-hk-text uppercase">
                        {s.paymentMethod}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-hk-text">
                      {formatBDT(s.total, language)}
                    </td>
                    <td className="py-3 pl-4 text-right font-semibold text-hk-success">
                      {formatBDT(s.estimatedProfit, language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <VoiceAssistantFab />
    </motion.div>
  );
};
