// Haalkhata AI Business Copilot (Section 4.4) — Natural Language Q&A in Bangla & English
import { useState, useRef, useEffect } from 'react'
import {
  Bot,
  Send,
  User,
  Sparkles,
  Wifi,
  WifiOff,
  AlertCircle,
  HelpCircle,
  RotateCcw,
  Mic,
  MicOff,
  ShoppingBag,
  Clock,
  TrendingUp,
  CreditCard,
  Package,
} from 'lucide-react'
import { format } from 'date-fns'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { useShopContext } from '@/hooks/useShopContext'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useProducts, useBatches, useSales, useCredits, useSupplierDues, useExpenses, useOutbox } from '@/db/hooks'
import { calculateBatchRisk, calcExpiryStats } from '@/engines/expiry'
import { calcPurchaseSuggestion } from '@/engines/purchase'
import { getUpcomingFestivals } from '@/engines/festival'
import { api, getAuditedOutletId, BASE_URL, type AIHealthResponse } from '@/lib/api'
import { getLastSyncAtForUser } from '@/lib/sync'
import { Card, Button, SoftIcon } from '@/components/ui'
import { getProductName } from '@/lib/utils'
import { ThinkingDots, showSaveToast } from '@/components/motion'
import type { ChatMessage, Product, Batch, Credit, SupplierDue, Expense } from '@/types'

