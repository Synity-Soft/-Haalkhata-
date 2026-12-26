import { useState, useRef, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Sun,
  Moon,
  Monitor,
  Wifi,
  WifiOff,
  RefreshCw,
  Bell,
  Menu,
  ChevronDown,
  User,
  LogOut,
  MapPin,
  Plus,
  Clock,
  Package,
  CheckCircle2,
  CreditCard,
  ArrowRight,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLang } from '@/i18n'
import { useTheme } from '@/providers/ThemeProvider'
import { useShopContext } from '@/hooks/useShopContext'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useAuth } from '@/context/AuthContext'
import { useBatches, useProducts, useCredits } from '@/db/hooks'
import { usePerfTier } from '@/lib/perf'
import { ProfileModal } from '@/components/profile/ProfileModal'

interface HeaderProps {
  onMenuClick?: () => void
  isSidebarOpen?: boolean
}

type ThemeOption = 'light' | 'dark' | 'system'

export function Header({ onMenuClick }: HeaderProps) {
  const navigate = useNavigate()
  const { t, lang, setLang } = useLang()
  const { theme, setTheme, isDark } = useTheme()
  const { currentShop, shops, setCurrentShop, isSyncing, lastSyncAt } = useShopContext()
  const { user, logout } = useAuth()
  const isOnline = useOnlineStatus()
  const { canAnimate, tier } = usePerfTier()
  const isAnimated = canAnimate && tier !== 'low'

  const [shopDropdownOpen, setShopDropdownOpen] = useState(false)
  const [themeDropdownOpen, setThemeDropdownOpen] = useState(false)
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false)
  const [readNotifIds, setReadNotifIds] = useState<string[]>([])
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [profileModalTab, setProfileModalTab] = useState<'profile' | 'branches'>('profile')

  const shopRef = useRef<HTMLDivElement>(null)
  const themeRef = useRef<HTMLDivElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)

  // Fetch batches, products, and credits strictly scoped to active (user, shop)
  const batches = useBatches(currentShop?.id || '', user?.id) || []
  const products = useProducts(currentShop?.id || '', user?.id) || []
  const credits = useCredits(currentShop?.id || '', user?.id) || []

  // Close dropdowns on outside click or Escape key
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (shopRef.current && !shopRef.current.contains(e.target as Node)) {
        setShopDropdownOpen(false)
      }
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeDropdownOpen(false)
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifDropdownOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setShopDropdownOpen(false)
        setThemeDropdownOpen(false)
        setNotifDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  // Calculate live notifications
  const notifications = useMemo(() => {
    const list: Array<{
      id: string
      type: 'expiry' | 'stock' | 'credit' | 'system'
      title: string
      desc: string
      time: string
      link: string
      urgent?: boolean
    }> = []

    const now = Date.now()

    // 1. Expiring batches (within 15 days, or already expired)
    for (const b of batches) {
      const qty = b.quantity ?? (b as any).currentQuantity ?? 0
      if (b.deleted || qty <= 0) continue
      const diffDays = Math.ceil((new Date(b.expiryDate).getTime() - now) / (1000 * 60 * 60 * 24))
      if (diffDays <= 15) {
        const prod = products.find((p) => p.id === b.productId)
        const prodName = lang === 'bn' ? (prod?.name || 'পণ্য') : (prod?.nameEn || prod?.name || 'Product')
        list.push({
          id: `exp-${b.id}`,
          type: 'expiry',
          urgent: diffDays <= 3,
          title: diffDays <= 0
            ? (lang === 'bn' ? `${prodName} মেয়াদোত্তীর্ণ হয়েছে!` : `${prodName} has expired!`)
            : (lang === 'bn' ? `${prodName} - মেয়াদ ${diffDays} দিনে শেষ হবে` : `${prodName} expires in ${diffDays} days`),
          desc: lang === 'bn' ? `${qty} একক মজুদ দ্রুত নিষ্পত্তি করুন` : `Discount or return ${qty} remaining units`,
          time: diffDays <= 3 ? (lang === 'bn' ? 'জরুরি' : 'Urgent') : (lang === 'bn' ? 'আসন্ন' : 'Upcoming'),
          link: '/expiry',
        })
      }
    }

    // 2. Low stock products (current stock <= 15)
    for (const p of products) {
      if (p.deleted) continue
      const prodBatches = batches.filter((b) => b.productId === p.id && !b.deleted)
      const currentStock = prodBatches.reduce((sum, b) => sum + (b.quantity ?? (b as any).currentQuantity ?? 0), 0)
      if (currentStock <= 15) {
        const prodName = lang === 'bn' ? p.name : (p.nameEn || p.name)
        list.push({
          id: `stock-${p.id}`,
          type: 'stock',
          urgent: currentStock <= 5,
          title: lang === 'bn' ? `${prodName} মজুদ কমে গেছে` : `Low stock for ${prodName}`,
          desc: lang === 'bn' ? `বর্তমানে মাত্র ${currentStock} একক বাকি আছে` : `Only ${currentStock} units left in stock`,
          time: lang === 'bn' ? 'পুনর্বিক্রয়' : 'Reorder',
          link: '/purchase',
        })
      }
    }

    // 3. Unpaid customer credits
    const unpaidCredits = credits.filter((c) => !c.deleted && !c.isPaid)
    if (unpaidCredits.length > 0) {
      const totalDue = unpaidCredits.reduce((sum, c) => sum + (c.amount ?? (c as any).dueAmount ?? 0), 0)
      list.push({
        id: 'credit-unpaid-summary',
        type: 'credit',
        urgent: false,
        title: lang === 'bn' ? `${unpaidCredits.length} জন কাস্টমারের বাকি আদায় বাকি` : `${unpaidCredits.length} pending customer dues`,
        desc: lang === 'bn' ? `মোট বাকি ৳${totalDue} — সময়মতো তাগাদা দিন` : `Total pending ৳${totalDue} to collect`,
        time: lang === 'bn' ? 'বাকির খাতা' : 'Credit',
        link: '/credit',
      })
    }

    // 4. System status
    if (list.length === 0) {
      list.push({
        id: 'sys-all-good',
        type: 'system',
        title: lang === 'bn' ? 'সবকিছু স্বাভাবিক আছে ✓' : 'All systems operating smoothly ✓',
        desc: lang === 'bn' ? 'মজুদ, মেয়াদ ও বাকির কোনো জরুরি ঝুঁকি নেই' : 'No urgent stock, expiry, or credit risks right now',
        time: lang === 'bn' ? 'স্ট্যাটাস' : 'Status',
        link: '/',
      })
    }

    return list.slice(0, 10)
  }, [batches, products, credits, lang])

  const unreadCount = notifications.filter((n) => !readNotifIds.includes(n.id) && n.type !== 'system').length

  const markAllAsRead = () => {
    setReadNotifIds(notifications.map((n) => n.id))
  }

  const themeOptions: { value: ThemeOption; icon: React.ReactNode; label: string }[] = [
    { value: 'light', icon: <Sun className="w-4 h-4" />, label: lang === 'bn' ? 'আলো' : 'Light' },
    { value: 'dark', icon: <Moon className="w-4 h-4" />, label: lang === 'bn' ? 'অন্ধকার' : 'Dark' },
    { value: 'system', icon: <Monitor className="w-4 h-4" />, label: lang === 'bn' ? 'সিস্টেম' : 'System' },
  ]

  function formatLastSync() {
    if (!lastSyncAt) return null
    const diff = Math.floor((Date.now() - lastSyncAt.getTime()) / 60000)
    if (diff < 1) return lang === 'bn' ? 'এইমাত্র' : 'Just now'
    return lang === 'bn'
      ? `শেষ সিঙ্ক: ${diff} মিনিট আগে`
      : `Last sync: ${diff}m ago`
  }

  const syncLabel = isSyncing
    ? lang === 'bn'
      ? 'সিঙ্ক হচ্ছে...'
      : 'Syncing...'
    : formatLastSync()

  return (
    <>
      <header className="sticky top-0 z-30 w-full px-3 sm:px-5 lg:px-6 pt-3 pb-2 pointer-events-none">
        <div
          className={cn(
            'liquid-glass pointer-events-auto rounded-full px-2.5 sm:px-4 py-1.5',
            'min-h-[54px] flex items-center gap-1.5 sm:gap-2.5 text-hk-text'
          )}
        >
          {/* Mobile: hamburger */}
          <button
            type="button"
            onClick={onMenuClick}
            aria-label={lang === 'bn' ? 'মেনু খুলুন' : 'Open menu'}
            className="lg:hidden min-w-[48px] min-h-[48px] -ml-1 flex items-center justify-center rounded-full text-hk-text hover:bg-hk-surface2 transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Logo with Link to Home (Mobile & Tablet, since Sidebar renders desktop brand) */}
          <Link
            to="/"
            className="flex items-center gap-1.5 shrink-0 hover:opacity-90 active:scale-95 transition-all group lg:hidden"
            title={lang === 'bn' ? 'হোমপেজে যান' : 'Go to Home'}
          >
            <img src="/logo.png" alt="হালখাতা" className="w-8 h-8 object-contain group-hover:scale-105 transition-transform" />
            <span className="text-base sm:text-lg font-extrabold text-hk-text hidden xs:block leading-none">
              {lang === 'bn' ? 'হালখাতা' : 'Haalkhata'}
            </span>
          </Link>

          {/* Shop Location & Branch selector */}
          <div ref={shopRef} className="relative hidden sm:block lg:ml-1">
            <button
              type="button"
              onClick={() => {
                setShopDropdownOpen((p) => !p)
                setThemeDropdownOpen(false)
                setNotifDropdownOpen(false)
              }}
              aria-expanded={shopDropdownOpen}
              aria-haspopup="menu"
              className={cn(
                'flex items-center gap-2 px-3.5 py-1.5 rounded-full min-h-[40px]',
                'border border-hk-border bg-hk-surface2/80',
                'text-sm text-hk-text hover:border-hk-primary/60 transition-colors',
                'max-w-[250px]'
              )}
              title={lang === 'bn' ? 'দোকানের বর্তমান শাখা ও অন্যান্য শাখা' : 'Current Shop Location & Branches'}
            >
              <MapPin className="w-4 h-4 text-hk-primary shrink-0" />
              <span className="truncate font-semibold text-xs sm:text-sm">
                {lang === 'bn'
                  ? (currentShop?.name || 'দোকানের শাখা')
                  : (currentShop?.nameEn || currentShop?.name || 'Store Branch')}
              </span>
              <ChevronDown
                className={cn(
                  'w-3.5 h-3.5 text-hk-muted transition-transform shrink-0',
                  shopDropdownOpen && 'rotate-180'
                )}
              />
            </button>

            {shopDropdownOpen && (
              <div
                className={cn(
                  'absolute top-full left-0 mt-2 w-64 rounded-hk-lg overflow-hidden',
                  'bg-hk-surface text-hk-text',
                  'border border-hk-border',
                  'shadow-hk-lg z-50'
                )}
              >
                <div className="px-3.5 py-2 text-xs font-bold text-hk-primary uppercase tracking-wider border-b border-hk-border bg-hk-surface2/80 flex items-center justify-between">
                  <span>{lang === 'bn' ? 'দোকানের শাখাসমূহ' : 'Store Branches'}</span>
                  <span className="text-[10px] text-hk-muted">
                    {shops.length} {lang === 'bn' ? 'টি শাখা' : 'branches'}
                  </span>
                </div>

                <div className="max-h-60 overflow-y-auto">
                  {shops.map((shop) => (
                    <button
                      key={shop.id}
                      type="button"
                      onClick={() => {
                        setCurrentShop(shop)
                        setShopDropdownOpen(false)
                      }}
                      className={cn(
                        'w-full flex items-start gap-3 px-3.5 py-2.5 text-sm text-left transition-colors min-h-[44px]',
                        shop.id === currentShop?.id
                          ? 'text-hk-primaryText font-bold bg-hk-primary/20'
                          : 'text-hk-text hover:bg-hk-surface2/70'
                      )}
                    >
                      <MapPin className="w-4 h-4 shrink-0 text-hk-primary mt-0.5" />
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          {lang === 'bn' ? shop.name : (shop.nameEn || shop.name)}
                        </div>
                        <div className="text-[11px] opacity-65 truncate">
                          {shop.address || shop.location || (lang === 'bn' ? 'ঢাকা, বাংলাদেশ' : 'Dhaka, Bangladesh')}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                {/* Add new branch shortcut */}
                <div className="p-2 border-t border-hk-border bg-hk-surface2/70">
                  <button
                    type="button"
                    onClick={() => {
                      setShopDropdownOpen(false)
                      setProfileModalTab('branches')
                      setProfileModalOpen(true)
                    }}
                    className="w-full min-h-[44px] py-1.5 px-3 rounded-full text-xs font-bold text-hk-text bg-hk-surface border border-hk-border hover:bg-hk-primary hover:text-hk-primaryText transition-all flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? '+ নতুন শাখা যোগ করুন' : '+ Add New Branch'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Spacer */}
          <div className="flex-1" />

          {/* Sync status — desktop only */}
          {syncLabel && (
            <div className="hidden lg:flex items-center gap-1.5 text-xs text-hk-muted mr-1">
              <RefreshCw
                className={cn('w-3.5 h-3.5', isSyncing && isAnimated && 'animate-spin text-hk-primary')}
              />
              <span>{syncLabel}</span>
            </div>
          )}

          {/* Online/offline indicator */}
          <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-hk-surface2/80 border border-hk-border text-xs font-medium shrink-0">
            {isOnline ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-hk-success" />
                <span className="text-hk-success hidden sm:inline font-semibold">
                  {lang === 'bn' ? 'অনলাইন' : 'Online'}
                </span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-hk-danger" />
                <span className="text-hk-danger hidden sm:inline font-semibold">
                  {lang === 'bn' ? 'অফলাইন' : 'Offline'}
                </span>
              </>
            )}
          </div>

          {/* Language selector */}
          <div className="flex rounded-full overflow-hidden border border-hk-border bg-hk-surface2/80 shrink-0">
            {(['bn', 'en'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={cn(
                  'px-2.5 min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-[36px] text-xs font-bold transition-colors',
                  lang === l
                    ? 'bg-hk-primary text-hk-primaryText'
                    : 'text-hk-muted hover:text-hk-text hover:bg-hk-surface/70'
                )}
              >
                {l === 'bn' ? 'BN' : 'EN'}
              </button>
            ))}
          </div>

          {/* Theme switcher */}
          <div ref={themeRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setThemeDropdownOpen((p) => !p)
                setShopDropdownOpen(false)
                setNotifDropdownOpen(false)
              }}
              aria-label={lang === 'bn' ? 'থিম পরিবর্তন করুন' : 'Change theme'}
              aria-expanded={themeDropdownOpen}
              className={cn(
                'min-w-[48px] min-h-[48px] lg:min-w-[40px] lg:min-h-[40px] flex items-center justify-center rounded-full',
                'text-hk-text border border-hk-border bg-hk-surface2/80',
                'hover:border-hk-primary/60 transition-colors'
              )}
            >
              {isDark ? <Moon className="w-4 h-4 text-hk-primary" /> : <Sun className="w-4 h-4 text-hk-primary" />}
            </button>

            {themeDropdownOpen && (
              <div
                className={cn(
                  'absolute top-full right-0 mt-2 w-40 rounded-hk-md overflow-hidden',
                  'bg-hk-surface text-hk-text border border-hk-border shadow-hk-lg z-50'
                )}
              >
                {themeOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setTheme(opt.value)
                      setThemeDropdownOpen(false)
                    }}
                    className={cn(
                      'w-full flex items-center gap-2.5 px-3.5 min-h-[44px] text-sm',
                      'hover:bg-hk-surface2 transition-colors',
                      theme === opt.value
                        ? 'text-hk-primary font-bold bg-hk-primary/10'
                        : 'text-hk-text'
                    )}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Notification bell & Dropdown */}
          <div ref={notifRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifDropdownOpen((p) => !p)
                setShopDropdownOpen(false)
                setThemeDropdownOpen(false)
              }}
              aria-label={lang === 'bn' ? 'নোটিফিকেশন' : 'Notifications'}
              aria-expanded={notifDropdownOpen}
              className={cn(
                'relative min-w-[48px] min-h-[48px] lg:min-w-[40px] lg:min-h-[40px] flex items-center justify-center rounded-full',
                'text-hk-text border border-hk-border bg-hk-surface2/80',
                'hover:border-hk-primary/60 transition-colors'
              )}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span
                  className={cn(
                    'absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-hk-danger text-[#FFFDF8] text-[10px] font-bold flex items-center justify-center leading-none shadow-sm',
                    isAnimated && 'animate-pulse'
                  )}
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown Panel */}
            {notifDropdownOpen && (
              <div
                className={cn(
                  'fixed inset-x-3 top-20 sm:absolute sm:inset-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96 rounded-hk-lg overflow-hidden',
                  'bg-hk-surface text-hk-text border border-hk-border shadow-hk-lg z-50'
                )}
              >
                {/* Notification Header */}
                <div className="p-3.5 border-b border-hk-border bg-hk-surface2/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-hk-primary" />
                    <span className="text-xs font-bold text-hk-text">
                      {lang === 'bn' ? 'সতর্কবার্তা ও নোটিফিকেশন' : 'Alerts & Notifications'}
                    </span>
                    {unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-hk-primary text-hk-primaryText">
                        {unreadCount}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllAsRead}
                        className="text-[11px] font-bold text-hk-primary hover:underline px-2 py-1"
                      >
                        {lang === 'bn' ? 'সব পঠিত' : 'Mark all read'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifDropdownOpen(false)}
                      aria-label={t.common.close}
                      className="min-w-[48px] min-h-[48px] lg:min-w-[40px] lg:min-h-[40px] -my-1.5 -mr-1.5 rounded-full flex items-center justify-center text-hk-muted hover:text-hk-text hover:bg-hk-surface"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Notification Items List */}
                <div className="max-h-80 overflow-y-auto divide-y divide-hk-border/60">
                  {notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setNotifDropdownOpen(false)
                        navigate(item.link)
                      }}
                      className={cn(
                        'w-full text-left p-3 hover:bg-hk-surface2/60 transition-colors flex items-start gap-3',
                        !readNotifIds.includes(item.id) && item.type !== 'system' && 'bg-hk-primary/5'
                      )}
                    >
                      <div
                        className={cn(
                          'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 text-xs',
                          item.type === 'expiry'
                            ? item.urgent
                              ? 'bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                            : item.type === 'stock'
                            ? item.urgent
                              ? 'bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                              : 'bg-orange-100 text-orange-600 dark:bg-orange-950/60 dark:text-orange-400'
                            : item.type === 'credit'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : 'bg-green-100 text-green-600 dark:bg-green-950/60 dark:text-green-400'
                        )}
                      >
                        {item.type === 'expiry' ? (
                          <Clock className="w-3.5 h-3.5" />
                        ) : item.type === 'stock' ? (
                          <Package className="w-3.5 h-3.5" />
                        ) : item.type === 'credit' ? (
                          <CreditCard className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-hk-text line-clamp-1">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-hk-muted line-clamp-1 mt-0.5">
                          {item.desc}
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-1 text-[10px] font-semibold text-hk-primary mt-0.5">
                        <span>{item.time}</span>
                        <ArrowRight className="w-3 h-3" />
                      </div>
                    </button>
                  ))}
                </div>

                {/* Footer action */}
                <div className="p-2 border-t border-hk-border bg-hk-surface2/60 text-center">
                  <Link
                    to="/reports"
                    onClick={() => setNotifDropdownOpen(false)}
                    className="text-xs font-bold text-hk-muted hover:text-hk-primary transition-colors inline-block py-1.5"
                  >
                    {lang === 'bn' ? 'সকল রিপোর্ট ও পরিসংখ্যান দেখুন →' : 'View Full Reports & Analytics →'}
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* User profile & Logout */}
          {user && (
            <div className="flex items-center gap-1.5 pl-1.5 border-l border-hk-border shrink-0">
              <button
                type="button"
                onClick={() => {
                  setProfileModalTab('profile')
                  setProfileModalOpen(true)
                }}
                className="flex items-center gap-1.5 text-left hover:opacity-85 transition-opacity min-w-[48px] min-h-[48px] lg:min-w-0 lg:min-h-[40px] justify-center"
                title={lang === 'bn' ? 'মালিকের প্রোফাইল ও শাখা' : 'Owner Profile & Branches'}
              >
                <div className="hidden lg:flex flex-col text-right">
                  <span className="text-xs font-bold text-hk-text leading-tight">
                    {user.fullName || user.username}
                  </span>
                  <span className="text-[10px] text-hk-primary font-medium">
                    @{user.username}
                  </span>
                </div>
                <div className="w-11 h-11 lg:w-9 lg:h-9 rounded-full bg-hk-surface2 border border-hk-border flex items-center justify-center text-hk-text shadow-hk-sm">
                  <User className="w-4 h-4" />
                </div>
              </button>

              <button
                type="button"
                onClick={logout}
                title={t.auth.logout}
                aria-label={t.auth.logout}
                className={cn(
                  'min-w-[48px] min-h-[48px] lg:min-w-[40px] lg:min-h-[40px] flex items-center justify-center rounded-full',
                  'text-hk-danger border border-red-200 dark:border-red-900/50 bg-red-50/60 dark:bg-red-950/30',
                  'hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors'
                )}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Owner Profile & Branch Management Modal */}
      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        initialTab={profileModalTab}
      />
    </>
  )
}

export default Header
