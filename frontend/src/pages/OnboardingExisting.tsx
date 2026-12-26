import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Store,
  MapPin,
  PackagePlus,
  ArrowRight,
  CheckCircle2,
  ThermometerSnowflake,
  Plus,
  Trash2,
  Calendar,
  CreditCard,
  Building2,
  AlertCircle,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useShopContext } from '@/hooks/useShopContext'
import { useLang } from '@/i18n'
import { api } from '@/lib/api'
import { hydrateOutletLedgerFromServer } from '@/lib/sync'
import { Card, Button, Badge } from '@/components/ui'
import { showSaveToast } from '@/components/motion'

interface OpeningStockDraft {
  product_name: string
  category: string
  unit: string
  quantity: number
  purchase_cost_bdt: string
  selling_price_bdt: string
  expiry_date: string
}

interface OpeningCreditDraft {
  customer_name: string
  customer_phone: string
  amount_bdt: string
  due_date: string
}

interface OpeningSupplierDraft {
  company_name: string
  supplier_name: string
  amount_bdt: string
  due_date: string
}

export default function OnboardingExisting() {
  const { user, completeOnboarding, refreshProfile } = useAuth()
  const { currentShop } = useShopContext()
  const { lang } = useLang()
  const navigate = useNavigate()

  const primaryBranch = user?.branches?.find((b) => b.is_primary) || user?.branches?.[0]
  const activeOutletId = currentShop?.id || primaryBranch?.outlet_id || primaryBranch?.id || ''

  const [businessStartDate, setBusinessStartDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  )
  const [stocks, setStocks] = useState<OpeningStockDraft[]>([])
  const [credits, setCredits] = useState<OpeningCreditDraft[]>([])
  const [suppliers, setSuppliers] = useState<OpeningSupplierDraft[]>([])
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [idempotencyKey] = useState<string>(() => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `OB-${crypto.randomUUID()}`.slice(0, 64)
    }
    return `OB-${Date.now()}`.slice(0, 64)
  })

  const addStockRow = () => {
    const exp = new Date()
    exp.setDate(exp.getDate() + 60)
    setStocks((prev) => [
      ...prev,
      {
        product_name: '',
        category: 'grain',
        unit: 'kg',
        quantity: 10,
        purchase_cost_bdt: '60',
        selling_price_bdt: '70',
        expiry_date: exp.toISOString().slice(0, 10),
      },
    ])
  }

  const addCreditRow = () => {
    setCredits((prev) => [
      ...prev,
      { customer_name: '', customer_phone: '', amount_bdt: '', due_date: '' },
    ])
  }

  const addSupplierRow = () => {
    setSuppliers((prev) => [
      ...prev,
      { company_name: '', supplier_name: '', amount_bdt: '', due_date: '' },
    ])
  }

  const handleSaveOpeningBalances = async (targetPath: '/inventory' | '/') => {
    setErrorMsg(null)
    if (!activeOutletId || !api.getAuthToken()) {
      setErrorMsg(
        lang === 'bn'
          ? 'প্রারম্ভিক হিসাব সংরক্ষণ করতে অনলাইন লগইন সেশন প্রয়োজন।'
          : 'Online authentication is required to save opening balances.'
      )
      return
    }

    const cleanStocks = stocks.filter((s) => s.product_name.trim())
    const cleanCredits = credits.filter((c) => c.customer_name.trim() && Number(c.amount_bdt) > 0)
    const cleanSuppliers = suppliers.filter(
      (d) => d.company_name.trim() && d.supplier_name.trim() && Number(d.amount_bdt) > 0
    )

    if (cleanStocks.length === 0 && cleanCredits.length === 0 && cleanSuppliers.length === 0) {
      // No opening entries entered; complete onboarding cleanly
      setSaving(true)
      try {
        await api.applyOpeningBalances(activeOutletId, {
          idempotency_key: idempotencyKey,
          business_start_date: businessStartDate,
          opening_stocks: [],
          opening_customer_credits: [],
          opening_supplier_dues: [],
        })
        await refreshProfile()
        navigate(targetPath, { replace: true })
      } catch (err: any) {
        setErrorMsg(err?.detail || err?.message || 'Failed to save opening settings.')
      } finally {
        setSaving(false)
      }
      return
    }

    setSaving(true)
    try {
      await api.applyOpeningBalances(activeOutletId, {
        idempotency_key: idempotencyKey,
        business_start_date: businessStartDate,
        opening_stocks: cleanStocks.map((s) => ({
          product_name: s.product_name.trim(),
          product_name_bn: s.product_name.trim(),
          category: s.category,
          unit: s.unit,
          quantity: Number(s.quantity),
          purchase_cost_bdt: s.purchase_cost_bdt,
          selling_price_bdt: s.selling_price_bdt,
          expiry_date: s.expiry_date,
        })),
        opening_customer_credits: cleanCredits.map((c) => ({
          customer_name: c.customer_name.trim(),
          customer_phone: c.customer_phone.trim() || undefined,
          amount_bdt: c.amount_bdt,
          due_date: c.due_date || undefined,
        })),
        opening_supplier_dues: cleanSuppliers.map((d) => ({
          company_name: d.company_name.trim(),
          supplier_name: d.supplier_name.trim(),
          amount_bdt: d.amount_bdt,
          due_date: d.due_date || undefined,
        })),
      })

      if (user?.id) {
        await hydrateOutletLedgerFromServer(user.id, activeOutletId).catch(() => {})
      }
      await refreshProfile()
      window.dispatchEvent(new Event('haalkhata:data-updated'))
      showSaveToast(
        lang === 'bn'
          ? 'প্রারম্ভিক স্টক ও ব্যালেন্স সফলভাবে সংরক্ষিত হয়েছে ✓'
          : 'Opening stock & balances saved ✓'
      )
      navigate(targetPath, { replace: true })
    } catch (err: any) {
      setErrorMsg(err?.detail || err?.message || 'Failed to persist opening balances.')
    } finally {
      setSaving(false)
    }
  }

  const handleSkipToDashboard = async () => {
    setSaving(true)
    setErrorMsg(null)
    try {
      const res = await completeOnboarding()
      if (!res.success) {
        setErrorMsg(res.error || 'Could not complete onboarding.')
        return
      }
      navigate('/', { replace: true })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 py-4">
      <Card className="p-6 border-2 border-brand-yellow/60 bg-gradient-to-br from-amber-50/70 to-white dark:from-amber-950/25 dark:to-card space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-hk-primary text-hk-primaryText flex items-center justify-center shadow-hk-sm">
              <Store className="w-6 h-6" />
            </div>
            <div>
              <Badge variant="success">
                {lang === 'bn' ? 'বিদ্যমান দোকানদার যাত্রা (Existing Shopkeeper)' : 'Existing Shopkeeper Onboarding'}
              </Badge>
              <h1 className="text-xl sm:text-2xl font-extrabold text-brand-brown dark:text-brand-cream mt-1">
                {lang === 'bn'
                  ? `স্বাগতম, ${user?.shopName || 'আপনার দোকান'}!`
                  : `Welcome, ${user?.shopName || 'Your Shop'}!`}
              </h1>
            </div>
          </div>
        </div>

        <p className="text-sm text-brand-brown/80 dark:text-brand-cream/80 leading-relaxed">
          {lang === 'bn'
            ? 'আপনার বিদ্যমান দোকানের প্রোফাইল তৈরি হয়েছে। হালখাতায় আজকের শুরুর তারিখে বর্তমান হাতে থাকা স্টক, কাস্টমারের আগের বাকি এবং ডিলার দেনা "প্রারম্ভিক ব্যালেন্স (Opening Balance)" হিসেবে যুক্ত করতে পারেন — কোনো কাল্পনিক অতীত বিক্রি তৈরি করা হবে না।'
            : 'Your existing shop profile is ready. Optionally record your current stock on hand, existing customer dues, and supplier payables as clearly marked Opening Balances from your chosen starting date — no fabricated historical sales will be generated.'}
        </p>

        {primaryBranch && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-white/80 dark:bg-black/30 border border-border text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-brand-orange shrink-0 mt-0.5" />
              <div>
                <div className="text-text-secondary">
                  {lang === 'bn' ? 'ঢাকা পাইলট জোন ও এলাকা' : 'Location'}
                </div>
                <div className="font-bold text-text">
                  {primaryBranch.zone_id ? `${primaryBranch.zone_id} (${primaryBranch.zone_name})` : primaryBranch.district}
                  {primaryBranch.neighbourhood ? ` • ${primaryBranch.neighbourhood}` : ''}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-text-secondary">
                {lang === 'bn' ? 'দোকানের ধরন' : 'Shop Profile'}
              </div>
              <div className="font-bold text-text flex items-center gap-2 flex-wrap">
                <span>{primaryBranch.area_type || 'Mixed-income urban neighbourhoods'}</span>
                {primaryBranch.business_size && <Badge variant="info">{primaryBranch.business_size}</Badge>}
                {primaryBranch.has_refrigeration && (
                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                    <ThermometerSnowflake className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'ফ্রিজ আছে' : 'Refrigeration'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Business Starting Date */}
        <div className="p-4 rounded-2xl bg-white dark:bg-black/20 border border-border space-y-2">
          <label className="text-xs font-bold text-brand-brown dark:text-brand-cream flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-brand-orange" />
            <span>{lang === 'bn' ? 'হালখাতা হিসাব শুরুর তারিখ (Starting Date)' : 'Haalkhata Accounting Start Date'}</span>
          </label>
          <input
            type="date"
            value={businessStartDate}
            onChange={(e) => setBusinessStartDate(e.target.value)}
            className="w-full sm:w-64 px-3 py-2 rounded-xl border border-border bg-input text-sm font-semibold"
          />
          <p className="text-[11px] text-text-secondary">
            {lang === 'bn'
              ? 'নিচের সকল এন্ট্রি এই তারিখের প্রারম্ভিক ব্যালেন্স (Opening Balance) হিসেবে চিহ্নিত থাকবে।'
              : 'All entries added below will be explicitly flagged as Opening Balances as of this date.'}
          </p>
        </div>

        {/* Section 1: Opening Inventory (Optional) */}
        <div className="p-4 rounded-2xl bg-white dark:bg-black/20 border border-border space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <PackagePlus className="w-4 h-4 text-brand-orange" />
              <h3 className="text-sm font-bold text-text">
                {lang === 'bn' ? '১. প্রারম্ভিক মজুদ পণ্য (ঐচ্ছিক)' : '1. Opening Stock on Hand (Optional)'}
              </h3>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={addStockRow} className="text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'পণ্য যোগ করুন' : 'Add Product'}</span>
            </Button>
          </div>

          {stocks.map((st, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-6 gap-2 p-3 rounded-xl bg-amber-50/40 dark:bg-white/5 border border-border text-xs">
              <input
                type="text"
                placeholder={lang === 'bn' ? 'পণ্যের নাম *' : 'Product name *'}
                value={st.product_name}
                onChange={(e) => {
                  const next = [...stocks]
                  next[idx].product_name = e.target.value
                  setStocks(next)
                }}
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <input
                type="number"
                min="1"
                placeholder="Qty"
                value={st.quantity}
                onChange={(e) => {
                  const next = [...stocks]
                  next[idx].quantity = Number(e.target.value)
                  setStocks(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Cost ৳"
                value={st.purchase_cost_bdt}
                onChange={(e) => {
                  const next = [...stocks]
                  next[idx].purchase_cost_bdt = e.target.value
                  setStocks(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <input
                type="number"
                min="1"
                step="0.01"
                placeholder="Sell ৳"
                value={st.selling_price_bdt}
                onChange={(e) => {
                  const next = [...stocks]
                  next[idx].selling_price_bdt = e.target.value
                  setStocks(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <div className="flex items-center gap-1">
                <input
                  type="date"
                  value={st.expiry_date}
                  onChange={(e) => {
                    const next = [...stocks]
                    next[idx].expiry_date = e.target.value
                    setStocks(next)
                  }}
                  className="w-full px-2 py-1.5 rounded-lg border border-border bg-input"
                />
                <button type="button" onClick={() => setStocks(stocks.filter((_, i) => i !== idx))} className="text-red-500 p-1">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Section 2: Opening Customer Dues (Optional) */}
        <div className="p-4 rounded-2xl bg-white dark:bg-black/20 border border-border space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-bold text-text">
                {lang === 'bn' ? '২. কাস্টমারের প্রারম্ভিক বাকি (ঐচ্ছিক)' : '2. Opening Customer Receivables (Optional)'}
              </h3>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={addCreditRow} className="text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'বাকি যোগ করুন' : 'Add Customer Due'}</span>
            </Button>
          </div>

          {credits.map((cr, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-amber-50/40 dark:bg-white/5 border border-border text-xs">
              <input
                type="text"
                placeholder={lang === 'bn' ? 'গ্রাহকের নাম *' : 'Customer name *'}
                value={cr.customer_name}
                onChange={(e) => {
                  const next = [...credits]
                  next[idx].customer_name = e.target.value
                  setCredits(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <input
                type="text"
                placeholder={lang === 'bn' ? 'মোবাইল' : 'Phone'}
                value={cr.customer_phone}
                onChange={(e) => {
                  const next = [...credits]
                  next[idx].customer_phone = e.target.value
                  setCredits(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <input
                type="number"
                min="1"
                step="0.01"
                placeholder={lang === 'bn' ? 'বাকি টাকা (৳) *' : 'Due Amount ৳ *'}
                value={cr.amount_bdt}
                onChange={(e) => {
                  const next = [...credits]
                  next[idx].amount_bdt = e.target.value
                  setCredits(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <div className="flex items-center gap-1">
                <input
                  type="date"
                  value={cr.due_date}
                  onChange={(e) => {
                    const next = [...credits]
                    next[idx].due_date = e.target.value
                    setCredits(next)
                  }}
                  className="w-full px-2 py-1.5 rounded-lg border border-border bg-input"
                />
                <button type="button" onClick={() => setCredits(credits.filter((_, i) => i !== idx))} className="text-red-500 p-1">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Section 3: Opening Supplier Payables (Optional) */}
        <div className="p-4 rounded-2xl bg-white dark:bg-black/20 border border-border space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-text">
                {lang === 'bn' ? '৩. ডিলার/মহাজনের প্রারম্ভিক দেনা (ঐচ্ছিক)' : '3. Opening Supplier Payables (Optional)'}
              </h3>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={addSupplierRow} className="text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'দেনা যোগ করুন' : 'Add Supplier Payable'}</span>
            </Button>
          </div>

          {suppliers.map((sup, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-amber-50/40 dark:bg-white/5 border border-border text-xs">
              <input
                type="text"
                placeholder={lang === 'bn' ? 'কোম্পানি / প্রতিষ্ঠান *' : 'Company name *'}
                value={sup.company_name}
                onChange={(e) => {
                  const next = [...suppliers]
                  next[idx].company_name = e.target.value
                  setSuppliers(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <input
                type="text"
                placeholder={lang === 'bn' ? 'ডিলারের নাম *' : 'Supplier name *'}
                value={sup.supplier_name}
                onChange={(e) => {
                  const next = [...suppliers]
                  next[idx].supplier_name = e.target.value
                  setSuppliers(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <input
                type="number"
                min="1"
                step="0.01"
                placeholder={lang === 'bn' ? 'দেনা (৳) *' : 'Amount ৳ *'}
                value={sup.amount_bdt}
                onChange={(e) => {
                  const next = [...suppliers]
                  next[idx].amount_bdt = e.target.value
                  setSuppliers(next)
                }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-input"
              />
              <div className="flex items-center gap-1">
                <input
                  type="date"
                  value={sup.due_date}
                  onChange={(e) => {
                    const next = [...suppliers]
                    next[idx].due_date = e.target.value
                    setSuppliers(next)
                  }}
                  className="w-full px-2 py-1.5 rounded-lg border border-border bg-input"
                />
                <button type="button" onClick={() => setSuppliers(suppliers.filter((_, i) => i !== idx))} className="text-red-500 p-1">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="pt-2 flex flex-col sm:flex-row gap-3">
          <Button
            onClick={() => handleSaveOpeningBalances('/')}
            disabled={saving}
            variant="primary"
            className="flex items-center justify-center gap-2 font-bold"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {saving
                ? lang === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...'
                : lang === 'bn'
                ? 'প্রারম্ভিক হিসাব সংরক্ষণ করে ড্যাশবোর্ডে যান'
                : 'Save Opening Balances & Go to Dashboard'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </Button>

          <Button
            onClick={() => handleSaveOpeningBalances('/inventory')}
            disabled={saving}
            variant="outline"
            className="flex items-center justify-center gap-2 font-bold"
          >
            <PackagePlus className="w-4 h-4" />
            <span>{lang === 'bn' ? 'ইনভেন্টরিতে গিয়ে পণ্য যোগ করুন' : 'Continue to Inventory Setup'}</span>
          </Button>

          <Button
            onClick={handleSkipToDashboard}
            disabled={saving}
            variant="ghost"
            className="text-xs font-semibold"
          >
            {lang === 'bn' ? 'পরে যোগ করব (এখন ড্যাশবোর্ডে যান)' : 'Skip for now'}
          </Button>
        </div>
      </Card>
    </div>
  )
}
