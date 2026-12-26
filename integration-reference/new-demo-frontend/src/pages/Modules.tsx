import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  Bot,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Package,
  Phone,
  PhoneCall,
  Plus,
  RotateCcw,
  Save,
  Send,
  Settings,
  Sparkles,
  TrendingUp,
  Truck,
  UserPlus,
} from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { useTranslation } from '@/locales/i18n';
import {
  daysUntil,
  formatBDT,
  formatDateLocalized,
  formatLocalizedNumber,
  isValidBDPhone,
  normalizeBDPhone,
  type ThemePreference,
} from '@/lib/core';
import {
  buildRevenueTrendData,
  buildSimulatedForecast,
  computeDashboardMetrics,
  generateCopilotReply,
  getBranchQuantity,
} from '@/services/mockServices';
import { Button, ModalDialog, WordStreamText } from '@/components/ui/UI';
import { TypingDots } from '@/components/ui/UI';
import { BranchLocationPicker } from '@/components/location/BranchLocationPicker';

const CATEGORY_BANNER_COLORS: Record<string, string> = {
  rice_pulses: 'bg-[#D9AD35] text-[#2C1D11]',
  oil_spices: 'bg-[#39865A] text-[#FFFDF8]',
  snacks_biscuits: 'bg-[#C58A28] text-[#FFFDF8]',
  beverages_dairy: 'bg-[#4D7C8A] text-[#FFFDF8]',
  soap_cleaning: 'bg-[#B94A42] text-[#FFFDF8]',
  daily_essentials: 'bg-[#7D6652] text-[#FFFDF8]',
};

