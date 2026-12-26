// Smart Digital Ledger & Hybrid Baki Management — Authoritative SQLite + Offline-First Sync Queue
import { useState, useMemo, useEffect, useCallback } from 'react'
import {
  CreditCard,
  Plus,
  Check,
  Search,
  MessageSquare,
  Send,
  Copy,
  Phone,
  Building2,
  TrendingDown,
  FileText,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  User,
} from 'lucide-react'
import { isBefore, parseISO } from 'date-fns'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { useShopContext } from '@/hooks/useShopContext'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useCredits, useSupplierDues, useExpenses, useOutbox, useSales } from '@/db/hooks'
import {
  addCredit,
  addExpenseOffline,
  addSupplierDueOffline,
  queueCreditPaymentOffline,
  queueSupplierPaymentOffline,
} from '@/db/mutations'
import {
  computeHybridCreditBreakdown,
  computeHybridExpenseBreakdown,
  computeHybridSupplierDueBreakdown,
  hydrateOutletLedgerFromServer,
  resolveConflictAcceptServer,
  syncPendingOutbox,
} from '@/lib/sync'
import { api, ApiError, getAuditedOutletId, type DashboardSummaryResponse } from '@/lib/api'
import { Card, Button, Badge, Modal, EmptyState, DemoBadge } from '@/components/ui'
import { AnimatedNumber, SwipeRow, CheckDraw, Stagger, showSaveToast } from '@/components/motion'
import { formatCustomerSmsReminder } from '@/mock/haalkhataFeatures'
import type { Credit, Expense, SupplierDue } from '@/types'

function newIdemKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`.slice(0, 64)
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`.slice(0, 64)
}