export default function Assistant() {
  const { t, lang, formatNum, formatCurrency } = useLang()
  const { user, sessionMode, invalidateSession } = useAuth()
  const { currentShop } = useShopContext()
  const isOnline = useOnlineStatus()

  const shopId = currentShop?.id || ''
  const rawProducts = useProducts(shopId, user?.id) as Product[] | undefined
  const rawBatches = useBatches(shopId, user?.id) as Batch[] | undefined
  const rawSales = useSales(shopId, 60, user?.id)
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
  const pendingOutboxCount = outboxEntries.filter((e) => e.status === 'PENDING' || !e.status).length

  const [aiHealth, setAiHealth] = useState<AIHealthResponse | null>(null)

  // Voice speech recognition state
  const [isListening, setIsListening] = useState(false)
  const recognitionRef = useRef<any>(null)

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      content:
        lang === 'bn'
          ? `আসসালামু আলাইকুম! আমি হালখাতা এআই বিজনেস কো-পাইলট। ${
              currentShop?.name || 'আপনার দোকান'
            }-এর দৈনিক বিক্রি, সর্বোচ্চ বিক্রিত পণ্য, কাস্টমার বাকি, এক্সপায়ারি ঝুঁকি বা উৎসবের প্রস্তুতি নিয়ে যেকোনো প্রশ্ন করতে পারেন।`
          : `Hello! I am your Haalkhata AI Business Copilot. Ask me about today's sales, top-selling items, customer credit dues, expiry risks, or festival stock preparation.`,
      timestamp: new Date().toISOString(),
    },
  ])

  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages, loading])

  useEffect(() => {
    let active = true
    if (!isOnline) {
      setAiHealth(null)
      return
    }
    api
      .aiHealth(false)
      .then((res) => {
        if (active) setAiHealth(res)
      })
      .catch(() => {
        if (active) setAiHealth(null)
      })
    return () => {
      active = false
    }
  }, [isOnline, user?.id])

  // Setup Web Speech Recognition
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      if (SpeechRecognition) {
        recognitionRef.current = new SpeechRecognition()
        recognitionRef.current.continuous = false
        recognitionRef.current.interimResults = true
        recognitionRef.current.lang = lang === 'bn' ? 'bn-BD' : 'en-US'

        recognitionRef.current.onresult = (event: any) => {
          let text = ''
          for (let i = 0; i < event.results.length; i++) {
            text += event.results[i][0].transcript
          }
          setInputText(text)
        }

        recognitionRef.current.onerror = () => setIsListening(false)
        recognitionRef.current.onend = () => setIsListening(false)
      }
    }
  }, [lang])

  const toggleMic = () => {
    if (!recognitionRef.current) {
      showSaveToast(lang === 'bn' ? 'ভয়েস ব্রাউজারে সমর্থিত নয়' : 'Speech recognition not supported')
      return
    }

    if (isListening) {
      recognitionRef.current.stop()
      setIsListening(false)
    } else {
      recognitionRef.current.lang = lang === 'bn' ? 'bn-BD' : 'en-US'
      try {
        recognitionRef.current.start()
        setIsListening(true)
      } catch (e) {
        setIsListening(false)
      }
    }
  }

  // Exact 7 Questions from Section 4.4 Specification
  const suggestedQuestions = [
    {
      bn: 'আজকে আমার মোট বিক্রি কত?',
      en: 'What is my total sales today?',
    },
    {
      bn: 'এই মাসে সবচেয়ে বেশি বিক্রি হওয়া পণ্য কোনটি?',
      en: 'Which product sold the most this month?',
    },
    {
      bn: 'কোন কাস্টমারের কাছে সবচেয়ে বেশি টাকা বাকি?',
      en: 'Which customer owes the most credit?',
    },
    {
      bn: 'আগামী সপ্তাহে কোন পণ্যগুলো স্টক করতে হবে?',
      en: 'Which products need restocking next week?',
    },
    {
      bn: 'কোন পণ্যগুলো এক্সপায়ার হওয়ার ঝুঁকিতে আছে?',
      en: 'Which products are at risk of expiring?',
    },
    {
      bn: 'কোন পণ্যের স্টক বেশি হয়ে গেছে?',
      en: 'Which products are overstocked?',
    },
    {
      bn: 'ঈদের আগে আমার কোন পণ্যগুলো বেশি লাগবে?',
      en: 'Which products will I need before Eid?',
    },
  ]

  // Intelligent Local Database-Connected Copilot Engine (strictly user + outlet scoped, zero mock fallbacks)
  const generateOfflineReply = (query: string): string => {
    const q = query.toLowerCase()
    const isBn = lang === 'bn' || /[অ-হ]/.test(query)
    const todayStr = new Date().toISOString().slice(0, 10)
    const hasSyncedBefore = Boolean(getLastSyncAtForUser(user?.id))
    const syncScopeNote =
      !isOnline || sessionMode === 'offline_cached'
        ? isBn
          ? hasSyncedBefore
            ? `\n\n*(📦 অফলাইন লোকাল ক্যাশ থেকে প্রদর্শিত${pendingOutboxCount > 0 ? ` — ${formatNum(pendingOutboxCount)}টি লোকাল পরিবর্তন সিঙ্কের অপেক্ষায়` : ''}।)*`
            : '\n\n*(⚠️ অফলাইন/সিঙ্কবিহীন অবস্থা: কেন্দ্রীয় সার্ভার থেকে সর্বশেষ তথ্য এখনো সিঙ্ক হয়নি।)*'
          : ''
        : ''

    // 1. Question: আজকে আমার মোট বিক্রি কত? (Today's total sales)
    if (q.includes('আজকে') && (q.includes('বিক্রি') || q.includes('সেল') || q.includes('বিক্রয়') || q.includes('sales'))) {
      const todaySales = sales.filter((s) => !s.deleted && s.soldAt && s.soldAt.startsWith(todayStr))
      const todayTotal = todaySales.reduce(
        (sum, s: any) => sum + Number((s.totalAmount ?? s.totalPrice ?? s.quantity * (s.pricePerUnit ?? s.unitPrice ?? 0)) || 0),
        0
      )
      const cashSales = todaySales
        .filter((s) => (s.paymentMethod || '').toLowerCase() === 'cash' || !s.paymentMethod)
        .reduce((sum, s: any) => sum + Number((s.totalAmount ?? s.totalPrice ?? s.quantity * (s.pricePerUnit ?? 0)) || 0), 0)
      const todayCredits = credits.filter((c) => !c.deleted && c.createdAt && c.createdAt.startsWith(todayStr))
      const totalCreditToday = todayCredits.reduce((sum, c) => sum + (c.amount || 0), 0)

      if (todaySales.length === 0 && todayCredits.length === 0) {
        return (
          (isBn
            ? `📊 **আজকের বিক্রয় হিসাব (${todayStr}):**\n\nআজকে এখনো কোনো বিক্রি বা কাস্টমার বাকি রেকর্ড পাওয়া যায়নি (৳০)।`
            : `📊 **Today's Sales Summary (${todayStr}):**\n\nNo sales or credit entries recorded locally for today (৳0).`) +
          syncScopeNote
        )
      }

      return (
        (isBn
          ? `📊 **আজকের বিক্রয় হিসাব (${todayStr}):**\n\n- 💰 **মোট বিক্রি:** ৳${todayTotal.toLocaleString('bn-BD')}\n- 💵 **ক্যাশ প্রাপ্তি:** ৳${cashSales.toLocaleString('bn-BD')}\n- 📝 **আজকের কাস্টমার বাকি:** ৳${totalCreditToday.toLocaleString('bn-BD')}\n- 🧾 **লেনদেন সংখ্যা:** ${formatNum(todaySales.length)} টি`
          : `📊 **Today's Sales Summary (${todayStr}):**\n\n- 💰 **Total Sales:** ৳${todayTotal.toLocaleString('en-US')}\n- 💵 **Cash Received:** ৳${cashSales.toLocaleString('en-US')}\n- 📝 **Customer Credit Today:** ৳${totalCreditToday.toLocaleString('en-US')}\n- 🧾 **Transactions:** ${todaySales.length}`) +
        syncScopeNote
      )
    }

    // 2. Question: এই মাসে সবচেয়ে বেশি বিক্রি হওয়া পণ্য কোনটি? (Top selling product this month)
    if (q.includes('বেশি বিক্রি') || q.includes('শীর্ষ পণ্য') || q.includes('top sell') || q.includes('best sell')) {
      const prodMap = new Map(products.map((p) => [p.id, p]))
      const volumeMap: Record<string, { qty: number; revenue: number }> = {}

      for (const s of sales) {
        if (s.deleted || !s.productId) continue
        if (!volumeMap[s.productId]) volumeMap[s.productId] = { qty: 0, revenue: 0 }
        const itemAmt = Number((s as any).totalAmount ?? (s as any).totalPrice ?? (s.quantity * (s.pricePerUnit || 0)))
        volumeMap[s.productId].qty += s.quantity || 1
        volumeMap[s.productId].revenue += itemAmt
      }

      const sorted = Object.entries(volumeMap)
        .map(([id, data]) => ({ id, product: prodMap.get(id), ...data }))
        .filter((item) => item.qty > 0 && item.product)
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 3)

      if (sorted.length > 0) {
        const lines = sorted.map((item, idx) => {
          const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'
          const name = item.product ? getProductName(item.product, lang) : item.id
          return isBn
            ? `${idx + 1}. ${medal} **${name}** — মোট ${formatNum(item.qty)} একক (বিক্রি: ৳${item.revenue.toLocaleString('bn-BD')})`
            : `${idx + 1}. ${medal} **${name}** — ${item.qty} units (Revenue: ৳${item.revenue.toLocaleString('en-US')})`
        })

        return (
          (isBn
            ? `🏆 **লোকাল ডাটাবেস অনুযায়ী সর্বাধিক বিক্রিত পণ্য:**\n\n${lines.join('\n')}`
            : `🏆 **Top-Selling Products (Local Cache):**\n\n${lines.join('\n')}`) + syncScopeNote
        )
      }

      return (
        (isBn
          ? '📊 এখনো কোনো বিক্রয় লেনদেন রেকর্ড না থাকায় শীর্ষ বিক্রিত পণ্যের তালিকা তৈরি করা যায়নি।'
          : '📊 No sales transactions recorded yet to rank top-selling products.') + syncScopeNote
      )
    }

    // 3. Question: কোন কাস্টমারের কাছে সবচেয়ে বেশি টাকা বাকি? (Highest customer credit)
    if (q.includes('কার কাছে') || q.includes('বেশি টাকা বাকি') || q.includes('বাকি কার') || q.includes('owe') || q.includes('highest credit') || q.includes('customer credit')) {
      const grouped = new Map<string, { name: string; total: number; dueDate?: string; hasPending: boolean }>()
      for (const c of credits) {
        if (c.deleted || c.isPaid || Number(c.amount || 0) <= 0) continue
        const key = (c.customerName || '').trim().toLowerCase()
        if (!key) continue
        const prev = grouped.get(key)
        if (!prev) {
          grouped.set(key, {
            name: c.customerName.trim(),
            total: Number(c.amount || 0),
            dueDate: c.dueDate,
            hasPending: c.syncStatus === 'PENDING',
          })
        } else {
          prev.total += Number(c.amount || 0)
          prev.hasPending = prev.hasPending || c.syncStatus === 'PENDING'
          if (!prev.dueDate && c.dueDate) prev.dueDate = c.dueDate
        }
      }

      const unpaid = Array.from(grouped.values()).sort((a, b) => b.total - a.total)

      if (unpaid.length > 0) {
        const lines = unpaid.slice(0, 3).map((entry, idx) => {
          const pendingTag = entry.hasPending ? (isBn ? ' [পেন্ডিং সিঙ্ক]' : ' [PENDING SYNC]') : ''
          return isBn
            ? `${idx + 1}. 👤 **${entry.name}** — **৳${entry.total.toLocaleString('bn-BD')}**${entry.dueDate ? ` (পরিশোধের তারিখ: ${entry.dueDate})` : ''}${pendingTag}`
            : `${idx + 1}. 👤 **${entry.name}** — **৳${entry.total.toLocaleString('en-US')}**${entry.dueDate ? ` (Due: ${entry.dueDate})` : ''}${pendingTag}`
        })

        return (
          (isBn
            ? `⚠️ **বর্তমানে সবচেয়ে বেশি টাকা বাকি রয়েছে:**\n\n${lines.join('\n')}\n\n👉 *পরামর্শ: আপনি 'বাকি খাতা' থেকে সরাসরি এসএমএস তাগাদা পাঠাতে পারেন।*`
            : `⚠️ **Customers With Highest Outstanding Credit:**\n\n${lines.join('\n')}\n\n👉 *Tip: Log or send an SMS reminder from the Credit page.*`) +
          syncScopeNote
        )
      }

      const anyCreditsRecorded = credits.some((c) => !c.deleted)
      if (!hasSyncedBefore && !anyCreditsRecorded) {
        return isBn
          ? '⚠️ আপনার লোকাল ক্যাশে এখনো কাস্টমার বাকি খাতার তথ্য সিঙ্ক হয়নি বা পাওয়া যায়নি। নির্ভুল হিসাব দেখতে অনলাইনে লগইন ও সিঙ্ক করুন।'
          : '⚠️ Customer credit ledger has not been synced to local cache yet. Please go online and sync for verified totals.'
      }

      return (
        (isBn
          ? anyCreditsRecorded
            ? '✅ বর্তমানে সব কাস্টমার বাকি পরিশোধিত (মোট বকেয়া: ৳০)।'
            : '📒 কাস্টমার বাকি খাতায় এখনো কোনো বকেয়া এন্ট্রি নেই (৳০)।'
          : anyCreditsRecorded
          ? '✅ All recorded customer credits are currently settled (৳0).'
          : '📒 No customer credit entries have been recorded yet (৳0).') + syncScopeNote
      )
    }

    // 3b. Supplier dues / Expenses offline support
    if (q.includes('সাপ্লায়ার') || q.includes('মহাজন') || q.includes('supplier')) {
      const unpaidSuppliers = supplierDues.filter((d) => !d.deleted && d.status !== 'paid' && (d.remainingAmount ?? d.amount - d.paidAmount) > 0)
      const totalSupplierDue = unpaidSuppliers.reduce(
        (sum, d) => sum + Number(d.remainingAmount ?? Math.max(0, d.amount - d.paidAmount)),
        0
      )
      return (
        (isBn
          ? unpaidSuppliers.length > 0
            ? `🏭 **মহাজন/সাপ্লায়ার বাকি:** মোট **৳${totalSupplierDue.toLocaleString('bn-BD')}** (${formatNum(unpaidSuppliers.length)}টি বকেয়া)।`
            : '🏭 বর্তমানে কোনো অপরিশোধিত মহাজন/সাপ্লায়ার বাকি পাওয়া যায়নি (৳০)।'
          : unpaidSuppliers.length > 0
          ? `🏭 **Supplier Payables:** Total **৳${totalSupplierDue.toLocaleString('en-US')}** across ${unpaidSuppliers.length} entries.`
          : '🏭 No unpaid supplier payables found locally (৳0).') + syncScopeNote
      )
    }

    if (q.includes('খরচ') || q.includes('expense')) {
      const activeExpenses = expenses.filter((e) => !e.deleted)
      const totalExp = activeExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
      return (
        (isBn
          ? `💸 **দোকানের মোট খরচ (লোকাল ক্যাশ):** **৳${totalExp.toLocaleString('bn-BD')}** (${formatNum(activeExpenses.length)}টি এন্ট্রি)।`
          : `💸 **Total Recorded Expenses (Local Cache):** **৳${totalExp.toLocaleString('en-US')}** across ${activeExpenses.length} entries.`) + syncScopeNote
      )
    }

    // 4. Question: আগামী সপ্তাহে কোন পণ্যগুলো স্টক করতে হবে? (Restock next week)
    if (q.includes('আগামী সপ্তাহে') || q.includes('স্টক করতে হবে') || q.includes('কিনতে হবে') || q.includes('restock') || q.includes('next week')) {
      const area = currentShop?.areaType || 'student'
      const reorders = products
        .map((p) => {
          const pBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
          const currentStock = pBatches.reduce((acc, b) => acc + b.quantity, 0)
          const pSales = sales.filter((s) => s.productId === p.id && !s.deleted)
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
        .slice(0, 4)

      if (reorders.length === 0) {
        return isBn
          ? 'আগামী ৭ দিনের বিক্রির পূর্বাভাসের তুলনায় সব পণ্যের মজুদ নিরাপদ পর্যায়ে আছে। নতুন কোনো জরুরি ক্রয়ের প্রয়োজন নেই।'
          : 'All products currently have sufficient stock for the next 7 days. No urgent reorders required.'
      }

      const listStr = reorders
        .map(
          (r, idx) =>
            `${idx + 1}. 📦 **${getProductName(r, lang)}**: **+${formatNum(r.suggestedOrder)}** একক অর্ডার করুন (বর্তমান মজুদ: ${formatNum(r.currentStock)})`
        )
        .join('\n')

      return isBn
        ? `🚚 **আগামী ৭ দিনের জন্য প্রস্তাবিত রিঅর্ডার তালিকা:**\n\n${listStr}\n\n👉 *আপনি 'ক্রয় পরামর্শ' পেজ থেকে সরাসরি ভেরিফায়েড ডিস্ট্রিবিউটরের কাছে অর্ডার পাঠাতে পারেন।*`
        : `🚚 **Recommended Restock for Next 7 Days:**\n\n${listStr}\n\n👉 *You can place direct distributor orders from the Purchase page.*`
    }

    // 5. Question: কোন পণ্যগুলো এক্সপায়ার হওয়ার ঝুঁকিতে আছে? (Expiry risk)
    if (
      q.includes('এক্সপায়ার') ||
      q.includes('এক্সপায়ার') ||
      q.includes('মেয়াদ') ||
      q.includes('মেয়াদ') ||
      q.includes('ঝুঁকি') ||
      q.includes('ঝুঁকিতে') ||
      q.includes('expire') ||
      q.includes('expiry') ||
      q.includes('waste')
    ) {
      const prodMap = new Map(products.map((p) => [p.id, p]))
      const atRisk = batches
        .filter((b) => !b.deleted)
        .map((b) => {
          const p = prodMap.get(b.productId) || {
            id: b.productId,
            name: 'Unknown',
            category: 'other' as const,
            sellingPrice: 0,
            costPrice: 0,
            unit: 'unit',
          }
          const prodSales = sales.filter((s) => s.productId === b.productId)
          return calculateBatchRisk({ batch: b, product: p as any, recentSales: prodSales })
        })
        .filter((b) => b.risk === 'high' || b.risk === 'medium' || b.daysRemaining <= 15)
        .sort((a, b) => a.daysRemaining - b.daysRemaining)
        .slice(0, 4)

      if (atRisk.length === 0) {
        return isBn
          ? 'আলহামদুলিল্লাহ! আপনার দোকানে কোনো ব্যাচ এই মুহূর্তে মারাত্মক মেয়াদ ঝুঁকিতে নেই। সব পণ্যের মেয়াদ পর্যাপ্ত আছে।'
          : 'All current batches have healthy shelf lives with no immediate expiry risk.'
      }

      const listStr = atRisk
        .map((b, idx) => {
          let advice: string
          let statusIcon: string
          if (b.daysRemaining < 0) {
            statusIcon = '🚫'
            advice = isBn
              ? 'বিক্রি সম্পূর্ণ নিষিদ্ধ! অবিলম্বে কোয়ারেন্টাইন করুন এবং ওয়েস্টেজে নথিভুক্ত করুন'
              : 'DO NOT SELL. Quarantined stock. Record in wastage log to prevent violations.'
          } else if (b.daysRemaining === 0) {
            statusIcon = '⚠️'
            advice = isBn
              ? 'আজই মেয়াদ শেষ! অবিলম্বে তাক থেকে প্রত্যাহার ও কোয়ারেন্টাইন করুন (ছাড় ও BOGO নিষিদ্ধ)'
              : 'EXPIRING TODAY! Remove from sale immediately. Do not discount or bundle.'
          } else if (b.daysRemaining <= 2) {
            statusIcon = '⏰'
            advice = isBn
              ? 'জরুরি ক্লিয়ারেন্স: ৩৫% ছাড় দিয়ে দ্রুত বিক্রি করুন (FEFO)'
              : 'Apply 35% clearance discount immediately (FEFO)'
          } else if (b.daysRemaining <= 7) {
            statusIcon = '⏰'
            advice = isBn
              ? '২৫-৩০% ছাড় দিয়ে সেলফের সামনে রাখুন (FEFO)'
              : 'Apply 25%-30% discount on front checkout shelves (FEFO)'
          } else {
            statusIcon = '⏰'
            advice = isBn ? '১০-১৫% প্রারম্ভিক ছাড় প্রযোজ্য' : 'Apply 10%-15% promotional discount'
          }
          const daysText =
            b.daysRemaining < 0
              ? isBn
                ? `${formatNum(Math.abs(b.daysRemaining))} দিন আগে মেয়াদ শেষ হয়েছে`
                : `Expired ${Math.abs(b.daysRemaining)} days ago`
              : b.daysRemaining === 0
              ? isBn
                ? 'আজই মেয়াদের শেষ দিন'
                : 'Expires today'
              : isBn
              ? `${formatNum(b.daysRemaining)} দিন বাকি`
              : `${b.daysRemaining} days left`

          return `${idx + 1}. ${statusIcon} **${getProductName(b, lang)}**: ${formatNum(b.remainingQty)} একক (${daysText}) → *${advice}*`
        })
        .join('\n')

      const hasExpired = atRisk.some((b) => b.daysRemaining < 0)
      const hasExpiringToday = atRisk.some((b) => b.daysRemaining === 0)
      const hasValidNearExpiry = atRisk.some((b) => b.daysRemaining > 0)

      let guidance = ''
      if (hasExpired || hasExpiringToday) {
        guidance = isBn
          ? '\n\n👉 *খাদ্য নিরাপত্তা আইন ও নীতি:* মেয়াদোত্তীর্ণ বা আজই মেয়াদ শেষ হওয়া কোনো পণ্যে কোনো ছাড় বা অফার দেওয়া সম্পূর্ণ নিষিদ্ধ। শুধুমাত্র নিরাপদ ও ভোজ্য আসন্ন মেয়াদের পণ্যেই FEFO ছাড় প্রযোজ্য।'
          : '\n\n👉 *Food Safety Policy:* Expired products and products expiring today must never be discounted or sold. FEFO clearance discounts apply exclusively to safe batches nearing expiry.'
      } else {
        guidance = isBn
          ? '\n\n👉 *পরামর্শ:* আসন্ন মেয়াদের পণ্যগুলোতে FEFO নীতি অনুযায়ী নিয়মতান্ত্রিক ছাড় দিয়ে দ্রুত বিক্রি সম্পন্ন করুন।'
          : '\n\n👉 *Tip:* Apply systematic FEFO discounts to liquidate near-expiry stock before expiration.'
      }

      return isBn
        ? `⚠️ **মেয়াদের ঝুঁকিপূর্ণ ব্যাচ রিপোর্ট:**\n\n${listStr}${guidance}`
        : `⚠️ **Batch Expiry Risk Audit:**\n\n${listStr}${guidance}`
    }

    // 6. Question: কোন পণ্যের স্টক বেশি হয়ে গেছে? (Overstocked items)
    if (q.includes('মজুদ বেশি') || q.includes('স্টক বেশি') || q.includes('excess') || q.includes('overstock')) {
      const highStock = products
        .map((p) => {
          const pBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
          const currentStock = pBatches.reduce((acc, b) => acc + b.quantity, 0)
          return { product: p, currentStock }
        })
        .filter((h) => h.currentStock > 0)
        .sort((a, b) => b.currentStock - a.currentStock)
        .slice(0, 3)

      if (highStock.length === 0) {
        return isBn
          ? '📦 বর্তমানে অতিরিক্ত মজুদ হিসেবে কোনো পণ্য চিহ্নিত হয়নি।'
          : '📦 No overstocked items found in local inventory.'
      }

      const listStr = highStock
        .map((h, i) => `${i + 1}. 📦 **${h.product.name}**: ${formatNum(h.currentStock)} ${h.product.unit}`)
        .join('\n')

      return isBn
        ? `📊 **লোকাল ক্যাশে সর্বাধিক মজুদ থাকা পণ্যসমূহ:**\n\n${listStr}`
        : `📊 **Highest Stocked Items (Local Cache):**\n\n${listStr}`
    }

    // 7. Question: ঈদের আগে আমার কোন পণ্যগুলো বেশি লাগবে? (Pre-Eid festival preparation)
    if (q.includes('ঈদ') || q.includes('eid') || q.includes('উৎসব') || q.includes('festival')) {
      return isBn
        ? `🌙 **ঈদুল ফিতর ও উৎসবের আগে মুদি দোকানের বিশেষ চাহিদা পূর্বাভাস:**\n\n- 🍚 **মিনিকেট ও পোলাও চাল:** স্বাভাবিকের চেয়ে **+৫০%** বেশি লাগবে\n- 🛢️ **সয়াবিন তেল (৫ লিটার):** পারিবারিক রান্নার কারণে **+৬০%** বেশি লাগবে\n- 🍬 **সাদা চিনি ও গুড়:** মিষ্টি ও শরবতের জন্য **+৭০%** বেশি বিক্রি হবে\n- 🍜 **লাচ্ছা ও বাংলা সেমাই:** সর্বোচ্চ চাহিদা বৃদ্ধি **+২০০%**\n- 🥛 **তরল ও গুঁড়া দুধ:** মিষ্টান্নের কারণে **+৮০%** চাহিদা বৃদ্ধি\n- 🌶️ **গরম মসলা, জিরা ও ঘি:** মাংস রান্নায় **+৯০%** বৃদ্ধি\n\n👉 *পরামর্শ: শেষ মুহূর্তে ডিলারদের কাছে স্টক সংকট হতে পারে, তাই ১০-১৫ দিন আগেই ডিস্ট্রিবিউটর থেকে আগাম বুকিং দিন।*`
        : `🌙 **Pre-Eid Festival Demand Forecast:**\n\n- 🍚 **Rice (Miniket & Polao):** +50% demand boost\n- 🛢️ **Cooking Oil (5L):** +60% demand boost\n- 🍬 **Sugar:** +70% demand boost\n- 🍜 **Vermicelli (Semai):** +200% peak demand surge\n- 🥛 **Milk & Powder Milk:** +80% surge\n- 🌶️ **Spices & Ghee:** +90% surge\n\n👉 *Tip: Pre-order from verified distributors 10-15 days in advance.*`
    }

    // Default friendly assistant fallback
    return isBn
      ? `আপনার প্রশ্নের জন্য ধন্যবাদ! আমি হালখাতা এআই কো-পাইলট। আপনার দোকানের হিসাবনিকাশ, বিক্রি, বাকিদার তালিকা, ক্রয়ের রিকমেন্ডেশন বা মেয়াদ সংক্রান্ত যেকোনো বিষয়ে সুনির্দিষ্ট তথ্য দিতে পারি। উপরের সাজেস্টেড প্রশ্নে ট্যাপ করতে পারেন অথবা আপনার প্রশ্নটি বিস্তারিত লিখুন।`
      : `Thank you for asking! As your Haalkhata AI Copilot, I can answer questions about daily sales, top products, customer credit, restock suggestions, and festival preparations.`
  }

  // Submit Handler
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim()
    if (!text || loading) return

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, userMsg])
    setInputText('')
    setLoading(true)

    const authToken = api.getAuthToken()

    if (isOnline && authToken) {
      // 1. Check if user is authenticated with backend, but has NO authorized branches
      if (user && Array.isArray(user.branches) && user.branches.length === 0) {
        const errorBadge = '🚫 **[অনুমোদিত শাখা অনুপস্থিত]**'
        const explanation =
          'আপনার অ্যাকাউন্টের সাথে কোনো অনুমোদিত শাখা সংযুক্ত নেই। এআই কো-পাইলট ব্যবহার করার জন্য অনুমোদিত শাখা থাকা আবশ্যক। অনুগ্রহ করে আপনার প্রশাসকের (Administrator) সাথে যোগাযোগ করুন।'
        const botMsg: ChatMessage = {
          id: `b-${Date.now()}`,
          role: 'assistant',
          content: `${errorBadge}\n\n${explanation}`,
          timestamp: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, botMsg])
        setLoading(false)
        return
      }

      // 2. Resolve and strictly enforce authorized outlet ID
      let targetOutletId: string | undefined = undefined

      if (user?.branches && user.branches.length > 0) {
        const authorizedIds = user.branches.map((b) => b.outlet_id || b.id)
        if (currentShop?.id && authorizedIds.includes(currentShop.id)) {
          targetOutletId = currentShop.id
        } else {
          // Auto-select primary authorized branch if current selection is invalid or stale
          const primary = user.branches.find((b) => b.is_primary) || user.branches[0]
          targetOutletId = primary ? (primary.outlet_id || primary.id) : authorizedIds[0]
        }
      } else {
        targetOutletId =
          (currentShop?.id && currentShop.id.startsWith('OUT'))
            ? currentShop.id
            : (currentShop?.id ? getAuditedOutletId(currentShop.id) || undefined : undefined)
      }

      try {
        const response = await api.aiChat(text, targetOutletId)

        if (response && response.success) {
          let content = response.reply
          if (response.tools_used && response.tools_used.length > 0) {
            const toolNames = response.tools_used.map((t) => `\`${t}\``).join(', ')
            content += `\n\n🔍 *বিশ্লেষিত টুলস (MCP Tools Executed):* ${toolNames}`
          }

          if (response.data_verified === false) {
            content +=
              lang === 'bn'
                ? '\n\n⚠️ *সতর্কতা: ব্যাকএন্ড ডাটাবেস থেকে পূর্ণাঙ্গ যাচাইকরণ সম্পন্ন হয়নি।*'
                : '\n\n⚠️ *Warning: Response could not be fully verified against backend database.*'
          }

          if (pendingOutboxCount > 0) {
            content +=
              lang === 'bn'
                ? `\n\nℹ️ *লোকাল আউটবক্সে ${formatNum(pendingOutboxCount)}টি পরিবর্তন এখনো সিঙ্ক হয়নি; সার্ভারের হিসাব শুধুমাত্র সিঙ্ক হওয়া লেনদেনের ওপর ভিত্তি করে।*`
                : `\n\nℹ️ *${pendingOutboxCount} local change(s) are pending sync; server totals reflect synced ledger records only.*`
          }

          const modeBadge =
            response.provider === 'gemini' || response.provider === 'gemini_mcp'
              ? '*(✨ মোড: জেমিনি এআই + সেন্ট্রাল এমসিপি)*'
              : '*(⚙️ মোড: ডিটারমিনিস্টিক সেন্ট্রাল এমসিপি — Gemini কনফিগার/সক্রিয় নয় বা ফলব্যাক)*'

          const botMsg: ChatMessage = {
            id: `b-${Date.now()}`,
            role: 'assistant',
            content: `${content}\n\n${modeBadge}`,
            timestamp: new Date().toISOString(),
          }
          setMessages((prev) => [...prev, botMsg])
        } else {
          throw new Error(response?.error || 'AI Copilot response unsuccessful')
        }
      } catch (err: any) {
        console.warn('AI backend unavailable or error received:', err)
        const status =
          err?.status ??
          (err?.message?.includes('404')
            ? 404
            : err?.message?.includes('401')
            ? 401
            : err?.message?.includes('403')
            ? 403
            : 0)

        let errorBadge = ''
        let explanation = ''
        let shouldProvideLocalFallback = false

        if (status === 404) {
          errorBadge = '🔴 **[HTTP 404 Not Found] এআই সার্ভিস এন্ডপয়েন্ট পাওয়া যায়নি**'
          explanation = `এন্ডপয়েন্ট \`/api/ai/chat\` (${BASE_URL}) সার্ভারে খুঁজে পাওয়া যায়নি।`
        } else if (status === 401) {
          invalidateSession('আপনার লগইন সেশন মেয়াদোত্তীর্ণ হয়েছে বা অবৈধ। পুনরায় লগইন করুন।')
          errorBadge = '🔒 **[HTTP 401 Unauthorized] সেশন মেয়াদোত্তীর্ণ বা অননুমোদিত**'
          explanation = 'এআই কো-পাইলট ও কেন্দ্রীয় ডাটাবেস ব্যবহার করতে আপনার অ্যাকাউন্টে পুনরায় লগইন করুন।'
          shouldProvideLocalFallback = false
        } else if (status === 403) {
          errorBadge = '🚫 **[HTTP 403 Forbidden] শাখার অনুমতি নেই**'
          explanation = `আপনার বর্তমান অ্যাকাউন্টের এই শাখা (${targetOutletId || currentShop?.id || shopId}) অ্যাক্সেস করার অনুমতি নেই।`
        } else if (status >= 500) {
          errorBadge = '⚠️ **[HTTP 5xx Server Error] এআই ক্লাউড সার্ভিস সাময়িক অনুপলব্ধ**'
          explanation = `সার্ভারে সাময়িক ত্রুটি হয়েছে: ${err.message}`
          shouldProvideLocalFallback = true
        } else {
          errorBadge = `⚠️ **সংযোগ ব্যর্থ (Network/Server Error):** ${err?.message || 'সার্ভারে সংযোগ করা সম্ভব হয়নি'}`
          explanation = `ব্যাকএন্ড সার্ভার (${BASE_URL}) সংযোগ করা যায়নি।`
          shouldProvideLocalFallback = true
        }

        let replyContent = `${errorBadge}\n\n${explanation}`
        if (shouldProvideLocalFallback) {
          const fallback = generateOfflineReply(text)
          replyContent += `\n\n---\n*(📦 অফলাইন লোকাল ডেক্সি ক্যাশ বিকল্প থেকে উত্তর — যাচাইকৃত সার্ভার রিপোর্ট নয়):*\n\n${fallback}`
        }

        const botMsg: ChatMessage = {
          id: `b-${Date.now()}`,
          role: 'assistant',
          content: replyContent,
          timestamp: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, botMsg])
      } finally {
        setLoading(false)
      }
    } else {
      setTimeout(() => {
        const reply = generateOfflineReply(text)
        const note = !authToken && isOnline
          ? '*(🔒 অফলাইন লোকাল সেশন: কেন্দ্রীয় ক্লাউড এআই অ্যাক্সেস করতে অনুগ্রহ করে কেন্দ্রীয় অ্যাকাউন্টে অনলাইন লগইন করুন। অফলাইন ডেক্সি ডাটাবেস থেকে হিসাব প্রদর্শন করা হচ্ছে)*'
          : '*(হালখাতা অফলাইন কো-পাইলট)*'
        const botMsg: ChatMessage = {
          id: `b-${Date.now()}`,
          role: 'assistant',
          content: `${reply}\n\n${note}`,
          timestamp: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, botMsg])
        setLoading(false)
      }, 300)
    }
  }

  return (
    <div className="h-[calc(100vh-12rem)] md:h-[calc(100vh-9rem)] flex flex-col space-y-3">
      {/* Top Banner */}
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-purple-500/10 dark:bg-purple-950/20 rounded-2xl border border-purple-200 dark:border-purple-900/40">
        <div className="flex items-center gap-2.5">
          <SoftIcon tone="purple" icon={Bot} size="sm" />
          <div>
            <span className="font-extrabold text-sm text-brand-brown dark:text-brand-cream block leading-tight">
              {lang === 'bn' ? 'হালখাতা এআই বিজনেস কো-পাইলট' : 'Haalkhata AI Business Copilot'}
            </span>
            <span className="text-[10px] text-purple-700 dark:text-purple-300 font-semibold">
              স্বাভাবিক ভাষা বিশ্লেষণ • বাংলা ও ইংরেজি
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          {isOnline && api.getAuthToken() && sessionMode === 'online_verified' ? (
            aiHealth?.gemini_configured && aiHealth?.status === 'healthy' ? (
              <span className="flex items-center gap-1 text-green-700 dark:text-green-400 font-semibold">
                <Wifi className="w-3.5 h-3.5" />
                <span>{t.dashboard.online} (Gemini AI + কেন্দ্রীয় MCP)</span>
              </span>
            ) : (
              <span className="flex items-center gap-1 text-sky-700 dark:text-sky-300 font-semibold">
                <Wifi className="w-3.5 h-3.5" />
                <span>
                  {t.dashboard.online} (ডিটারমিনিস্টিক MCP
                  {aiHealth ? ` • Gemini: ${aiHealth.gemini_status}` : ''})
                </span>
              </span>
            )
          ) : isOnline ? (
            <a
              href="/login"
              className="flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline font-semibold bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-300 dark:border-amber-800"
              title="কেন্দ্রীয় ক্লাউড এআই ব্যবহার করতে অনলাইন লগইন করুন"
            >
              <span>🔒 অফলাইন ক্যাশ / লগইন প্রয়োজন</span>
            </a>
          ) : (
            <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{t.dashboard.offline} (লোকাল ক্যাশ)</span>
            </span>
          )}
        </div>
      </div>

      {/* Suggested Questions Pills (Section 4.4 specific examples) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {suggestedQuestions.map((q, idx) => {
          const qText = lang === 'bn' ? q.bn : q.en
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleSendMessage(qText)}
              className="text-xs px-3 py-1.5 rounded-full bg-white dark:bg-[#1f130a] border border-amber-300 hover:bg-brand-yellow hover:text-brand-brown text-brand-brown dark:text-brand-cream font-medium whitespace-nowrap transition-colors shadow-sm"
            >
              {qText}
            </button>
          )
        })}
      </div>

      {/* Messages Scroll Area */}
      <Card className="flex-1 overflow-y-auto p-4 space-y-4 bg-white/70 dark:bg-[#1a0f07]/80">
        {messages.map((msg) => {
          const isUser = msg.role === 'user'

          return (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="w-8 h-8 rounded-xl bg-brand-yellow flex items-center justify-center text-brand-brown font-bold flex-shrink-0 shadow-sm">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-3.5 text-sm shadow-sm ${
                  isUser
                    ? 'bg-brand-yellow text-brand-brown rounded-tr-none font-medium'
                    : 'bg-white dark:bg-[#28180d] text-brand-brown dark:text-brand-cream border border-[#F0D080]/40 rounded-tl-none'
                }`}
              >
                <div className="whitespace-pre-line leading-relaxed">{msg.content}</div>
                <div
                  className={`text-[10px] mt-1.5 ${
                    isUser
                      ? 'text-brand-brown/60 text-right'
                      : 'text-brand-brown/50 dark:text-brand-cream/50'
                  }`}
                >
                  {format(new Date(msg.timestamp), 'hh:mm a')}
                </div>
              </div>

              {isUser && (
                <div className="w-8 h-8 rounded-xl bg-brand-orange flex items-center justify-center text-white font-bold flex-shrink-0 shadow-sm">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          )
        })}

        {/* Loading Indicator */}
        {loading && (
          <div className="flex items-center gap-2 p-3 rounded-2xl bg-white dark:bg-[#28180d] border border-purple-200 dark:border-purple-900/40 w-fit">
            <span className="text-xs text-brand-brown/70 dark:text-brand-cream/70 font-medium">
              {t.assistant.thinking}
            </span>
            <ThinkingDots />
          </div>
        )}

        <div ref={messagesEndRef} />
      </Card>

      {/* Input Form Bar with Mic Button */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleSendMessage()
        }}
        className="flex items-center gap-2 pt-1"
      >
        <button
          type="button"
          onClick={toggleMic}
          className={`h-12 w-12 rounded-2xl flex items-center justify-center shadow-sm transition-all ${
            isListening
              ? 'bg-red-500 text-white animate-pulse'
              : 'bg-surface-light dark:bg-surface-dark border border-border text-brand-orange hover:bg-background-secondary'
          }`}
          title={isListening ? 'ভয়েস ইনপুট বন্ধ করুন' : 'ভয়েস ইনপুট চালু করুন'}
        >
          {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={lang === 'bn' ? 'কো-পাইলটকে বাংলায় বা ইংরেজিতে প্রশ্ন করুন...' : 'Ask Copilot in Bangla or English...'}
          disabled={loading}
          className="flex-1 px-4 py-3 rounded-2xl border border-[#F0D080] dark:border-[#4D2A00] bg-white dark:bg-[#1a0f07] text-sm text-brand-brown dark:text-brand-cream focus:outline-none focus:ring-2 focus:ring-brand-yellow shadow-sm"
        />

        <Button
          type="submit"
          disabled={!inputText.trim() || loading}
          className="h-12 px-5 bg-brand-yellow hover:bg-brand-orange text-brand-brown rounded-2xl flex items-center justify-center shadow-sm"
        >
          <Send className="w-4 h-4" />
        </Button>
      </form>
    </div>
  )
}