/* ================= REPORTS ================= */
export const ReportsPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { products, sales, branches, activeBranchId } = useApp();

  useEffect(() => {
    document.title = language === 'bn' ? 'রিপোর্ট ও বিশ্লেষণ | হালখাতা' : 'Reports | Haalkhata';
  }, [language]);

  const metrics = useMemo(() => computeDashboardMetrics(products, sales, activeBranchId), [products, sales, activeBranchId]);
  const weeklyBars = useMemo(() => buildRevenueTrendData(language).map((d) => ({ day: d.day, total: d.staples + d.fmcg + d.dairy })), [language]);

  const topProducts = useMemo(() => {
    const qtyByProd = new Map<string, { name: string; qty: number; rev: number }>();
    for (const tx of sales) {
      for (const item of tx.items) {
        const cur = qtyByProd.get(item.productId) ?? { name: language === 'bn' ? item.productNameBn : item.productNameEn, qty: 0, rev: 0 };
        cur.qty += item.quantity;
        cur.rev += item.quantity * item.unitPrice;
        qtyByProd.set(item.productId, cur);
      }
    }
    return Array.from(qtyByProd.values()).sort((a, b) => b.rev - a.rev);
  }, [sales, language]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm">
        <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">{t.nav.reports}</h1>
        <p className="text-sm text-hk-muted mt-1">{language === 'bn' ? 'সাপ্তাহিক বিক্রি, শাখা ভিত্তিক তুলনা ও শীর্ষ বিক্রিত পণ্যের সারসংক্ষেপ' : 'Weekly sales breakdown, branch comparison & top-selling item performance'}</p>
      </div>

      <div className="rounded-hk-xl bg-[#382719] text-[#FAF7EF] dark:bg-[#262626] dark:text-[#F5F2EB] border border-[#D9AD35]/40 dark:border-[#E6B84C]/40 p-5 sm:p-6 shadow-hk-md grid grid-cols-1 sm:grid-cols-3 gap-5 items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D6C7B3] dark:text-[#B3ACA1]">{t.dashboard.totalRevenue}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#FFFDF8] dark:text-[#F5F2EB] mt-1">{formatBDT(metrics.totalRevenue, language)}</p>
        </div>
        <div className="sm:border-l sm:border-[#FAF7EF]/15 sm:pl-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D6C7B3] dark:text-[#B3ACA1]">{t.dashboard.estGrossProfit}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#7CE0A1] dark:text-[#6AD091] mt-1">{formatBDT(metrics.estimatedGrossProfit, language)}</p>
        </div>
        <div className="sm:border-l sm:border-[#FAF7EF]/15 sm:pl-5 flex sm:justify-end">
          <div className="px-4 py-2 rounded-2xl bg-[#FAF7EF]/10 border border-[#FAF7EF]/15 text-right">
            <p className="text-[11px] text-[#D6C7B3] dark:text-[#B3ACA1]">{t.nav.branches}</p>
            <p className="text-xl font-bold text-[#DDB33D] dark:text-[#E6B84C]">{branches.length}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm">
          <h2 className="text-lg font-bold text-hk-text mb-4">{t.dashboard.weeklySales}</h2>
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyBars}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="day" stroke="var(--text-secondary)" fontSize={12} />
                <YAxis stroke="var(--text-secondary)" fontSize={11} />
                <Tooltip formatter={(v: number) => formatBDT(v, language, 0)} contentStyle={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', borderRadius: '12px', color: 'var(--text-primary)' }} />
                <Bar dataKey="total" fill="var(--primary)" radius={[10, 10, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="lg:col-span-5 rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-3">
          <h2 className="text-lg font-bold text-hk-text">{t.dashboard.topProducts}</h2>
          <div className="divide-y divide-hk-border">
            {topProducts.map((item, idx) => (
              <div key={idx} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <p className="font-semibold text-hk-text">{item.name}</p>
                  <p className="text-xs text-hk-muted">{language === 'bn' ? 'বিক্রি:' : 'Sold:'} {item.qty}</p>
                </div>
                <span className="font-bold text-hk-text">{formatBDT(item.rev, language, 0)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ================= AI COPILOT ================= */
export const CopilotPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { products, sales, activeBranchId } = useApp();
  const [messages, setMessages] = useState<{ id: string; role: 'user' | 'assistant'; text: string; stream?: boolean }[]>(() => [
    {
      id: 'init',
      role: 'assistant',
      text: language === 'bn'
        ? 'আসসালামু আলাইকুম! আমি হালখাতা এআই কপাইলট (অফলাইন ডেমো)। আপনার দোকানের স্টক, লাভ, কম স্টক বা রিস্টক সম্পর্কে যেকোনো প্রশ্ন করতে পারেন।'
        : 'Hello! I am Haalkhata AI Copilot (offline demo simulation). Ask me about your active branch stock, profit, or restock priorities.',
      stream: true,
    },
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    document.title = language === 'bn' ? 'এআই কপাইলট | হালখাতা' : 'AI Copilot | Haalkhata';
  }, [language]);

  const ask = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || thinking) return;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: trimmed }]);
    setInput('');
    setThinking(true);
    const reply = await generateCopilotReply({ prompt: trimmed, products, sales, branchId: activeBranchId, lang: language });
    setThinking(false);
    setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', text: reply, stream: true }]);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm">
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-2xl bg-hk-primary-soft inline-flex items-center justify-center text-hk-primary"><Bot className="w-5 h-5" /></span>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-hk-text">{t.copilot.title}</h1>
            <p className="text-xs text-hk-muted">{t.copilot.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          {t.copilot.prompts.map((p) => (
            <button key={p} type="button" onClick={() => ask(p)} className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-hk-surface2 border border-hk-border hover:border-hk-primary text-xs font-semibold text-hk-text inline-flex items-center gap-1.5 transition-colors">
              <Sparkles className="w-3.5 h-3.5 text-hk-primary" />
              <span>{p}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-4 sm:p-5 shadow-hk-sm space-y-4 min-h-[360px] flex flex-col justify-between">
        <div className="space-y-3 overflow-y-auto max-h-[50dvh] pr-1">
          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-hk-lg px-4 py-3 text-sm ${m.role === 'user' ? 'bg-hk-primary text-hk-primaryText font-medium' : 'bg-hk-surface2 border border-hk-border text-hk-text'}`}>
                {m.role === 'assistant' && m.stream ? <WordStreamText text={m.text} skipLabel={t.copilot.skipTyping} /> : <p className="whitespace-pre-line">{m.text}</p>}
              </div>
            </div>
          ))}
          {thinking && <TypingDots label={language === 'bn' ? 'বিশ্লেষণ করা হচ্ছে...' : 'Analyzing shop ledger...'} />}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="flex items-center gap-2 pt-3 border-t border-hk-border">
          <input type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t.copilot.placeholder} className="flex-1 min-h-[48px] px-4 rounded-full bg-hk-surface2/60 border border-hk-border text-sm text-hk-text" />
          <Button type="submit" variant="primary" disabled={!input.trim() || thinking} icon={<Send className="w-4 h-4" />}>{t.copilot.send}</Button>
        </form>
      </div>
    </div>
  );
};

/* ================= PRODUCTS ================= */
export const ProductsPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { products, activeBranchId } = useApp();
  useEffect(() => { document.title = `${t.nav.products} | হালখাতা`; }, [t.nav.products]);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm">
        <h1 className="text-2xl font-bold text-hk-text">{t.nav.products}</h1>
        <p className="text-sm text-hk-muted mt-1">{language === 'bn' ? 'দোকানের সক্রিয় পণ্য ক্যাটালগ ও মূল্য তালিকা' : 'Active store product catalog and pricing'}</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.map((p) => (
          <div key={p.id} className="rounded-hk-lg bg-hk-surface border border-hk-border shadow-hk-sm overflow-hidden flex flex-col justify-between">
            <div className={`px-4 py-1.5 text-[11px] font-bold flex items-center justify-between ${CATEGORY_BANNER_COLORS[p.category] ?? 'bg-hk-primary text-hk-primaryText'}`}>
              <span>{t.categories[p.category]}</span>
              <span className="font-latin opacity-90">{p.sku}</span>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-hk-text">{language === 'bn' ? p.nameBn : p.nameEn}</p>
                <Package className="w-4 h-4 text-hk-primary shrink-0" />
              </div>
              <div className="pt-2 border-t border-hk-border/60 flex items-center justify-between text-sm">
                <span className="font-bold text-hk-primary">{formatBDT(p.sellingPrice, language, 0)}</span>
                <span className="text-xs text-hk-muted">{getBranchQuantity(p, activeBranchId)} {language === 'bn' ? p.unitBn : p.unitEn}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ================= PURCHASES ================= */
export const PurchasesPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { purchases, addPurchase, activeBranchId, pushToast } = useApp();
  const [supplier, setSupplier] = useState('');
  const [amount, setAmount] = useState('5400');

  useEffect(() => { document.title = `${t.nav.purchases} | হালখাতা`; }, [t.nav.purchases]);

  const handleAddPO = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplier.trim()) return;
    addPurchase({ id: `po-${Date.now()}`, poNumber: `PO-${String(Date.now()).slice(-5)}`, supplierName: supplier.trim(), branchId: activeBranchId, date: new Date().toISOString().slice(0, 10), itemsCount: 3, totalCost: Number(amount) || 5000, status: 'ordered' });
    setSupplier('');
    pushToast({ tone: 'success', title: language === 'bn' ? 'ক্রয় অর্ডার যোগ হয়েছে' : 'Purchase order recorded' });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm">
        <h1 className="text-2xl font-bold text-hk-text">{t.nav.purchases}</h1>
      </div>
      <form onSubmit={handleAddPO} className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm flex flex-col sm:flex-row gap-3">
        <input required value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder={language === 'bn' ? 'সরবরাহকারীর নাম...' : 'Supplier name...'} className="flex-1 min-h-[44px] px-4 rounded-full bg-hk-surface2/60 border border-hk-border text-sm" />
        <input type="number" min={100} value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full sm:w-36 min-h-[44px] px-4 rounded-full bg-hk-surface2/60 border border-hk-border text-sm font-latin" />
        <Button type="submit" variant="primary" size="sm" icon={<Plus className="w-4 h-4" />}>{t.common.add}</Button>
      </form>
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border divide-y divide-hk-border shadow-hk-sm">
        {purchases.map((po) => (
          <div key={po.id} className="p-4 flex items-center justify-between gap-4 text-sm">
            <div>
              <p className="font-bold text-hk-text">{po.supplierName}</p>
              <p className="text-xs text-hk-muted font-latin">{po.poNumber} • {formatDateLocalized(po.date, language)}</p>
            </div>
            <div className="text-right">
              <p className="font-bold text-hk-text">{formatBDT(po.totalCost, language, 0)}</p>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-hk-primary-soft text-hk-text">{po.status}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ================= EXPIRY ================= */
export const ExpiryPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { products, activeBranchId } = useApp();
  useEffect(() => { document.title = `${t.nav.expiry} | হালখাতা`; }, [t.nav.expiry]);

  const rows = products
    .flatMap((p) => p.batches.filter((b) => b.branchId === activeBranchId && b.quantity > 0).map((b) => ({ product: p, batch: b, daysLeft: daysUntil(b.expiryDate) })))
    .sort((a, b) => a.daysLeft - b.daysLeft);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm flex items-center gap-3">
        <CalendarClock className="w-6 h-6 text-hk-primary" />
        <div>
          <h1 className="text-2xl font-bold text-hk-text">{t.nav.expiry}</h1>
          <p className="text-xs text-hk-muted">{t.inventory.fefoNote}</p>
        </div>
      </div>
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border divide-y divide-hk-border shadow-hk-sm">
        {rows.map(({ product, batch, daysLeft }) => (
          <div key={batch.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p className="font-bold text-hk-text">{language === 'bn' ? product.nameBn : product.nameEn}</p>
              <p className="text-xs text-hk-muted font-latin">Batch {batch.batchCode} • {batch.quantity} {language === 'bn' ? product.unitBn : product.unitEn}</p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${daysLeft < 0 ? 'bg-hk-danger-soft text-hk-danger' : daysLeft <= 14 ? 'bg-hk-warning-soft text-hk-warning' : 'bg-hk-success-soft text-hk-success'}`}>
              {daysLeft < 0 ? t.inventory.expired : `${formatLocalizedNumber(daysLeft, language)} ${language === 'bn' ? 'দিন বাকি' : 'days left'}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ================= FORECASTING ================= */
export const ForecastingPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { products, activeBranchId } = useApp();
  const [horizon, setHorizon] = useState<7 | 30>(7);
  useEffect(() => { document.title = `${t.nav.forecasting} | হালখাতা`; }, [t.nav.forecasting]);
  const rows = buildSimulatedForecast(products, activeBranchId, horizon);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-hk-text flex items-center gap-2"><TrendingUp className="w-5 h-5 text-hk-primary" /><span>{t.nav.forecasting}</span></h1>
          <p className="text-xs text-hk-muted mt-1">{t.onboarding.demoSuggestionBadge}</p>
        </div>
        <div className="inline-flex p-1 rounded-full bg-hk-surface2 border border-hk-border">
          {([7, 30] as const).map((h) => (
            <button key={h} type="button" onClick={() => setHorizon(h)} className={`px-4 py-1.5 rounded-full text-xs font-bold ${horizon === h ? 'bg-hk-primary text-hk-primaryText' : 'text-hk-muted'}`}>
              {h} {language === 'bn' ? 'দিন' : 'Days'}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border overflow-x-auto shadow-hk-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-hk-surface2/60 text-xs text-hk-muted border-b border-hk-border">
            <tr>
              <th className="py-3 px-4">{language === 'bn' ? 'পণ্য' : 'Product'}</th>
              <th className="py-3 px-4">{language === 'bn' ? 'বর্তমান স্টক' : 'Current Stock'}</th>
              <th className="py-3 px-4">{language === 'bn' ? 'সম্ভাব্য চাহিদা' : 'Projected Demand'}</th>
              <th className="py-3 px-4">{language === 'bn' ? 'রিস্টক পরামর্শ' : 'Suggested Order'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hk-border/60">
            {rows.map((r) => (
              <tr key={r.productId}>
                <td className="py-3 px-4 font-bold text-hk-text">{language === 'bn' ? r.nameBn : r.nameEn}</td>
                <td className="py-3 px-4 font-latin">{r.currentStock}</td>
                <td className="py-3 px-4 font-latin">{r.projectedDemand}</td>
                <td className="py-3 px-4"><span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-hk-primary-soft text-hk-text font-latin">+{r.recommendedOrder}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ================= CREDIT KHATA (2-WEEK CALL REMINDERS) ================= */
export const CreditKhataPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { khata, addKhataCustomer, updateKhataBalance, markKhataReminded, pushToast } = useApp();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [itemsSummary, setItemsSummary] = useState('');
  const [due, setDue] = useState('500');
  const [creditDate, setCreditDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [phoneError, setPhoneError] = useState<string | null>(null);

  useEffect(() => { document.title = `${t.nav.khata} | হালখাতা`; }, [t.nav.khata]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError(null);
    if (!name.trim()) return;
    if (!isValidBDPhone(phone)) {
      setPhoneError(language === 'bn' ? 'সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX বা +88017XXXXXXXX)' : 'Enter a valid BD mobile number (017XXXXXXXX or +88017XXXXXXXX)');
      return;
    }
    addKhataCustomer({
      id: `kh-${Date.now()}`,
      name: name.trim(),
      phone: normalizeBDPhone(phone),
      area: 'স্থানীয় পাড়া',
      itemsSummary: itemsSummary.trim() || (language === 'bn' ? 'দৈনন্দিন মুদি পণ্য' : 'Grocery items'),
      dueAmount: Math.max(0, Number(due) || 0),
      creditDate,
      lastUpdated: creditDate,
      notes: 'বাকি খাতা এন্ট্রি',
    });
    setName(''); setPhone(''); setItemsSummary(''); setDue('500'); setCreditDate(new Date().toISOString().slice(0, 10));
    pushToast({ tone: 'success', title: language === 'bn' ? 'বাকি হিসাব যোগ হয়েছে' : 'Credit entry added' });
  };

  const totalDue = useMemo(() => khata.reduce((s, c) => s + c.dueAmount, 0), [khata]);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-hk-text">{t.nav.khata}</h1>
          <p className="text-xs text-hk-muted mt-1">{language === 'bn' ? 'ক্রেতার নাম, মোবাইল, পণ্যের বিবরণ ও তারিখ সংরক্ষণ — ১৪ দিন অতিক্রান্ত হলে কল রিমাইন্ডার' : 'Track customer phone, purchased items, amount & date — automated 14-day call reminders'}</p>
        </div>
        <div className="px-4 py-2 rounded-2xl bg-hk-danger-soft border border-hk-danger/30 text-right">
          <p className="text-[11px] font-semibold text-hk-danger">{language === 'bn' ? 'মোট পাওনা' : 'Total Receivable'}</p>
          <p className="text-lg font-bold text-hk-danger">{formatBDT(totalDue, language, 0)}</p>
        </div>
      </div>

      <form onSubmit={handleAdd} noValidate className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'ক্রেতার নাম' : 'Customer Name'} *</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder={language === 'bn' ? 'যেমন: মোঃ রহিম' : 'Customer name'} className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'মোবাইল নম্বর' : 'Mobile Number'} *</label>
            <input required type="tel" value={phone} onChange={(e) => { setPhone(e.target.value); if (phoneError) setPhoneError(null); }} placeholder="017XXXXXXXX / +88017..." className={`w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border text-sm text-hk-text font-latin ${phoneError ? 'border-hk-danger' : 'border-hk-border'}`} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'বাকির পরিমাণ (৳)' : 'Credit Amount (৳)'} *</label>
            <input required type="number" min={1} value={due} onChange={(e) => setDue(e.target.value)} className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm font-latin text-hk-text" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'বাকির তারিখ' : 'Credit Date'} *</label>
            <input required type="date" value={creditDate} onChange={(e) => setCreditDate(e.target.value)} className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm font-latin text-hk-text" />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'পণ্যের বিবরণ (কোন কোন পণ্য বাকি নিয়েছে)' : 'Purchased Items List / Notes'}</label>
            <input value={itemsSummary} onChange={(e) => setItemsSummary(e.target.value)} placeholder={language === 'bn' ? 'যেমন: মিনিকেট চাল ৫ কেজি, সয়াবিন তেল ১ লিটার' : 'e.g. Miniket Rice 5kg, Oil 1L'} className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text" />
          </div>
          <Button type="submit" variant="primary" icon={<UserPlus className="w-4 h-4" />}>{t.common.add}</Button>
        </div>
        {phoneError && <p role="alert" className="text-xs font-medium text-hk-danger">{phoneError}</p>}
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {khata.map((c) => {
          const refDate = c.lastRemindedAt || c.creditDate || c.lastUpdated;
          const elapsedDays = Math.max(0, -daysUntil(refDate));
          const isOverdueTwoWeeks = c.dueAmount > 0 && elapsedDays >= 14;
          return (
            <div key={c.id} className={`rounded-hk-xl bg-hk-surface border p-4 shadow-hk-sm flex flex-col justify-between gap-3 ${isOverdueTwoWeeks ? 'border-hk-danger/60 ring-1 ring-hk-danger/20' : 'border-hk-border'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-base text-hk-text">{c.name}</p>
                    <span className="text-xs font-latin text-hk-muted">• {c.phone}</span>
                  </div>
                  <p className="text-xs text-hk-text/90"><span className="text-hk-muted">{language === 'bn' ? 'পণ্য:' : 'Items:'} </span>{c.itemsSummary || c.notes}</p>
                  <p className="text-[11px] text-hk-muted">{language === 'bn' ? 'তারিখ:' : 'Date:'} {formatDateLocalized(c.creditDate || c.lastUpdated, language)} ({formatLocalizedNumber(elapsedDays, language)} {language === 'bn' ? 'দিন আগে' : 'days ago'})</p>
                </div>
                <div className="text-right shrink-0 space-y-1.5">
                  <p className="text-lg font-bold text-hk-danger">{formatBDT(c.dueAmount, language, 0)}</p>
                  {c.dueAmount > 0 && (
                    <button type="button" onClick={() => updateKhataBalance(c.id, -Math.min(500, c.dueAmount))} className="text-xs font-semibold px-3 py-1 rounded-full bg-hk-success-soft text-hk-success hover:opacity-90">
                      {language === 'bn' ? '৳৫০০ জমা' : 'Collect ৳500'}
                    </button>
                  )}
                </div>
              </div>
              {isOverdueTwoWeeks && (
                <div className="p-3 rounded-hk-md bg-hk-danger-soft border border-hk-danger/35 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-hk-danger font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{language === 'bn' ? `২ সপ্তাহ (${formatLocalizedNumber(elapsedDays, language)} দিন) পার হয়েছে — ক্রেতাকে কল করে টাকা পরিশোধের কথা মনে করিয়ে দিন।` : `14+ days (${elapsedDays} days) overdue — call customer to remind them to pay.`}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a href={`tel:${c.phone}`} className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-hk-danger text-[#FFFDF8] text-xs font-bold inline-flex items-center gap-1.5"><PhoneCall className="w-3.5 h-3.5" /><span>{language === 'bn' ? 'কল করুন' : 'Call Customer'}</span></a>
                    <button type="button" onClick={() => { markKhataReminded(c.id); pushToast({ tone: 'info', title: language === 'bn' ? `${c.name}-এর পরবর্তী ১৪ দিনের রিমাইন্ডার সেট হয়েছে` : `Next 14-day reminder cycle started for ${c.name}` }); }} className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-hk-surface border border-hk-border text-xs font-semibold text-hk-text inline-flex items-center gap-1.5 hover:border-hk-primary">
                      <Check className="w-3.5 h-3.5 text-hk-success" />
                      <span>{language === 'bn' ? 'রিমাইন্ডার সম্পন্ন' : 'Mark Reminded'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ================= DISTRIBUTORS ================= */
export const DistributorsPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { distributors, pushToast } = useApp();
  useEffect(() => { document.title = `${t.nav.distributors} | হালখাতা`; }, [t.nav.distributors]);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm">
        <h1 className="text-2xl font-bold text-hk-text flex items-center gap-2"><Truck className="w-5 h-5 text-hk-primary" /><span>{t.nav.distributors}</span></h1>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {distributors.map((d) => (
          <div key={d.id} className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <p className="font-bold text-hk-text">{d.name}</p>
              <p className="text-xs text-hk-muted">{d.area}</p>
              <p className="text-xs text-hk-muted flex items-center gap-1.5 font-latin"><Phone className="w-3.5 h-3.5 text-hk-primary" /> {d.phone}</p>
              <p className="text-xs text-hk-text">{language === 'bn' ? 'ন্যূনতম অর্ডার:' : 'Min Order:'} <strong>{formatBDT(d.minOrderBDT, language, 0)}</strong></p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => pushToast({ tone: 'success', title: language === 'bn' ? `${d.name}-এ অর্ডার রিকোয়েস্ট পাঠানো হয়েছে` : `Request sent to ${d.name}` })}>
              {language === 'bn' ? 'অর্ডার অনুরোধ পাঠান' : 'Request Restock'}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ================= BRANCHES ================= */
export const BranchesPage: React.FC = () => {
  const { t, language } = useTranslation();
  const { branches, activeBranchId, setActiveBranchId, saveBranches, pushToast } = useApp();
  const [draftBranches, setDraftBranches] = useState(branches);
  const [saving, setSaving] = useState(false);

  useEffect(() => { document.title = `${t.nav.branches} | হালখাতা`; }, [t.nav.branches]);
  useEffect(() => { setDraftBranches(branches); }, [branches]);

  const hasUnsavedChanges = useMemo(() => JSON.stringify(draftBranches) !== JSON.stringify(branches), [draftBranches, branches]);

  const handleSaveAddresses = async () => {
    setSaving(true);
    await new Promise((r) => setTimeout(r, 240));
    saveBranches(draftBranches);
    setSaving(false);
    pushToast({ tone: 'success', title: language === 'bn' ? 'শাখার ঠিকানা সংরক্ষিত হয়েছে' : 'Branch addresses saved' });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-hk-text flex items-center gap-2"><Building2 className="w-5 h-5 text-hk-primary" /><span>{t.nav.branches}</span></h1>
          <p className="text-xs text-hk-muted mt-1">{language === 'bn' ? 'শাখার ঠিকানা পরিবর্তন বা নতুন শাখা যোগ করার পর সংরক্ষণ বাটনে ক্লিক করুন।' : 'Add or edit branch addresses, then click Save Address to persist changes.'}</p>
        </div>
        <Button variant="primary" loading={saving} onClick={handleSaveAddresses} icon={<Save className="w-4 h-4" />}>{language === 'bn' ? 'ঠিকানা সংরক্ষণ করুন' : 'Save Address'}</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {branches.map((b) => {
          const active = b.id === activeBranchId;
          return (
            <button key={b.id} type="button" onClick={() => setActiveBranchId(b.id)} className={`text-left p-4 rounded-hk-lg border transition-all flex items-center justify-between ${active ? 'bg-hk-primary-soft border-hk-primary shadow-hk-sm' : 'bg-hk-surface border-hk-border hover:border-hk-primary/50'}`}>
              <div>
                <p className="font-bold text-sm text-hk-text">{b.name}</p>
                <p className="text-xs text-hk-muted">{b.area}, {b.district}</p>
                <p className="text-[11px] text-hk-muted mt-0.5 truncate max-w-[260px]">{b.address}</p>
              </div>
              {active && <CheckCircle2 className="w-5 h-5 text-hk-primary shrink-0" />}
            </button>
          );
        })}
      </div>

      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm space-y-4">
        <BranchLocationPicker branches={draftBranches} onChange={setDraftBranches} />
        <div className="pt-4 border-t border-hk-border flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-hk-muted">{hasUnsavedChanges ? (language === 'bn' ? 'অসংরক্ষিত ঠিকানা পরিবর্তন রয়েছে' : 'You have unsaved address changes') : (language === 'bn' ? 'সব ঠিকানা সংরক্ষিত আছে' : 'All addresses saved')}</span>
          <Button variant="primary" loading={saving} onClick={handleSaveAddresses} icon={<Save className="w-4 h-4" />}>{language === 'bn' ? 'ঠিকানা সংরক্ষণ করুন' : 'Save Address'}</Button>
        </div>
      </div>
    </div>
  );
};

/* ================= SETTINGS ================= */
export const SettingsPage: React.FC = () => {
  const { t, language, setLanguage } = useTranslation();
  const { owner, theme, setTheme, notificationPrefs, setNotificationPrefs, resetDemoData, pushToast } = useApp();
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => { document.title = `${t.settings.title} | হালখাতা`; }, [t.settings.title]);

  const handleCopyUserId = async () => {
    if (!owner?.userId) return;
    try {
      await navigator.clipboard.writeText(owner.userId);
      pushToast({ tone: 'info', title: `${t.common.copied}: ${owner.userId}` });
    } catch {
      // Ignore
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm flex items-center gap-2.5">
        <Settings className="w-5 h-5 text-hk-primary" />
        <h1 className="text-2xl font-bold text-hk-text">{t.settings.title}</h1>
      </div>

      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm space-y-4">
        <h2 className="text-base font-bold text-hk-text">{t.settings.appearance}</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-hk-text">{t.common.theme}</span>
          <div className="inline-flex p-1 rounded-full bg-hk-surface2 border border-hk-border">
            {([{ key: 'light', label: t.common.light }, { key: 'dark', label: t.common.dark }, { key: 'system', label: t.common.system }] as const).map((opt) => (
              <button key={opt.key} type="button" onClick={() => setTheme(opt.key as ThemePreference)} className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${theme === opt.key ? 'bg-hk-primary text-hk-primaryText' : 'text-hk-muted hover:text-hk-text'}`}>{opt.label}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hk-border/60">
          <span className="text-sm text-hk-text">{t.common.language}</span>
          <div className="inline-flex p-1 rounded-full bg-hk-surface2 border border-hk-border">
            <button type="button" onClick={() => setLanguage('bn')} className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${language === 'bn' ? 'bg-hk-primary text-hk-primaryText' : 'text-hk-muted'}`}>বাংলা</button>
            <button type="button" onClick={() => setLanguage('en')} className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${language === 'en' ? 'bg-hk-primary text-hk-primaryText' : 'text-hk-muted'}`}>English</button>
          </div>
        </div>
      </section>

      {owner && (
        <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm space-y-3">
          <h2 className="text-base font-bold text-hk-text">{t.settings.account}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="p-3 rounded-hk-md bg-hk-surface2/50 border border-hk-border"><p className="text-xs text-hk-muted">{t.auth.ownerNameLabel}</p><p className="font-bold text-hk-text mt-0.5">{owner.ownerName}</p></div>
            <div className="p-3 rounded-hk-md bg-hk-surface2/50 border border-hk-border flex items-center justify-between">
              <div><p className="text-xs text-hk-muted">User ID</p><p className="font-bold font-latin text-hk-text mt-0.5">{owner.userId}</p></div>
              <button type="button" onClick={handleCopyUserId} aria-label="Copy User ID" className="p-2 rounded-full hover:bg-hk-surface text-hk-primary"><Copy className="w-4 h-4" /></button>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm space-y-3">
        <h2 className="text-base font-bold text-hk-text">{t.settings.notifications}</h2>
        {([
          { key: 'lowStockAlerts', label: language === 'bn' ? 'কম স্টক সতর্কতা' : 'Low-stock alerts' },
          { key: 'expiryAlerts', label: language === 'bn' ? 'মেয়াদোত্তীর্ণ সতর্কতা' : 'Expiry warnings' },
          { key: 'dailySummary', label: language === 'bn' ? 'দৈনিক বিক্রয় সারসংক্ষেপ' : 'Daily sales summary' },
        ] as const).map((item) => (
          <label key={item.key} className="flex items-center justify-between py-1.5 text-sm cursor-pointer">
            <span>{item.label}</span>
            <input type="checkbox" checked={notificationPrefs[item.key]} onChange={(e) => setNotificationPrefs({ ...notificationPrefs, [item.key]: e.target.checked })} className="w-5 h-5 accent-[var(--primary)]" />
          </label>
        ))}
      </section>

      <section className="rounded-hk-xl bg-hk-surface border border-hk-danger/40 p-5 shadow-hk-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-hk-danger">{t.settings.resetDemo}</h2>
          <p className="text-xs text-hk-muted mt-0.5">{t.settings.resetDesc}</p>
        </div>
        <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)} icon={<RotateCcw className="w-4 h-4" />}>{t.settings.resetDemo}</Button>
      </section>

      <ModalDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} title={t.settings.resetConfirmTitle}>
        <p className="text-sm text-hk-muted mb-5">{t.settings.resetConfirmBody}</p>
        <div className="flex justify-end gap-2.5">
          <Button variant="secondary" onClick={() => setConfirmOpen(false)}>{t.common.cancel}</Button>
          <Button variant="danger" onClick={() => { resetDemoData(); setConfirmOpen(false); navigate('/auth', { replace: true }); }}>{t.common.confirm}</Button>
        </div>
      </ModalDialog>
    </div>
  );
};