export default function CreditPage() {
  const { t, lang, formatNum, formatCurrency } = useLang()
  const { user, sessionMode, invalidateSession } = useAuth()
  const { currentShop, lastSyncAt, setLastSyncAt } = useShopContext()
  const isOnline = useOnlineStatus()

  const shopId = currentShop?.id || ''
  const outletId = getAuditedOutletId(shopId)
  const isBackendOnline = Boolean(
    isOnline && outletId && api.getAuthToken() && sessionMode === 'online_verified'
  )

  const rawCredits = useCredits(shopId, user?.id) as Credit[] | undefined
  const rawSupplierDues = useSupplierDues(shopId, user?.id) as SupplierDue[] | undefined
  const rawExpenses = useExpenses(shopId, user?.id) as Expense[] | undefined
  const rawSales = useSales(shopId, 30, user?.id)
  const outboxEntries = useOutbox(user?.id, shopId) || []

  const credits = rawCredits || []
  const supplierDues = rawSupplierDues || []
  const expenses = rawExpenses || []
  const sales = rawSales || []

  const [ledgerTab, setLedgerTab] = useState<'customer' | 'supplier' | 'cashbook' | 'statement'>('customer')
  const [searchQuery, setSearchQuery] = useState('')
  const [filterPaid, setFilterPaid] = useState<'all' | 'unpaid' | 'paid'>('unpaid')

  // Sync & Backend Loading State
  const [ledgerLoading, setLedgerLoading] = useState(false)
  const [ledgerError, setLedgerError] = useState<string | null>(null)
  const [syncingNow, setSyncingNow] = useState(false)
  const [backendSummary, setBackendSummary] = useState<DashboardSummaryResponse | null>(null)

  // Add Credit Modal
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [amount, setAmount] = useState<number>(500)
  const [description, setDescription] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [isSavingCredit, setIsSavingCredit] = useState(false)

  // Customer Payment Modal
  const [isPayModalOpen, setIsPayModalOpen] = useState(false)
  const [selectedCreditForPay, setSelectedCreditForPay] = useState<Credit | null>(null)
  const [partialPayAmount, setPartialPayAmount] = useState<number>(0)
  const [isPayingCredit, setIsPayingCredit] = useState(false)

  // SMS Modal
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false)
  const [selectedCreditForSms, setSelectedCreditForSms] = useState<Credit | null>(null)
  const [smsPhone, setSmsPhone] = useState('')
  const [smsTone, setSmsTone] = useState<'friendly' | 'urgent'>('friendly')
  const [smsCustomText, setSmsCustomText] = useState('')

  // Add Supplier Due Modal
  const [isAddSupplierModalOpen, setIsAddSupplierModalOpen] = useState(false)
  const [supName, setSupName] = useState('')
  const [supCompany, setSupCompany] = useState('')
  const [supPhone, setSupPhone] = useState('')
  const [supAmount, setSupAmount] = useState<number>(1000)
  const [supDueDate, setSupDueDate] = useState('')
  const [supNote, setSupNote] = useState('')
  const [isSavingSupplier, setIsSavingSupplier] = useState(false)

  // Supplier Payment Modal
  const [isSupplierPayModalOpen, setIsSupplierPayModalOpen] = useState(false)
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierDue | null>(null)
  const [supplierPayAmount, setSupplierPayAmount] = useState<number>(0)
  const [isPayingSupplier, setIsPayingSupplier] = useState(false)

  // Expense Modal
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false)
  const [expTitle, setExpTitle] = useState('')
  const [expCategory, setExpCategory] = useState<Expense['category']>('rent')
  const [expAmount, setExpAmount] = useState<number>(500)
  const [expNote, setExpNote] = useState('')
  const [isSavingExpense, setIsSavingExpense] = useState(false)

  const refreshFromServer = useCallback(async () => {
    if (!user?.id || !outletId || !api.getAuthToken() || !isOnline) {
      setLedgerLoading(false)
      return
    }
    setLedgerLoading(true)
    setLedgerError(null)
    try {
      await hydrateOutletLedgerFromServer(user.id, outletId)
      const dash = await api.dashboardSummary(outletId).catch(() => null)
      setBackendSummary(dash)
      setLastSyncAt(new Date())
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        invalidateSession('আপনার লগইন সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।')
        return
      }
      setLedgerError(err?.detail || err?.message || 'Could not reach ledger server')
    } finally {
      setLedgerLoading(false)
    }
  }, [user?.id, outletId, isOnline, invalidateSession, setLastSyncAt])

  useEffect(() => {
    refreshFromServer()
  }, [refreshFromServer])

  const handleSyncOutbox = async () => {
    if (!user?.id || !outletId || !isBackendOnline || syncingNow) return
    setSyncingNow(true)
    setLedgerError(null)
    try {
      const res = await syncPendingOutbox(user.id, outletId)
      const dash = await api.dashboardSummary(outletId).catch(() => null)
      setBackendSummary(dash)
      setLastSyncAt(new Date())
      window.dispatchEvent(new Event('haalkhata:data-updated'))
      if (res.conflictCount > 0 || res.failedCount > 0) {
        showSaveToast(
          lang === 'bn'
            ? `সিঙ্ক সম্পন্ন: ${res.syncedCount} সফল, ${res.conflictCount} কনফ্লিক্ট, ${res.failedCount} ব্যর্থ`
            : `Sync result: ${res.syncedCount} synced, ${res.conflictCount} conflicts, ${res.failedCount} failed`
        )
      } else {
        showSaveToast(
          lang === 'bn'
            ? `সকল বকেয়া হিসাব সার্ভারে সিঙ্ক হয়েছে ✓`
            : `Ledger synced with server ✓`
        )
      }
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        invalidateSession('সেশনের মেয়াদ শেষ হয়েছে। পুনরায় লগইন করুন।')
        return
      }
      setLedgerError(err?.detail || err?.message || 'Sync failed')
    } finally {
      setSyncingNow(false)
    }
  }

  // Hybrid Balance Breakdowns (Strictly separate Server-Verified vs Local Pending)
  const creditBreakdown = useMemo(
    () => computeHybridCreditBreakdown(credits, outboxEntries),
    [credits, outboxEntries]
  )
  const supplierBreakdown = useMemo(
    () => computeHybridSupplierDueBreakdown(supplierDues, outboxEntries),
    [supplierDues, outboxEntries]
  )
  const expenseBreakdown = useMemo(
    () => computeHybridExpenseBreakdown(expenses, outboxEntries),
    [expenses, outboxEntries]
  )

  const totalPendingCount =
    creditBreakdown.pendingCount + supplierBreakdown.pendingCount + expenseBreakdown.pendingCount
  const totalConflictCount =
    creditBreakdown.conflictCount + supplierBreakdown.conflictCount + expenseBreakdown.conflictCount
  const totalFailedCount =
    creditBreakdown.failedCount + supplierBreakdown.failedCount + expenseBreakdown.failedCount

  const conflicts = useMemo(
    () => outboxEntries.filter((e) => e.status === 'CONFLICT'),
    [outboxEntries]
  )

  const totalCashSalesSum = useMemo(() => {
    if (backendSummary && backendSummary.cash_sales_bdt !== undefined) {
      return Number(backendSummary.cash_sales_bdt)
    }
    return sales.reduce(
      (sum, s: any) =>
        sum + Number((s.totalAmount ?? s.totalPrice ?? s.quantity * (s.pricePerUnit || 0)) || 0),
      0
    )
  }, [backendSummary, sales])

  const netCashBalance = totalCashSalesSum - expenseBreakdown.estimatedTotalBdt

  // Filtered Credits
  const filteredCredits = useMemo(() => {
    return credits
      .filter((c) => !c.deleted)
      .filter((c) => {
        if (filterPaid === 'unpaid' && c.isPaid) return false
        if (filterPaid === 'paid' && !c.isPaid) return false
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase()
          const match =
            c.customerName?.toLowerCase().includes(q) ||
            c.description?.toLowerCase().includes(q) ||
            c.customerPhone?.includes(searchQuery)
          if (!match) return false
        }
        return true
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }, [credits, filterPaid, searchQuery])

  const handleOpenAddModal = () => {
    setCustomerName('')
    setCustomerPhone('')
    setAmount(500)
    setDescription('')
    setDueDate('')
    setIsModalOpen(true)
  }

  const handleSaveCredit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customerName.trim() || amount <= 0 || !shopId || !user?.id || isSavingCredit) return

    setIsSavingCredit(true)
    const idem = newIdemKey('CRD')
    try {
      if (isBackendOnline && outletId) {
        await api.createCredit(outletId, {
          idempotency_key: idem,
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim() || undefined,
          amount_bdt: Number(amount),
          description: description.trim() || undefined,
          due_date: dueDate || undefined,
        })
        await hydrateOutletLedgerFromServer(user.id, outletId)
        window.dispatchEvent(new Event('haalkhata:data-updated'))
        showSaveToast(lang === 'bn' ? 'বাকির হিসাব সার্ভারে সংরক্ষিত হয়েছে ✓' : 'Credit saved on server ✓')
      } else {
        await addCredit({
          shopId,
          userId: user.id,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || undefined,
          amount: Number(amount),
          description: description.trim(),
          dueDate: dueDate || undefined,
          isPaid: 0,
          idempotencyKey: idem,
          syncStatus: 'PENDING',
          createdAt: new Date().toISOString(),
        })
        showSaveToast(
          lang === 'bn'
            ? 'অফলাইন বাকি এন্ট্রি পেন্ডিং কিউতে সংরক্ষিত হয়েছে (সিঙ্ক অপেক্ষমাণ)'
            : 'Saved offline as PENDING sync'
        )
      }
      setIsModalOpen(false)
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 0) {
        await addCredit({
          shopId,
          userId: user.id,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || undefined,
          amount: Number(amount),
          description: description.trim(),
          dueDate: dueDate || undefined,
          isPaid: 0,
          idempotencyKey: idem,
          syncStatus: 'PENDING',
          createdAt: new Date().toISOString(),
        })
        setIsModalOpen(false)
        showSaveToast(lang === 'bn' ? 'নেটওয়ার্ক না থাকায় অফলাইন পেন্ডিং হিসাবে রাখা হয়েছে' : 'Saved offline as PENDING')
      } else {
        showSaveToast(err?.detail || err?.message || 'Failed to save credit')
      }
    } finally {
      setIsSavingCredit(false)
    }
  }

  const handleOpenPaymentModal = (c: Credit) => {
    setSelectedCreditForPay(c)
    setPartialPayAmount(c.amount)
    setIsPayModalOpen(true)
  }

  const handleConfirmCustomerPayment = async () => {
    if (!selectedCreditForPay || partialPayAmount <= 0 || !user?.id || isPayingCredit) return

    setIsPayingCredit(true)
    const idem = newIdemKey('CRDPAY')
    try {
      if (isBackendOnline && outletId && !selectedCreditForPay.id.startsWith('loc-')) {
        await api.payCredit(outletId, selectedCreditForPay.id, {
          idempotency_key: idem,
          amount_bdt: Number(partialPayAmount),
          expected_version: selectedCreditForPay.version ?? 1,
          note:
            partialPayAmount >= selectedCreditForPay.amount
              ? 'Full settlement'
              : `Partial payment ৳${partialPayAmount}`,
        })
        await hydrateOutletLedgerFromServer(user.id, outletId)
        window.dispatchEvent(new Event('haalkhata:data-updated'))
        showSaveToast(lang === 'bn' ? 'বকেয়া পরিশোধ সার্ভারে সংরক্ষিত হয়েছে ✓' : 'Payment verified by server ✓')
      } else {
        await queueCreditPaymentOffline({
          credit: selectedCreditForPay,
          paymentAmount: Number(partialPayAmount),
        })
        showSaveToast(lang === 'bn' ? 'অফলাইন পরিশোধ পেন্ডিং কিউতে যুক্ত হয়েছে' : 'Offline payment queued (PENDING)')
      }
      setIsPayModalOpen(false)
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409) {
        await hydrateOutletLedgerFromServer(user.id, outletId || shopId)
        showSaveToast(
          lang === 'bn'
            ? 'কনফ্লিক্ট: অন্য কোথাও হিসাবটি আপডেট হয়েছে, সার্ভার থেকে রিফ্রেশ করা হয়েছে।'
            : 'Version conflict detected — refreshed latest record from server.'
        )
        setIsPayModalOpen(false)
      } else {
        showSaveToast(err?.detail || err?.message || 'Payment failed')
      }
    } finally {
      setIsPayingCredit(false)
    }
  }

  const handleOpenSmsModal = (c: Credit) => {
    setSelectedCreditForSms(c)
    const phone = c.customerPhone || ''
    setSmsPhone(phone)
    const isOverdue = !c.isPaid && c.dueDate && isBefore(parseISO(c.dueDate), new Date())
    const initialTone: 'friendly' | 'urgent' = isOverdue ? 'urgent' : 'friendly'
    setSmsTone(initialTone)
    setSmsCustomText(
      formatCustomerSmsReminder({
        customerName: c.customerName,
        dueAmount: c.amount,
        shopName: currentShop?.name || 'হালখাতা স্টোর',
        dueDate: c.dueDate,
        tone: initialTone,
      })
    )
    setIsSmsModalOpen(true)
  }

  const handleToneChange = (newTone: 'friendly' | 'urgent') => {
    if (!selectedCreditForSms) return
    setSmsTone(newTone)
    setSmsCustomText(
      formatCustomerSmsReminder({
        customerName: selectedCreditForSms.customerName,
        dueAmount: selectedCreditForSms.amount,
        shopName: currentShop?.name || 'হালখাতা স্টোর',
        dueDate: selectedCreditForSms.dueDate,
        tone: newTone,
      })
    )
  }

  const handleSendSms = async () => {
    if (!selectedCreditForSms || !user?.id) return
    const phone = smsPhone.trim()
    const cleanPhone = phone.replace(/[^0-9+]/g, '')

    try {
      if (isBackendOnline && outletId && !selectedCreditForSms.id.startsWith('loc-')) {
        await api.logCreditSms(outletId, selectedCreditForSms.id, phone || undefined)
        await hydrateOutletLedgerFromServer(user.id, outletId)
      }
      if (cleanPhone) {
        window.open(`sms:${cleanPhone}?body=${encodeURIComponent(smsCustomText)}`, '_blank')
      }
      showSaveToast(
        lang === 'bn'
          ? `${selectedCreditForSms.customerName}-কে এসএমএস তাগাদা প্রস্তুত করা হয়েছে ✓`
          : `SMS reminder logged for ${selectedCreditForSms.customerName} ✓`
      )
      setIsSmsModalOpen(false)
    } catch (err: any) {
      showSaveToast(err?.detail || err?.message || 'Failed to log SMS')
    }
  }

  const handleSaveSupplierDue = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supName.trim() || !supCompany.trim() || supAmount <= 0 || !shopId || !user?.id || isSavingSupplier) return

    setIsSavingSupplier(true)
    const idem = newIdemKey('DUE')
    try {
      if (isBackendOnline && outletId) {
        await api.createSupplierDue(outletId, {
          idempotency_key: idem,
          supplier_name: supName.trim(),
          company_name: supCompany.trim(),
          supplier_phone: supPhone.trim() || undefined,
          amount_bdt: Number(supAmount),
          due_date: supDueDate || undefined,
          note: supNote.trim() || undefined,
        })
        await hydrateOutletLedgerFromServer(user.id, outletId)
        window.dispatchEvent(new Event('haalkhata:data-updated'))
        showSaveToast(lang === 'bn' ? 'সাপ্লায়ার দেনা সার্ভারে সংরক্ষিত হয়েছে ✓' : 'Supplier payable saved ✓')
      } else {
        await addSupplierDueOffline({
          shopId,
          userId: user.id,
          supplierName: supName.trim(),
          companyName: supCompany.trim(),
          supplierPhone: supPhone.trim() || undefined,
          amount: Number(supAmount),
          paidAmount: 0,
          dueDate: supDueDate || undefined,
          status: 'unpaid',
          note: supNote.trim() || undefined,
          idempotencyKey: idem,
          syncStatus: 'PENDING',
          createdAt: new Date().toISOString(),
        })
        showSaveToast(lang === 'bn' ? 'অফলাইন ডিলার দেনা পেন্ডিং হিসাবে সংরক্ষিত হয়েছে' : 'Supplier due queued (PENDING)')
      }
      setIsAddSupplierModalOpen(false)
      setSupName('')
      setSupCompany('')
      setSupPhone('')
      setSupNote('')
    } catch (err: any) {
      showSaveToast(err?.detail || err?.message || 'Failed to save supplier payable')
    } finally {
      setIsSavingSupplier(false)
    }
  }

  const handleRecordSupplierPayment = async () => {
    if (!selectedSupplier || supplierPayAmount <= 0 || !user?.id || isPayingSupplier) return

    setIsPayingSupplier(true)
    const idem = newIdemKey('DUEPAY')
    try {
      if (isBackendOnline && outletId && !selectedSupplier.id.startsWith('loc-')) {
        await api.paySupplierDue(outletId, selectedSupplier.id, {
          idempotency_key: idem,
          amount_bdt: Number(supplierPayAmount),
          expected_version: selectedSupplier.version ?? 1,
        })
        await hydrateOutletLedgerFromServer(user.id, outletId)
        window.dispatchEvent(new Event('haalkhata:data-updated'))
        showSaveToast(lang === 'bn' ? 'ডিলার পরিশোধ সার্ভারে রেকর্ড হয়েছে ✓' : 'Supplier payment saved ✓')
      } else {
        await queueSupplierPaymentOffline({
          due: selectedSupplier,
          paymentAmount: Number(supplierPayAmount),
        })
        showSaveToast(lang === 'bn' ? 'অফলাইন পরিশোধ পেন্ডিং কিউতে যুক্ত হয়েছে' : 'Supplier payment queued (PENDING)')
      }
      setIsSupplierPayModalOpen(false)
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409) {
        await hydrateOutletLedgerFromServer(user.id, outletId || shopId)
        showSaveToast('কনফ্লিক্ট: সার্ভার থেকে সর্বশেষ তথ্য লোড করা হয়েছে।')
        setIsSupplierPayModalOpen(false)
      } else {
        showSaveToast(err?.detail || err?.message || 'Failed to record supplier payment')
      }
    } finally {
      setIsPayingSupplier(false)
    }
  }

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!expTitle.trim() || expAmount <= 0 || !shopId || !user?.id || isSavingExpense) return

    setIsSavingExpense(true)
    const idem = newIdemKey('EXP')
    const todayStr = new Date().toISOString().slice(0, 10)
    try {
      if (isBackendOnline && outletId) {
        await api.createExpense(outletId, {
          idempotency_key: idem,
          title: expTitle.trim(),
          category: expCategory,
          amount_bdt: Number(expAmount),
          expense_date: todayStr,
          note: expNote.trim() || undefined,
        })
        await hydrateOutletLedgerFromServer(user.id, outletId)
        window.dispatchEvent(new Event('haalkhata:data-updated'))
        showSaveToast(lang === 'bn' ? 'দোকান খরচ সার্ভারে সংরক্ষিত হয়েছে ✓' : 'Expense saved on server ✓')
      } else {
        await addExpenseOffline({
          shopId,
          userId: user.id,
          title: expTitle.trim(),
          category: expCategory,
          amount: Number(expAmount),
          date: todayStr,
          note: expNote.trim() || undefined,
          idempotencyKey: idem,
          syncStatus: 'PENDING',
          createdAt: new Date().toISOString(),
        })
        showSaveToast(lang === 'bn' ? 'অফলাইন খরচ পেন্ডিং কিউতে সংরক্ষিত হয়েছে' : 'Expense saved offline (PENDING)')
      }
      setIsExpenseModalOpen(false)
      setExpTitle('')
      setExpNote('')
    } catch (err: any) {
      showSaveToast(err?.detail || err?.message || 'Failed to save expense')
    } finally {
      setIsSavingExpense(false)
    }
  }

  const dataSource: 'backend' | 'local' | 'loading' | 'error' = ledgerLoading
    ? 'loading'
    : ledgerError
    ? 'error'
    : isBackendOnline
    ? 'backend'
    : 'local'

  return (
    <div className="space-y-6">
      {/* Header & Sync Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-brand-brown dark:text-brand-cream">
              {lang === 'bn'
                ? '📒 হালখাতা স্মার্ট ডিজিটাল লেজার ও খাতা'
                : '📒 Haalkhata Hybrid Digital Ledger'}
            </h1>
            <DemoBadge source={dataSource} outletId={outletId} error={ledgerError} onRetry={refreshFromServer} />
          </div>
          <p className="text-sm text-brand-brown/70 dark:text-brand-cream/70 mt-1">
            {lang === 'bn'
              ? 'কাস্টমার বাকি, মহাজন ও সাপ্লায়ার দেনা-পাওনা এবং দোকান খরচের সার্ভার-যাচাইকৃত হিসাব'
              : 'Outlet-isolated customer dues, supplier payables, and expenses with offline-first sync'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(totalPendingCount > 0 || totalFailedCount > 0 || !isOnline) && (
            <Button
              onClick={handleSyncOutbox}
              disabled={!isBackendOnline || syncingNow}
              variant="outline"
              className="text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
              <span>
                {syncingNow
                  ? lang === 'bn' ? 'সিঙ্ক হচ্ছে...' : 'Syncing...'
                  : lang === 'bn' ? `সিঙ্ক করুন (${formatNum(totalPendingCount + totalFailedCount)})` : `Sync (${totalPendingCount + totalFailedCount})`}
              </span>
            </Button>
          )}

          {ledgerTab === 'customer' && (
            <Button
              onClick={handleOpenAddModal}
              disabled={!shopId}
              className="bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold flex items-center gap-1.5 px-4 py-2.5 rounded-xl shadow-sm text-xs sm:text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>{t.credit.addCredit}</span>
            </Button>
          )}

          {ledgerTab === 'supplier' && (
            <Button
              onClick={() => setIsAddSupplierModalOpen(true)}
              disabled={!shopId}
              className="bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold flex items-center gap-1.5 px-4 py-2.5 rounded-xl shadow-sm text-xs sm:text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'bn' ? 'নতুন ডিলার দেনা' : 'Add Supplier Due'}</span>
            </Button>
          )}

          {ledgerTab === 'cashbook' && (
            <Button
              onClick={() => setIsExpenseModalOpen(true)}
              disabled={!shopId}
              className="bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold flex items-center gap-1.5 px-4 py-2.5 rounded-xl shadow-sm text-xs"
            >
              <TrendingDown className="w-4 h-4 text-red-600" />
              <span>{lang === 'bn' ? 'নতুন খরচ লিখুন' : 'Add Expense'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Sync Provenance & Conflict Banner */}
      {(totalPendingCount > 0 || totalConflictCount > 0 || totalFailedCount > 0 || !isOnline || lastSyncAt) && (
        <Card className="p-3.5 border border-amber-300/70 bg-amber-50/60 dark:bg-amber-950/25 flex flex-col gap-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {!isOnline ? (
                <Badge variant="warning" className="gap-1">
                  <CloudOff className="w-3 h-3" />
                  <span>অফলাইন মোড (ক্যাশ + লোকাল পেন্ডিং)</span>
                </Badge>
              ) : totalPendingCount > 0 ? (
                <Badge variant="warning">
                  অপেক্ষমাণ পেন্ডিং লেনদেন: {formatNum(totalPendingCount)} টি (সার্ভার যাচাইকৃত নয়)
                </Badge>
              ) : (
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>সকল হিসাব সার্ভারে সিঙ্ক করা (Server-Verified)</span>
                </Badge>
              )}

              {totalConflictCount > 0 && (
                <Badge variant="danger">কনফ্লিক্ট: {formatNum(totalConflictCount)} টি</Badge>
              )}
              {totalFailedCount > 0 && (
                <Badge variant="danger">ব্যর্থ: {formatNum(totalFailedCount)} টি</Badge>
              )}
            </div>

            {lastSyncAt && (
              <span className="text-[11px] text-brand-brown/70 dark:text-brand-cream/70">
                শেষ সিঙ্ক: {lastSyncAt.toLocaleTimeString()}
              </span>
            )}
          </div>

          {conflicts.length > 0 && (
            <div className="pt-2 border-t border-amber-200 dark:border-amber-800 space-y-1.5">
              {conflicts.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 text-red-900 dark:text-red-200">
                  <div>
                    <span className="font-bold">⚠️ সিঙ্ক কনফ্লিক্ট ({c.table}):</span> {c.error}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => user?.id && outletId && resolveConflictAcceptServer(c, user.id, outletId)}
                    className="text-[11px] shrink-0"
                  >
                    সার্ভার ডাটা গ্রহণ করুন
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* KPI Cards Row — Strictly distinguishing Verified vs Pending vs Estimated */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 sm:gap-4">
        <Card className="p-4 border-l-4 border-l-amber-500">
          <span className="text-xs font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
            {lang === 'bn' ? 'কাস্টমার বাকি (বকেয়া)' : 'Customer Dues'}
          </span>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            <AnimatedNumber value={creditBreakdown.verifiedBdt} isCurrency />
          </div>
          <span className="text-[11px] text-brand-brown/60 dark:text-brand-cream/60 mt-0.5 block">
            সার্ভার-যাচাইকৃত: ৳{formatNum(creditBreakdown.verifiedBdt)}
          </span>
          {creditBreakdown.pendingCount > 0 && (
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 mt-0.5 block">
              + পেন্ডিং: ৳{formatNum(creditBreakdown.pendingDeltaBdt)} → আনুমানিক: ৳{formatNum(creditBreakdown.estimatedTotalBdt)}
            </span>
          )}
        </Card>

        <Card className="p-4 border-l-4 border-l-red-500">
          <span className="text-xs font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
            {lang === 'bn' ? 'মহাজন ও ডিলার দেনা' : 'Supplier Payables'}
          </span>
          <div className="text-2xl font-bold text-red-600 mt-1">
            ৳{formatNum(supplierBreakdown.verifiedBdt)}
          </div>
          <span className="text-[11px] text-brand-brown/60 dark:text-brand-cream/60 mt-0.5 block">
            সার্ভার-যাচাইকৃত: ৳{formatNum(supplierBreakdown.verifiedBdt)}
          </span>
          {supplierBreakdown.pendingCount > 0 && (
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 mt-0.5 block">
              + পেন্ডিং: ৳{formatNum(supplierBreakdown.pendingDeltaBdt)} → আনুমানিক: ৳{formatNum(supplierBreakdown.estimatedTotalBdt)}
            </span>
          )}
        </Card>

        <Card className="p-4 border-l-4 border-l-green-500">
          <span className="text-xs font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
            {lang === 'bn' ? 'মোট দোকান খরচ' : 'Total Expenses'}
          </span>
          <div className="text-2xl font-bold text-rose-600 mt-1">
            ৳{formatNum(expenseBreakdown.verifiedBdt)}
          </div>
          <span className="text-[11px] text-brand-brown/60 dark:text-brand-cream/60 mt-0.5 block">
            সার্ভার-যাচাইকৃত ({formatNum(expenses.filter((e) => e.syncStatus === 'SYNCED').length)} টি)
          </span>
          {expenseBreakdown.pendingCount > 0 && (
            <span className="text-[11px] font-bold text-amber-700 mt-0.5 block">
              + পেন্ডিং: ৳{formatNum(expenseBreakdown.pendingDeltaBdt)} → আনুমানিক: ৳{formatNum(expenseBreakdown.estimatedTotalBdt)}
            </span>
          )}
        </Card>

        <Card className="p-4 border-l-4 border-l-blue-500">
          <span className="text-xs font-bold uppercase text-brand-brown/70 dark:text-brand-cream/70">
            {lang === 'bn' ? 'ক্যাশ বিক্রি বনাম খরচ' : 'Cash Flow Balance'}
          </span>
          <div className="text-2xl font-bold text-blue-600 mt-1">
            ৳{formatNum(Math.max(0, netCashBalance))}
          </div>
          <span className="text-[11px] text-brand-brown/60 dark:text-brand-cream/60 mt-0.5 block">
            নগদ বিক্রি ৳{formatNum(totalCashSalesSum)} − খরচ ৳{formatNum(expenseBreakdown.estimatedTotalBdt)}
          </span>
        </Card>
      </div>

      {/* 4 Sub-tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-2 overflow-x-auto">
        <button
          onClick={() => setLedgerTab('customer')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap transition-all ${
            ledgerTab === 'customer'
              ? 'bg-brand-yellow text-brand-brown shadow-sm'
              : 'text-text-secondary hover:text-text hover:bg-background-secondary'
          }`}
        >
          <User className="w-4 h-4 text-brand-orange" />
          <span>{lang === 'bn' ? 'কাস্টমার বাকি খাতা' : 'Customer Credit'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-black/10 dark:bg-white/10 text-[10px]">
            {formatNum(credits.length)}
          </span>
        </button>

        <button
          onClick={() => setLedgerTab('supplier')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap transition-all ${
            ledgerTab === 'supplier'
              ? 'bg-brand-yellow text-brand-brown shadow-sm'
              : 'text-text-secondary hover:text-text hover:bg-background-secondary'
          }`}
        >
          <Building2 className="w-4 h-4 text-blue-600" />
          <span>{lang === 'bn' ? 'মহাজন ও সাপ্লায়ার খাতা' : 'Supplier Payables'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-red-100 text-red-800 text-[10px]">
            {formatNum(supplierDues.length)}
          </span>
        </button>

        <button
          onClick={() => setLedgerTab('cashbook')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap transition-all ${
            ledgerTab === 'cashbook'
              ? 'bg-brand-yellow text-brand-brown shadow-sm'
              : 'text-text-secondary hover:text-text hover:bg-background-secondary'
          }`}
        >
          <Wallet className="w-4 h-4 text-green-600" />
          <span>{lang === 'bn' ? 'দোকান খরচ ও ক্যাশ বুক' : 'Expenses & Cash Book'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-black/10 dark:bg-white/10 text-[10px]">
            {formatNum(expenses.length)}
          </span>
        </button>

        <button
          onClick={() => setLedgerTab('statement')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap transition-all ${
            ledgerTab === 'statement'
              ? 'bg-brand-yellow text-brand-brown shadow-sm'
              : 'text-text-secondary hover:text-text hover:bg-background-secondary'
          }`}
        >
          <FileText className="w-4 h-4 text-purple-600" />
          <span>{lang === 'bn' ? 'গ্রাহক খতিয়ান' : 'Customer Statement'}</span>
        </button>
      </div>

      {/* TAB 1: CUSTOMER CREDITS */}
      {ledgerTab === 'customer' && (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-brand-brown/50" />
                <input
                  type="text"
                  placeholder={lang === 'bn' ? 'গ্রাহকের নাম বা ফোন নম্বর খুঁজুন...' : 'Search customer name or phone...'}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-[#F0D080] dark:border-[#4D2A00] bg-white dark:bg-[#1a0f07] focus:ring-2 focus:ring-brand-yellow"
                />
              </div>

              <div className="flex items-center gap-1 w-full sm:w-auto">
                {(['unpaid', 'paid', 'all'] as const).map((statusKey) => (
                  <button
                    key={statusKey}
                    onClick={() => setFilterPaid(statusKey)}
                    className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      filterPaid === statusKey
                        ? 'bg-brand-yellow text-brand-brown shadow-sm'
                        : 'bg-white dark:bg-[#1a0f07] text-brand-brown/70 border border-[#F0D080]/60'
                    }`}
                  >
                    {statusKey === 'unpaid' ? (lang === 'bn' ? 'বাকি রয়েছে' : 'Unpaid') : statusKey === 'paid' ? (lang === 'bn' ? 'পরিশোধিত' : 'Paid') : (lang === 'bn' ? 'সকল' : 'All')}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {filteredCredits.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title={lang === 'bn' ? 'কোনো কাস্টমার বাকি এন্ট্রি নেই' : 'No customer credit records'}
              description={
                lang === 'bn'
                  ? 'এই দোকানে এখন পর্যন্ত কোনো কাস্টমার বাকি রেকর্ড করা হয়নি। প্রয়োজনে নতুন এন্ট্রি যোগ করুন।'
                  : 'No customer dues exist for this shop yet. Add an entry when selling on credit.'
              }
              action={{ label: t.credit.addCredit, onClick: handleOpenAddModal }}
            />
          ) : (
            <Stagger className="space-y-3">
              {filteredCredits.map((c) => {
                const isOverdue = !c.isPaid && c.dueDate && isBefore(parseISO(c.dueDate), new Date())
                const content = (
                  <Card
                    className={`p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all w-full ${
                      isOverdue ? 'border-l-4 border-l-red-500 bg-red-50/10' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-brand-cream/80 dark:bg-[#2e1c0d] flex items-center justify-center flex-shrink-0 mt-0.5">
                        <User className="w-5 h-5 text-brand-orange" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-base text-brand-brown dark:text-brand-cream">{c.customerName}</h3>
                          {c.customerPhone && (
                            <span className="text-xs text-brand-brown/70 dark:text-brand-cream/70 flex items-center gap-1">
                              <Phone className="w-3 h-3 text-brand-orange" />
                              <span>{c.customerPhone}</span>
                            </span>
                          )}
                          {c.isOpeningBalance && (
                            <Badge variant="info">প্রারম্ভিক ব্যালেন্স (Opening)</Badge>
                          )}
                          {c.syncStatus === 'PENDING' && <Badge variant="warning">PENDING</Badge>}
                          {c.syncStatus === 'CONFLICT' && <Badge variant="danger">CONFLICT</Badge>}
                          {c.syncStatus === 'FAILED' && <Badge variant="danger">FAILED</Badge>}
                          {c.isPaid ? (
                            <div className="flex items-center gap-1.5">
                              <CheckDraw />
                              <Badge variant="success">{lang === 'bn' ? 'পরিশোধিত' : 'Paid'}</Badge>
                            </div>
                          ) : isOverdue ? (
                            <Badge variant="danger">{lang === 'bn' ? 'সময় পার হয়েছে' : 'Overdue'}</Badge>
                          ) : (
                            <Badge variant="warning">{lang === 'bn' ? 'বাকি' : 'Pending'}</Badge>
                          )}
                        </div>
                        {c.description && <p className="text-xs text-brand-brown/70 dark:text-brand-cream/70 mt-1">{c.description}</p>}
                        <div className="flex items-center gap-3 text-xs text-brand-brown/60 dark:text-brand-cream/60 mt-1.5 flex-wrap">
                          <span>{lang === 'bn' ? 'তারিখ' : 'Date'}: {new Date(c.createdAt).toLocaleDateString()}</span>
                          {c.dueDate && <span>• {t.credit.dueDate}: {c.dueDate}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-3 border-t md:border-t-0 pt-3 md:pt-0">
                      <div className="text-left md:text-right">
                        <span className="text-xs text-brand-brown/60 dark:text-brand-cream/60 block">{t.credit.amount}</span>
                        <span className={`text-xl font-extrabold ${c.isPaid ? 'text-green-600' : 'text-brand-brown dark:text-brand-cream'}`}>
                          {formatCurrency(c.amount)}
                        </span>
                      </div>

                      {!c.isPaid && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            onClick={() => handleOpenSmsModal(c)}
                            className="bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold text-xs flex items-center gap-1 px-2.5 py-1.5 rounded-xl"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-brand-orange" />
                            <span>{lang === 'bn' ? 'এসএমএস' : 'SMS'}</span>
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handleOpenPaymentModal(c)}
                            className="bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold text-xs flex items-center gap-1 px-3 py-1.5"
                          >
                            <Check className="w-4 h-4" />
                            <span>{lang === 'bn' ? 'পরিশোধ' : 'Pay'}</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  </Card>
                )

                return (
                  <div key={c.id}>
                    {!c.isPaid ? (
                      <SwipeRow
                        onSwipeRight={() => handleOpenPaymentModal(c)}
                        onSwipeLeft={() => handleOpenSmsModal(c)}
                        rightLabel={lang === 'bn' ? 'পরিশোধ' : 'Pay'}
                        leftLabel={lang === 'bn' ? 'এসএমএস' : 'SMS'}
                      >
                        {content}
                      </SwipeRow>
                    ) : (
                      content
                    )}
                  </div>
                )
              })}
            </Stagger>
          )}
        </div>
      )}

      {/* TAB 2: SUPPLIER PAYABLES */}
      {ledgerTab === 'supplier' && (
        <div className="space-y-4">
          {supplierDues.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={lang === 'bn' ? 'কোনো ডিলার বা মহাজন দেনা নেই' : 'No supplier payables recorded'}
              description={
                lang === 'bn'
                  ? 'আপনার দোকানের কোনো অপরিশোধিত ডিলার চালান বা মহাজন দেনা রেকর্ড করা নেই।'
                  : 'No supplier or distributor invoices are outstanding for this shop.'
              }
              action={{
                label: lang === 'bn' ? 'নতুন ডিলার দেনা লিখুন' : 'Add Supplier Payable',
                onClick: () => setIsAddSupplierModalOpen(true),
              }}
            />
          ) : (
            <div className="space-y-3">
              {supplierDues.map((sup) => {
                const remaining = sup.remainingAmount ?? Math.max(0, sup.amount - sup.paidAmount)
                const isFullyPaid = sup.status === 'paid' || remaining <= 0
                return (
                  <Card key={sup.id} className="p-4 border-l-4 border-l-blue-600">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-extrabold text-base text-text">{sup.companyName}</h4>
                          <span className="text-xs text-brand-orange font-semibold">({sup.supplierName})</span>
                          {sup.isOpeningBalance && <Badge variant="info">প্রারম্ভিক ব্যালেন্স (Opening)</Badge>}
                          {sup.syncStatus === 'PENDING' && <Badge variant="warning">PENDING</Badge>}
                          {sup.syncStatus === 'CONFLICT' && <Badge variant="danger">CONFLICT</Badge>}
                          {isFullyPaid ? (
                            <Badge variant="success">পরিশোধিত ✓</Badge>
                          ) : sup.status === 'partial' ? (
                            <Badge variant="warning">আংশিক পরিশোধ</Badge>
                          ) : (
                            <Badge variant="danger">বকেয়া চালান</Badge>
                          )}
                        </div>
                        <p className="text-xs text-brand-brown/70 dark:text-brand-cream/70 mt-1">
                          {sup.note} {sup.dueDate ? `• পরিশোধের তারিখ: ${sup.dueDate}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center justify-between md:justify-end gap-4 border-t md:border-t-0 pt-2 md:pt-0">
                        <div className="text-left md:text-right text-xs">
                          <div className="font-mono">
                            <span className="text-brand-brown font-bold">চালান: ৳{formatNum(sup.amount)}</span> •{' '}
                            <span className="text-green-600 font-bold">জমা: ৳{formatNum(sup.paidAmount)}</span>
                          </div>
                          <span className="text-red-600 font-extrabold text-sm block">
                            বাকি: ৳{formatNum(remaining)}
                          </span>
                        </div>
                        {!isFullyPaid && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setSelectedSupplier(sup)
                              setSupplierPayAmount(remaining)
                              setIsSupplierPayModalOpen(true)
                            }}
                            className="bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold text-xs"
                          >
                            টাকা পরিশোধ
                          </Button>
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

      {/* TAB 3: CASH BOOK & EXPENSES */}
      {ledgerTab === 'cashbook' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card className="p-3.5 bg-green-50/50 dark:bg-green-950/30 border border-green-200">
              <span className="text-xs text-green-800 dark:text-green-300 font-bold flex items-center gap-1">
                <ArrowDownLeft className="w-4 h-4 text-green-600" />
                <span>ক্যাশ বিক্রি (Cash In)</span>
              </span>
              <div className="text-xl font-black text-green-700 dark:text-green-300 mt-1">
                +৳{formatNum(totalCashSalesSum)}
              </div>
            </Card>

            <Card className="p-3.5 bg-red-50/50 dark:bg-red-950/30 border border-red-200">
              <span className="text-xs text-red-800 dark:text-red-300 font-bold flex items-center gap-1">
                <ArrowUpRight className="w-4 h-4 text-red-600" />
                <span>মোট দোকান খরচ (Cash Out)</span>
              </span>
              <div className="text-xl font-black text-red-600 mt-1">
                -৳{formatNum(expenseBreakdown.estimatedTotalBdt)}
              </div>
            </Card>

            <Card className="p-3.5 bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200">
              <span className="text-xs text-blue-800 dark:text-blue-300 font-bold flex items-center gap-1">
                <Wallet className="w-4 h-4 text-blue-600" />
                <span>নিট ক্যাশ ব্যালেন্স</span>
              </span>
              <div className="text-xl font-black text-blue-600 mt-1">
                ৳{formatNum(netCashBalance)}
              </div>
            </Card>
          </div>

          {expenses.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title={lang === 'bn' ? 'কোনো দোকান খরচ লেখা হয়নি' : 'No operating expenses recorded'}
              description={lang === 'bn' ? 'দোকান ভাড়া, বিদ্যুৎ বিল বা পরিবহন খরচ লিখুন।' : 'Record shop expenses here.'}
              action={{ label: lang === 'bn' ? '+ খরচ যোগ করুন' : '+ Add Expense', onClick: () => setIsExpenseModalOpen(true) }}
            />
          ) : (
            <Card className="p-4">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <h3 className="font-extrabold text-sm text-text">দৈনিক দোকান খরচ খতিয়ান</h3>
                <Button size="sm" onClick={() => setIsExpenseModalOpen(true)} className="bg-brand-yellow hover:bg-brand-orange text-brand-brown font-bold text-xs">
                  + খরচ যোগ করুন
                </Button>
              </div>
              <div className="mt-3 divide-y divide-border">
                {expenses.map((exp) => (
                  <div key={exp.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <div>
                        <span className="font-bold text-text block">{exp.title}</span>
                        <span className="text-[10px] text-brand-brown/60 dark:text-brand-cream/60">
                          তারিখ: {exp.date} {exp.note ? `• ${exp.note}` : ''}
                        </span>
                      </div>
                      {exp.syncStatus === 'PENDING' && <Badge variant="warning">PENDING</Badge>}
                    </div>
                    <span className="font-bold text-red-600 text-sm">-৳{formatNum(exp.amount)}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 4: CUSTOMER STATEMENT */}
      {ledgerTab === 'statement' && (
        <div className="space-y-4">
          {credits.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={lang === 'bn' ? 'কোনো গ্রাহক লেনদেন নেই' : 'No customer statements available'}
              description={lang === 'bn' ? 'কাস্টমার বাকি এন্ট্রি যোগ হলে এখানে খতিয়ান দেখাবে।' : 'Customer ledger statements appear after credit entries are added.'}
            />
          ) : (
            <div className="space-y-3">
              {Array.from(new Set(credits.map((c) => c.customerName))).map((custName) => {
                const custCredits = credits.filter((c) => c.customerName === custName)
                const totalOriginal = custCredits.reduce((s, c) => s + (c.originalAmount ?? c.amount), 0)
                const totalPaid = custCredits.reduce((s, c) => s + (c.paidAmount ?? (c.isPaid ? c.amount : 0)), 0)
                const currentDue = custCredits.filter((c) => !c.isPaid).reduce((s, c) => s + c.amount, 0)
                return (
                  <Card key={custName} className="p-4 border-l-4 border-l-purple-500">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="font-extrabold text-base text-text">{custName}</h4>
                        <p className="text-xs text-brand-brown/70 dark:text-brand-cream/70 mt-0.5">
                          মোট এন্ট্রি: {formatNum(custCredits.length)} টি
                        </p>
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <div>
                          <span className="text-brand-brown/60 block text-[10px]">মোট বাকি</span>
                          <strong className="text-brand-brown font-mono">৳{formatNum(totalOriginal)}</strong>
                        </div>
                        <div>
                          <span className="text-green-600 block text-[10px]">পরিশোধিত</span>
                          <strong className="text-green-600 font-mono">৳{formatNum(totalPaid)}</strong>
                        </div>
                        <div>
                          <span className="text-red-600 block text-[10px]">বর্তমান বকেয়া</span>
                          <strong className="text-red-600 font-mono font-black text-sm">৳{formatNum(currentDue)}</strong>
                        </div>
                      </div>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: CUSTOMER PAYMENT */}
      <Modal isOpen={isPayModalOpen} onClose={() => setIsPayModalOpen(false)} title="💵 বাকি পরিশোধ গ্রহণ">
        {selectedCreditForPay && (
          <div className="space-y-4">
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 text-xs">
              <strong className="text-sm text-brand-brown dark:text-brand-cream">{selectedCreditForPay.customerName}</strong>
              <div className="text-xs mt-1 text-brand-orange font-bold">
                বর্তমান বকেয়া: {formatCurrency(selectedCreditForPay.amount)}
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">পরিশোধের পরিমাণ (৳)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                max={selectedCreditForPay.amount}
                value={partialPayAmount}
                onChange={(e) => setPartialPayAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm font-bold text-green-600"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setIsPayModalOpen(false)}>বাতিল</Button>
              <Button type="button" disabled={isPayingCredit} onClick={handleConfirmCustomerPayment} className="bg-brand-yellow text-brand-brown font-bold">
                {isPayingCredit ? 'সংরক্ষণ হচ্ছে...' : 'পরিশোধ সংরক্ষণ করুন'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: ADD SUPPLIER DUE */}
      <Modal isOpen={isAddSupplierModalOpen} onClose={() => setIsAddSupplierModalOpen(false)} title="নতুন মহাজন / ডিলার দেনা লিখুন">
        <form onSubmit={handleSaveSupplierDue} className="space-y-3">
          <div>
            <label className="block text-xs font-bold mb-1">কোম্পানি / প্রতিষ্ঠানের নাম *</label>
            <input type="text" required value={supCompany} onChange={(e) => setSupCompany(e.target.value)} placeholder="e.g. সিটি গ্রুপ / মেঘনা গ্রুপ" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">ডিলার / প্রতিনিধির নাম *</label>
            <input type="text" required value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="e.g. সোহেল রানা" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">পরিমাণ (৳) *</label>
              <input type="number" required min="1" step="0.01" value={supAmount} onChange={(e) => setSupAmount(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">পরিশোধের তারিখ</label>
              <input type="date" value={supDueDate} onChange={(e) => setSupDueDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">নোট</label>
            <input type="text" value={supNote} onChange={(e) => setSupNote(e.target.value)} placeholder="চালান বিবরণ" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="outline" onClick={() => setIsAddSupplierModalOpen(false)}>বাতিল</Button>
            <Button type="submit" disabled={isSavingSupplier} className="bg-brand-yellow text-brand-brown font-bold">
              {isSavingSupplier ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: SUPPLIER PAYMENT */}
      <Modal isOpen={isSupplierPayModalOpen} onClose={() => setIsSupplierPayModalOpen(false)} title="ডিলার / মহাজনকে টাকা পরিশোধ">
        {selectedSupplier && (
          <div className="space-y-4">
            <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-200 text-xs">
              <strong className="text-sm block">{selectedSupplier.companyName}</strong>
              <span className="text-red-600 font-bold block mt-1">
                বাকি: ৳{formatNum(selectedSupplier.remainingAmount ?? (selectedSupplier.amount - selectedSupplier.paidAmount))}
              </span>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">পরিশোধের পরিমাণ (৳)</label>
              <input type="number" min="1" step="0.01" value={supplierPayAmount} onChange={(e) => setSupplierPayAmount(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm font-bold text-green-600" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setIsSupplierPayModalOpen(false)}>বাতিল</Button>
              <Button type="button" disabled={isPayingSupplier} onClick={handleRecordSupplierPayment} className="bg-brand-yellow text-brand-brown font-bold">
                {isPayingSupplier ? 'সংরক্ষণ হচ্ছে...' : 'পেমেন্ট রেকর্ড করুন'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: ADD EXPENSE */}
      <Modal isOpen={isExpenseModalOpen} onClose={() => setIsExpenseModalOpen(false)} title="দোকানের খরচ লিখুন">
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div>
            <label className="block text-xs font-bold mb-1">খরচের খাত *</label>
            <input type="text" required value={expTitle} onChange={(e) => setExpTitle(e.target.value)} placeholder="e.g. দোকান ভাড়া / বিদ্যুৎ বিল" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">পরিমাণ (৳) *</label>
              <input type="number" required min="1" step="0.01" value={expAmount} onChange={(e) => setExpAmount(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm font-bold text-red-600" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">ক্যাটাগরি</label>
              <select value={expCategory} onChange={(e: any) => setExpCategory(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm">
                <option value="rent">ভাড়া</option>
                <option value="utility">বিদ্যুৎ / গ্যাস বিল</option>
                <option value="transport">পরিবহন / কুলি</option>
                <option value="salary">কর্মচারীর বেতন</option>
                <option value="snack">চা ও নাস্তা</option>
                <option value="other">অন্যান্য</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">মন্তব্য</label>
            <input type="text" value={expNote} onChange={(e) => setExpNote(e.target.value)} placeholder="ঐচ্ছিক নোট" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="outline" onClick={() => setIsExpenseModalOpen(false)}>বাতিল</Button>
            <Button type="submit" disabled={isSavingExpense} className="bg-brand-yellow text-brand-brown font-bold">
              {isSavingExpense ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: SMS REMINDER */}
      <Modal isOpen={isSmsModalOpen} onClose={() => setIsSmsModalOpen(false)} title="📱 বকেয়া পরিশোধের এসএমএস তাগাদা">
        {selectedCreditForSms && (
          <div className="space-y-4">
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 text-xs">
              <div className="flex justify-between items-center font-bold text-sm">
                <span>{selectedCreditForSms.customerName}</span>
                <span className="text-brand-orange">{formatCurrency(selectedCreditForSms.amount)}</span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">গ্রাহকের মোবাইল নম্বর</label>
              <input type="text" value={smsPhone} onChange={(e) => setSmsPhone(e.target.value)} placeholder="e.g. 01712345678" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => handleToneChange('friendly')} className={`p-2 rounded-xl text-xs font-semibold ${smsTone === 'friendly' ? 'bg-brand-yellow text-brand-brown font-bold' : 'border border-border'}`}>
                🤝 বিনীত ও প্রীতিমূলক
              </button>
              <button type="button" onClick={() => handleToneChange('urgent')} className={`p-2 rounded-xl text-xs font-semibold ${smsTone === 'urgent' ? 'bg-red-500 text-white font-bold' : 'border border-border'}`}>
                ⚠️ জরুরি তাগাদা
              </button>
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-bold">এসএমএস বার্তা প্রিভিউ</label>
                <button type="button" onClick={() => { navigator.clipboard?.writeText(smsCustomText); showSaveToast('কপি হয়েছে ✓') }} className="text-xs text-brand-orange hover:underline flex items-center gap-1">
                  <Copy className="w-3.5 h-3.5" /><span>কপি</span>
                </button>
              </div>
              <textarea rows={4} value={smsCustomText} onChange={(e) => setSmsCustomText(e.target.value)} className="w-full p-3 rounded-xl border border-border bg-card text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setIsSmsModalOpen(false)}>বাতিল</Button>
              <Button type="button" onClick={handleSendSms} className="bg-brand-yellow text-brand-brown font-bold flex items-center gap-1.5">
                <Send className="w-4 h-4" /><span>এসএমএস পাঠান ও লগ করুন</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: ADD CREDIT */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={t.credit.addCredit}>
        <form onSubmit={handleSaveCredit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold mb-1">{t.credit.customerName} *</label>
            <input type="text" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. করিম সাহেব" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">মোবাইল নম্বর</label>
            <input type="text" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="e.g. 01712-345678" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">{t.credit.amount} (৳) *</label>
            <input type="number" required min="1" step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">বিবরণ</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. চাল ও তেলের বাকি" className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">{t.credit.dueDate} (ঐচ্ছিক)</label>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-card text-sm" />
          </div>
          <div className="flex justify-end gap-3 pt-3">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={isSavingCredit} variant="primary">{isSavingCredit ? 'সংরক্ষণ হচ্ছে...' : t.common.save}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
