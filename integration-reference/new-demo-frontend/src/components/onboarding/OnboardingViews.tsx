import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  MapPin,
  PackagePlus,
  Plus,
  Search,
  Sparkles,
  Store,
  Trash2,
} from 'lucide-react';
import {
  formatBDT,
  MOTION_EASE,
  type BudgetAllocationSlice,
  type Product,
  type ProductCategoryKey,
  type StarterRecommendationItem,
} from '@/lib/core';
import { getBranchQuantity, getStarterRecommendations, INITIAL_PRODUCTS } from '@/services/mockServices';
import { useTranslation } from '@/locales/i18n';
import { useApp } from '@/store/AppContext';
import { AppShell } from '@/components/navigation/Navigation';
import { AIShimmerCard, Button, ProgressBar, ProgressRing, WordStreamText } from '@/components/ui/UI';

const CAT_COLORS: Record<ProductCategoryKey, string> = {
  rice_pulses: '#D9AD35',
  oil_spices: '#39865A',
  daily_essentials: '#C58A28',
  snacks_biscuits: '#8C6239',
  beverages_dairy: '#5B8291',
  soap_cleaning: '#B94A42',
};

/* ================= JOURNEY A: NEW GROCERY OWNER ================= */
export const NewShopOnboarding: React.FC = () => {
  const { t, language } = useTranslation();
  const { owner, activeBranch, addMultipleProducts, updateOwnerProgress, pushToast } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState<number>(owner?.onboardingStep ?? 1);
  const [loadingRecs, setLoadingRecs] = useState(true);
  const [items, setItems] = useState<StarterRecommendationItem[]>([]);
  const [allocations, setAllocations] = useState<BudgetAllocationSlice[]>([]);
  const [stockAdded, setStockAdded] = useState(false);

  const totalBudget = owner?.startupBudget ?? 100000;

  useEffect(() => {
    let active = true;
    setLoadingRecs(true);
    getStarterRecommendations(owner).then((res) => {
      if (!active) return;
      setItems(res.items);
      setAllocations(res.allocations);
      setLoadingRecs(false);
    });
    return () => {
      active = false;
    };
  }, [owner?.userId]);

  const goToStep = (next: number) => {
    setStep(next);
    updateOwnerProgress({ onboardingStep: next });
  };

  const selectedItems = useMemo(() => items.filter((i) => i.selected), [items]);
  const selectedTotalCost = useMemo(
    () => selectedItems.reduce((sum, i) => sum + i.suggestedQty * i.unitCost, 0),
    [selectedItems]
  );
  const totalAllocatedPct = allocations.reduce((s, a) => s + a.percent, 0);

  const handleAddOpeningStock = () => {
    const today = new Date();
    const productsToAdd: Product[] = selectedItems.map((item, idx) => {
      const exp = new Date(today);
      exp.setDate(exp.getDate() + item.shelfLifeDays);
      return {
        id: `prod-start-${Date.now()}-${idx}`,
        sku: `HK-ST-${100 + idx}`,
        nameBn: item.nameBn,
        nameEn: item.nameEn,
        category: item.category,
        unitBn: item.unitBn,
        unitEn: item.unitEn,
        purchasePrice: item.unitCost,
        sellingPrice: item.suggestedSellPrice,
        reorderLevel: Math.max(5, Math.round(item.suggestedQty * 0.25)),
        batches: [
          {
            id: `batch-st-${Date.now()}-${idx}`,
            batchCode: `INIT-${10 + idx}`,
            branchId: activeBranch?.id ?? 'branch-main-1',
            quantity: item.suggestedQty,
            purchasePrice: item.unitCost,
            expiryDate: exp.toISOString().slice(0, 10),
            receivedAt: new Date().toISOString(),
          },
        ],
      };
    });

    addMultipleProducts(productsToAdd);
    setStockAdded(true);
    pushToast({
      tone: 'success',
      title: language === 'bn' ? `${productsToAdd.length}টি পণ্য শুরুর স্টকে যুক্ত হয়েছে` : `${productsToAdd.length} starter items added to stock`,
    });
    goToStep(5);
  };

  const steps = [
    t.onboarding.step1Title,
    t.onboarding.step2Title,
    t.onboarding.step3Title,
    t.onboarding.step4Title,
    t.onboarding.step5Title,
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-hk-primary-soft text-xs font-bold text-hk-text mb-2">
              <Sparkles className="w-3.5 h-3.5 text-hk-primary" />
              <span>{t.onboarding.newTitle}</span>
            </span>
            <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">{steps[step - 1]}</h1>
            <p className="text-sm text-hk-muted mt-1">{t.onboarding.newSubtitle}</p>
          </div>
          <ProgressRing value={(step / 5) * 100} label={language === 'bn' ? `ধাপ ${step}/৫` : `Step ${step}/5`} />
        </div>

        <div className="grid grid-cols-5 gap-2 pt-1">
          {steps.map((label, idx) => {
            const num = idx + 1;
            const active = step === num;
            const done = step > num;
            return (
              <button
                key={label}
                type="button"
                onClick={() => goToStep(num)}
                className={`text-left px-2.5 py-2 rounded-hk-sm border text-xs transition-all min-h-[44px] ${
                  active
                    ? 'bg-hk-primary text-hk-primaryText border-transparent font-bold shadow-hk-sm'
                    : done
                      ? 'bg-hk-success-soft border-hk-success/35 text-hk-text font-medium'
                      : 'bg-hk-surface2/55 border-hk-border text-hk-muted'
                }`}
              >
                <span className="font-latin font-bold mr-1">{num}.</span>
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {step === 1 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={MOTION_EASE.springGentle} className="rounded-hk-xl bg-hk-surface border border-hk-border p-6 shadow-hk-sm space-y-5">
          <WordStreamText
            text={
              language === 'bn'
                ? `স্বাগতম ${owner?.ownerName ?? ''}! আপনার দোকানের ধরন ও ${formatBDT(totalBudget, language, 0)} পুঁজি অনুযায়ী আমরা প্রথম মাসের পণ্যের তালিকা সাজিয়ে দিচ্ছি।`
                : `Welcome ${owner?.ownerName ?? ''}! Based on your profile and ${formatBDT(totalBudget, language, 0)} startup budget, we will guide your opening stock plan.`
            }
            className="text-base font-medium text-hk-text bg-hk-primary-soft/60 p-4 rounded-hk-md border border-hk-primary/30"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-4 rounded-hk-md bg-hk-surface2/55 border border-hk-border">
              <p className="text-xs text-hk-muted">{t.auth.shopNameLabel}</p>
              <p className="text-base font-bold text-hk-text mt-1 flex items-center gap-2"><Store className="w-4 h-4 text-hk-primary" /><span>{owner?.shopName}</span></p>
            </div>
            <div className="p-4 rounded-hk-md bg-hk-surface2/55 border border-hk-border">
              <p className="text-xs text-hk-muted">{t.common.activeBranch}</p>
              <p className="text-base font-bold text-hk-text mt-1 flex items-center gap-2"><MapPin className="w-4 h-4 text-hk-primary" /><span>{activeBranch?.name} ({activeBranch?.area})</span></p>
            </div>
            <div className="p-4 rounded-hk-md bg-hk-surface2/55 border border-hk-border">
              <p className="text-xs text-hk-muted">{t.auth.budgetLabel}</p>
              <p className="text-lg font-bold text-hk-text mt-1">{formatBDT(totalBudget, language, 0)}</p>
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => goToStep(2)} icon={<ArrowRight className="w-4 h-4" />}>{t.onboarding.step2Title}</Button>
          </div>
        </motion.div>
      )}

      {step === 2 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-hk-warning-soft border border-hk-warning/35 text-xs font-semibold text-hk-text">{t.onboarding.demoSuggestionBadge}</span>
            <p className="text-sm font-bold text-hk-text">{t.onboarding.estCost}: {formatBDT(selectedTotalCost, language, 0)}</p>
          </div>
          {loadingRecs ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4"><AIShimmerCard lines={3} /><AIShimmerCard lines={3} /></div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {items.map((item) => (
                <div key={item.id} className={`p-4 rounded-hk-lg border transition-all ${item.selected ? 'border-hk-primary bg-hk-primary-soft/45' : 'border-hk-border bg-hk-surface2/40 opacity-80'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <button type="button" onClick={() => setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, selected: !it.selected } : it)))} className="flex items-start gap-3 text-left flex-1">
                      <span className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${item.selected ? 'bg-hk-primary border-hk-primary text-hk-primaryText' : 'border-hk-border bg-hk-surface'}`}>
                        {item.selected && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <div>
                        <p className="font-bold text-sm text-hk-text">{language === 'bn' ? item.nameBn : item.nameEn}</p>
                        <p className="text-xs text-hk-muted mt-0.5">{t.categories[item.category]} • {item.shelfLifeDays} {t.onboarding.shelfLifeDays}</p>
                      </div>
                    </button>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${item.priority === 'essential' ? 'bg-hk-success-soft text-hk-success' : 'bg-hk-surface2 text-hk-muted'}`}>
                      {item.priority === 'essential' ? t.onboarding.essential : t.onboarding.optional}
                    </span>
                  </div>
                  <div className="mt-3 pt-3 border-t border-hk-border/60 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <label className="text-hk-muted">{t.common.qty}:</label>
                      <input type="number" min={1} value={item.suggestedQty} onChange={(e) => setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, suggestedQty: Math.max(1, Number(e.target.value) || 1) } : it)))} className="w-20 min-h-[36px] px-2 rounded-lg bg-hk-surface border border-hk-border font-latin font-semibold text-hk-text" />
                      <span className="text-hk-muted">{language === 'bn' ? item.unitBn : item.unitEn}</span>
                    </div>
                    <span className="font-bold text-hk-text">{formatBDT(item.suggestedQty * item.unitCost, language, 0)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-3 pt-2">
            <Button variant="secondary" onClick={() => goToStep(1)}>{language === 'bn' ? 'পূর্বের ধাপ' : 'Previous'}</Button>
            <Button variant="primary" onClick={() => goToStep(3)} icon={<ArrowRight className="w-4 h-4" />}>{t.onboarding.step3Title}</Button>
          </div>
        </motion.div>
      )}

      {step === 3 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3.5">
              {allocations.map((slice) => (
                <div key={slice.category} className="p-3.5 rounded-hk-md bg-hk-surface2/45 border border-hk-border space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-2 text-hk-text"><span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: CAT_COLORS[slice.category] }} />{t.categories[slice.category]}</span>
                    <span className="font-latin text-hk-text">{slice.percent}% ({formatBDT(slice.amount, language, 0)})</span>
                  </div>
                  <input type="range" min={0} max={60} value={slice.percent} onChange={(e) => {
                    const nextPct = Number(e.target.value);
                    setAllocations((prev) => prev.map((a) => (a.category === slice.category ? { ...a, percent: nextPct, amount: Math.round((totalBudget * nextPct) / 100) } : a)));
                  }} className="w-full accent-[var(--primary)]" />
                </div>
              ))}
              <ProgressBar value={totalAllocatedPct} max={100} label={language === 'bn' ? `মোট বণ্টন (${totalAllocatedPct}%)` : `Total Allocation (${totalAllocatedPct}%)`} />
            </div>
            <div className="lg:col-span-5 flex flex-col items-center">
              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={allocations.map((a) => ({ name: t.categories[a.category], value: a.amount }))} dataKey="value" nameKey="name" innerRadius={56} outerRadius={88} paddingAngle={3}>
                      {allocations.map((a) => <Cell key={a.category} fill={CAT_COLORS[a.category]} />)}
                    </Pie>
                    <Tooltip formatter={(val: number) => formatBDT(val, language, 0)} contentStyle={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', borderRadius: '12px', color: 'var(--text-primary)' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-hk-muted text-center">
                {t.onboarding.budgetAllocated}: <strong className="text-hk-text">{formatBDT(allocations.reduce((s, a) => s + a.amount, 0), language, 0)}</strong>
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <Button variant="secondary" onClick={() => goToStep(2)}>{language === 'bn' ? 'পূর্বের ধাপ' : 'Previous'}</Button>
            <Button variant="primary" onClick={() => goToStep(4)} icon={<ArrowRight className="w-4 h-4" />}>{t.onboarding.step4Title}</Button>
          </div>
        </motion.div>
      )}

      {step === 4 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-hk-xl bg-hk-surface border border-hk-border p-6 shadow-hk-sm space-y-5">
          <p className="text-sm text-hk-muted">
            {language === 'bn'
              ? `আপনি মোট ${selectedItems.length}টি স্টার্টার পণ্য নির্বাচন করেছেন (মোট ক্রয় মূল্য ${formatBDT(selectedTotalCost, language, 0)})। এগুলো আপনার প্রধান শাখার প্রথম ব্যাচ হিসেবে যুক্ত হবে।`
              : `You selected ${selectedItems.length} starter items (${formatBDT(selectedTotalCost, language, 0)}). Click below to add them as opening batches.`}
          </p>
          <div className="divide-y divide-hk-border rounded-hk-md border border-hk-border overflow-hidden">
            {selectedItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between px-4 py-3 bg-hk-surface2/35 text-sm">
                <div>
                  <p className="font-semibold text-hk-text">{language === 'bn' ? item.nameBn : item.nameEn}</p>
                  <p className="text-xs text-hk-muted">{item.suggestedQty} {language === 'bn' ? item.unitBn : item.unitEn} • {formatBDT(item.suggestedSellPrice, language, 0)} / {language === 'bn' ? item.unitBn : item.unitEn}</p>
                </div>
                <span className="font-bold text-hk-text">{formatBDT(item.suggestedQty * item.unitCost, language, 0)}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="secondary" onClick={() => goToStep(3)}>{language === 'bn' ? 'পূর্বের ধাপ' : 'Previous'}</Button>
            <Button variant="primary" onClick={handleAddOpeningStock} icon={<PackagePlus className="w-4 h-4" />} disabled={selectedItems.length === 0}>{t.onboarding.addSelectedToStock}</Button>
          </div>
        </motion.div>
      )}

      {step === 5 && (
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={MOTION_EASE.springGentle} className="rounded-hk-xl bg-hk-surface border border-hk-primary/50 p-8 shadow-hk-md text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-hk-success-soft text-hk-success inline-flex items-center justify-center mx-auto"><CheckCircle2 className="w-9 h-9" /></div>
          <h2 className="text-2xl font-bold text-hk-text">{language === 'bn' ? 'আপনার দোকান প্রস্তুত!' : 'Your shop is ready!'}</h2>
          <p className="text-sm text-hk-muted max-w-lg mx-auto">
            {stockAdded ? (language === 'bn' ? 'শুরুর ইনভেন্টরি সফলভাবে যুক্ত হয়েছে। এখন আপনি সরাসরি পিওএস, মেয়াদ ও বিক্রির হিসাব পরিচালনা করতে পারবেন।' : 'Opening stock has been recorded. You are ready to enter the full Haalkhata dashboard.') : (language === 'bn' ? 'সব প্রাথমিক তথ্য প্রস্তুত। এখন মূল ড্যাশবোর্ডে প্রবেশ করুন।' : 'Initial setup complete. Enter your main Haalkhata dashboard.')}
          </p>
          <Button variant="primary" size="lg" onClick={() => { updateOwnerProgress({ onboardingCompleted: true, onboardingStep: 5 }); navigate('/dashboard', { replace: true }); }} icon={<ArrowRight className="w-4 h-4" />}>
            {t.onboarding.finishNewSetup}
          </Button>
        </motion.div>
      )}
    </div>
  );
};

/* ================= JOURNEY B: EXISTING GROCERY OWNER ================= */
export const ExistingShopOnboarding: React.FC = () => {
  const { t, language } = useTranslation();
  const { activeBranchId, products, addProduct, deleteProduct, updateOwnerProgress, pushToast } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategoryKey>('rice_pulses');
  const [qty, setQty] = useState('25');
  const [purchasePrice, setPurchasePrice] = useState('65');
  const [sellingPrice, setSellingPrice] = useState('74');
  const [batchCode, setBatchCode] = useState('B-2612');
  const [expiryDate, setExpiryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 120);
    return d.toISOString().slice(0, 10);
  });
  const [catalogFilter, setCatalogFilter] = useState('');

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const pPrice = Number(purchasePrice) || 50;
    const newProd: Product = {
      id: `prod-ex-${Date.now()}`,
      sku: `HK-${String(Date.now()).slice(-4)}`,
      nameBn: name.trim(),
      nameEn: name.trim(),
      category,
      unitBn: 'পিস',
      unitEn: 'unit',
      purchasePrice: pPrice,
      sellingPrice: Number(sellingPrice) || 60,
      reorderLevel: 10,
      batches: [{ id: `batch-ex-${Date.now()}`, batchCode: batchCode.trim() || 'B-01', branchId: activeBranchId, quantity: Math.max(1, Number(qty) || 1), purchasePrice: pPrice, expiryDate, receivedAt: new Date().toISOString() }],
    };
    addProduct(newProd);
    setName('');
    pushToast({ tone: 'success', title: language === 'bn' ? `${newProd.nameBn} যোগ হয়েছে` : `${newProd.nameEn} added` });
  };

  const handleImportSample = (sample: Product) => {
    if (products.some((p) => p.sku === sample.sku)) {
      pushToast({ tone: 'info', title: language === 'bn' ? 'এই পণ্যটি ইতিমধ্যে তালিকায় আছে' : 'Already in stock list' });
      return;
    }
    addProduct({
      ...sample,
      id: `prod-imp-${Date.now()}-${sample.sku}`,
      batches: sample.batches.map((b, i) => ({ ...b, id: `batch-imp-${Date.now()}-${i}`, branchId: activeBranchId })),
    });
    pushToast({ tone: 'success', title: language === 'bn' ? `${sample.nameBn} আমদানি হয়েছে` : `${sample.nameEn} imported` });
  };

  const filteredCatalog = INITIAL_PRODUCTS.filter((p) => p.nameBn.toLowerCase().includes(catalogFilter.toLowerCase()) || p.nameEn.toLowerCase().includes(catalogFilter.toLowerCase()));
  const readinessPct = Math.min(100, Math.max(25, products.length * 15));

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-10">
      <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 sm:p-6 shadow-hk-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">{t.onboarding.existingTitle}</h1>
          <p className="text-sm text-hk-muted mt-1">{t.onboarding.existingSubtitle}</p>
        </div>
        <div className="w-full sm:w-64">
          <ProgressBar value={readinessPct} label={language === 'bn' ? `ইনভেন্টরি প্রস্তুতি (${products.length} পণ্য)` : `Stock Readiness (${products.length} items)`} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <motion.form onSubmit={handleQuickAdd} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={MOTION_EASE.springGentle} className="lg:col-span-5 rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm space-y-4 h-fit">
          <h2 className="text-lg font-bold text-hk-text flex items-center gap-2"><PackagePlus className="w-5 h-5 text-hk-primary" /><span>{t.onboarding.quickAddProduct}</span></h2>
          <div>
            <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'পণ্যের নাম' : 'Product Name'} *</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder={language === 'bn' ? 'যেমন: মিনিকেট চাল' : 'e.g. Miniket Rice'} className="w-full min-h-[44px] px-3.5 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'ক্যাটাগরি' : 'Category'}</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as ProductCategoryKey)} className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text">
                {(Object.keys(t.categories) as ProductCategoryKey[]).map((k) => <option key={k} value={k}>{t.categories[k]}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-hk-text mb-1">{t.common.qty}</label>
              <input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text font-latin" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'ক্রয় মূল্য (৳)' : 'Purchase Price (৳)'}</label>
              <input type="number" min={1} value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text font-latin" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'বিক্রয় মূল্য (৳)' : 'Selling Price (৳)'}</label>
              <input type="number" min={1} value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text font-latin" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'ব্যাচ কোড' : 'Batch Code'}</label>
              <input type="text" value={batchCode} onChange={(e) => setBatchCode(e.target.value)} className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text font-latin" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-hk-text mb-1">{language === 'bn' ? 'মেয়াদ উত্তীর্ণের তারিখ' : 'Expiry Date'}</label>
              <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="w-full min-h-[44px] px-3 rounded-hk-sm bg-hk-surface2/60 border border-hk-border text-sm text-hk-text font-latin" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full" icon={<Plus className="w-4 h-4" />}>{t.common.add}</Button>
        </motion.form>

        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-hk-text">{t.onboarding.catalogImport}</h2>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-hk-muted absolute left-3 top-3" />
                <input type="search" value={catalogFilter} onChange={(e) => setCatalogFilter(e.target.value)} placeholder={t.common.search} className="w-full min-h-[38px] pl-8 pr-3 rounded-full bg-hk-surface2/60 border border-hk-border text-xs text-hk-text" />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {filteredCatalog.slice(0, 6).map((sample) => (
                <button key={sample.id} type="button" onClick={() => handleImportSample(sample)} className="min-h-[38px] px-3 py-1.5 rounded-full bg-hk-surface2 border border-hk-border hover:border-hk-primary text-xs font-semibold text-hk-text inline-flex items-center gap-1.5 transition-colors">
                  <Plus className="w-3.5 h-3.5 text-hk-primary" />
                  <span>{language === 'bn' ? sample.nameBn : sample.nameEn}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-hk-xl bg-hk-surface border border-hk-border p-5 shadow-hk-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-hk-text">{language === 'bn' ? 'বর্তমান স্টক তালিকা' : 'Opening Stock List'} ({products.length})</h2>
              <Button variant="primary" size="sm" onClick={() => { updateOwnerProgress({ onboardingCompleted: true, onboardingStep: 5 }); navigate('/dashboard', { replace: true }); }} icon={<ArrowRight className="w-4 h-4" />}>
                {t.onboarding.finishExistingSetup}
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-hk-muted border-b border-hk-border">
                  <tr>
                    <th className="py-2 pr-3">{language === 'bn' ? 'পণ্য' : 'Product'}</th>
                    <th className="py-2 px-3">{t.common.qty}</th>
                    <th className="py-2 px-3">{language === 'bn' ? 'ক্রয়/বিক্রয়' : 'Buy/Sell'}</th>
                    <th className="py-2 pl-3 text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hk-border/60">
                  {products.slice(0, 8).map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3 font-medium text-hk-text">{language === 'bn' ? p.nameBn : p.nameEn}</td>
                      <td className="py-2.5 px-3 font-latin">{getBranchQuantity(p, activeBranchId)}</td>
                      <td className="py-2.5 px-3 font-latin text-xs text-hk-muted">{formatBDT(p.purchasePrice, language, 0)} / {formatBDT(p.sellingPrice, language, 0)}</td>
                      <td className="py-2.5 pl-3 text-right">
                        <button type="button" onClick={() => deleteProduct(p.id)} aria-label="Remove product" className="p-2 rounded-full text-hk-danger hover:bg-hk-danger-soft">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const OnboardingPage: React.FC = () => {
  const { owner } = useApp();
  useEffect(() => {
    document.title = 'হালখাতা | দোকান সেটআপ';
  }, []);
  if (!owner) return <Navigate to="/auth" replace />;
  if (owner.onboardingCompleted) return <Navigate to="/dashboard" replace />;
  return (
    <AppShell>
      {owner.journey === 'new_owner' ? <NewShopOnboarding /> : <ExistingShopOnboarding />}
    </AppShell>
  );
};
