import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ShoppingBag,
  User,
  Lock,
  Eye,
  EyeOff,
  Store,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Sun,
  Moon,
  Sparkles,
  TrendingUp,
  Package,
  ShieldCheck,
  UserCheck,
  UserPlus,
  MapPin,
  Plus,
  Trash2,
  Wallet,
  ThermometerSnowflake,
  Compass,
} from 'lucide-react'
import { useAuth, getOnboardingRouteForUser } from '@/context/AuthContext'
import { useLang } from '@/i18n'
import { useTheme } from '@/providers/ThemeProvider'
import { cn } from '@/lib/utils'
import { CrateAnimation } from '@/components/motion'
import {
  DHAKA_PILOT_ZONES,
  BENCHMARK_AREA_TYPES,
  BUSINESS_SIZES,
} from '@/lib/locations'
import type { ShopkeeperType } from '@/types'

const BD_DISTRICTS = [
  'Dhaka',
  'Chattogram',
  'Rajshahi',
  'Khulna',
  'Sylhet',
  'Barishal',
  'Rangpur',
  'Mymensingh',
  'Cumilla',
  'Gazipur',
  'Narayanganj',
  'Bogura',
  'Dinajpur',
  'Jashore',
  "Cox's Bazar",
  'Tangail',
]

export default function AuthPage() {
  const { login, register, authNotice, clearAuthNotice } = useAuth()
  const { t, lang, setLang } = useLang()
  const { isDark, setTheme } = useTheme()
  const navigate = useNavigate()

  const [mode, setMode] = useState<'login' | 'register'>('login')

  // Form states: User ID and User Password
  const [userId, setUserId] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [shopName, setShopName] = useState('')

  // Two-Journey & Dhaka Pilot Profile states (Phase 3 Step 1)
  const [shopkeeperType, setShopkeeperType] = useState<ShopkeeperType>('existing')
  const [primaryDistrict, setPrimaryDistrict] = useState('Dhaka')
  const [selectedZoneId, setSelectedZoneId] = useState('DHA-01')
  const [primaryArea, setPrimaryArea] = useState('Dhanmondi')
  const [selectedAreaType, setSelectedAreaType] = useState('Middle-income residential')
  const [selectedBusinessSize, setSelectedBusinessSize] = useState('Small')
  const [hasRefrigeration, setHasRefrigeration] = useState(false)
  const [initialBudgetBdt, setInitialBudgetBdt] = useState<string>('')
  const [extraBranches, setExtraBranches] = useState<Array<{ name: string; district: string; area: string; zone_id: string }>>([])

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const selectedZone = DHAKA_PILOT_ZONES.find((z) => z.zone_id === selectedZoneId) || DHAKA_PILOT_ZONES[0]

  const handleZoneChange = (newZoneId: string) => {
    setSelectedZoneId(newZoneId)
    const z = DHAKA_PILOT_ZONES.find((item) => item.zone_id === newZoneId)
    if (z && z.included_areas.length > 0) {
      setPrimaryArea(z.included_areas[0])
    }
  }

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    if (!userId.trim() || !password.trim()) {
      setErrorMessage(
        lang === 'bn'
          ? 'ইউজার আইডি এবং পাসওয়ার্ড উভয়ই প্রদান করুন।'
          : 'Please enter both User ID and Password.'
      )
      return
    }

    setIsSubmitting(true)
    try {
      const res = await login(userId, password)
      if (res.success) {
        setSuccessMessage(
          lang === 'bn'
            ? 'লগইন সফল হয়েছে! ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে...'
            : 'Login successful! Redirecting to ERP dashboard...'
        )
        const targetRoute = getOnboardingRouteForUser(res.user)
        setTimeout(() => {
          navigate(targetRoute, { replace: true })
        }, 350)
      } else {
        setErrorMessage(
          res.error ||
            (lang === 'bn'
              ? 'ভুল ইউজার আইডি অথবা পাসওয়ার্ড।'
              : 'Invalid User ID or Password. Please try again.')
        )
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Login failed')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    if (!userId.trim() || !password.trim()) {
      setErrorMessage(
        lang === 'bn'
          ? 'ইউজার আইডি এবং পাসওয়ার্ড উভয়ই প্রদান করুন।'
          : 'Please enter both User ID and Password.'
      )
      return
    }

    if (password !== confirmPassword) {
      setErrorMessage(t.auth.passwordMismatch)
      return
    }

    if (password.length < 4) {
      setErrorMessage(t.auth.passwordTooShort)
      return
    }

    let parsedBudget: number | undefined
    if (shopkeeperType === 'new') {
      const numeric = Number(initialBudgetBdt)
      if (!initialBudgetBdt.trim() || !Number.isFinite(numeric) || numeric <= 0) {
        setErrorMessage(
          lang === 'bn'
            ? 'নতুন দোকানের জন্য শূন্যের বেশি প্রাথমিক বিনিয়োগ বাজেট (৳) লিখুন।'
            : 'Please enter a positive initial startup budget in BDT for a new shop.'
        )
        return
      }
      parsedBudget = numeric
    }

    setIsSubmitting(true)
    try {
      const cleanArea = primaryArea.trim() || 'Dhanmondi'
      const primaryBranch = {
        name: shopName.trim() || `${cleanArea}, ${primaryDistrict}`,
        country: 'Bangladesh',
        district: primaryDistrict,
        city: primaryDistrict === 'Dhaka' ? 'Dhaka' : primaryDistrict,
        zone_id: selectedZoneId,
        area: cleanArea,
        area_type: selectedAreaType,
        business_size: selectedBusinessSize,
        has_refrigeration: hasRefrigeration,
      }
      const validExtra = extraBranches
        .filter((b) => b.area.trim())
        .map((b) => ({
          name: b.name || `${b.area.trim()}, ${b.district}`,
          country: 'Bangladesh',
          district: b.district,
          city: b.district === 'Dhaka' ? 'Dhaka' : b.district,
          zone_id: b.zone_id || selectedZoneId,
          area: b.area.trim(),
          area_type: selectedAreaType,
          business_size: selectedBusinessSize,
          has_refrigeration: hasRefrigeration,
        }))
      const allBranches = [primaryBranch, ...validExtra]

      const res = await register({
        username: userId,
        password,
        shopkeeper_type: shopkeeperType,
        fullName: fullName.trim() || undefined,
        shopName: primaryBranch.name,
        country: 'Bangladesh',
        district: primaryDistrict,
        city: primaryDistrict === 'Dhaka' ? 'Dhaka' : primaryDistrict,
        zone_id: selectedZoneId,
        area: cleanArea,
        area_type: selectedAreaType,
        business_size: selectedBusinessSize,
        has_refrigeration: hasRefrigeration,
        initial_budget_bdt: parsedBudget,
        branches: allBranches,
      })
      if (res.success) {
        setSuccessMessage(
          shopkeeperType === 'new'
            ? (lang === 'bn'
                ? 'অ্যাকাউন্ট তৈরি হয়েছে! স্মার্ট শপ স্টার্টার যাত্রায় নিয়ে যাওয়া হচ্ছে...'
                : 'Account registered! Opening Smart Shop Starter onboarding...')
            : (lang === 'bn'
                ? 'অ্যাকাউন্ট তৈরি হয়েছে! বর্তমান স্টক অনবোর্ডিংয়ে নিয়ে যাওয়া হচ্ছে...'
                : 'Account registered! Opening existing-shop onboarding...')
        )
        const targetRoute = res.onboardingRoute || (shopkeeperType === 'new' ? '/onboarding/starter' : '/onboarding/existing')
        setTimeout(() => {
          navigate(targetRoute, { replace: true })
        }, 350)
      } else {
        setErrorMessage(res.error || 'Registration failed')
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Registration failed')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-background text-text transition-colors duration-150">
      {/* Top Header Bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src="/logo.png" alt="হালখাতা" className="w-10 h-10 object-contain drop-shadow-sm" />
          <div>
            <span className="font-extrabold text-lg tracking-tight text-text block leading-tight">
              {lang === 'bn' ? 'হালখাতা' : 'Haalkhata'}
            </span>
            <span className="text-xs font-semibold text-accent block">
              Smart Grocery
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Language Toggle */}
          <div className="flex items-center rounded-xl border border-border bg-card p-0.5 shadow-sm">
            {(['bn', 'en'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={cn(
                  'px-2.5 py-1 text-xs font-bold rounded-lg transition-all',
                  lang === l
                    ? 'bg-accent text-[#493522] shadow-sm'
                    : 'text-text-secondary hover:bg-background-secondary'
                )}
              >
                {l === 'bn' ? 'বাংলা' : 'EN'}
              </button>
            ))}
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            aria-label="Toggle Theme"
            className="w-9 h-9 rounded-xl border border-border bg-card flex items-center justify-center text-text hover:bg-background-secondary transition-colors shadow-sm"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-text" />}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-4 sm:py-8">
        <div className="w-full max-w-md sm:max-w-lg">
          {/* Required Titles */}
          <div className="text-center mb-5 sm:mb-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-100/90 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-800/80 text-brand-brown dark:text-amber-300 text-xs font-bold mb-2.5 shadow-sm">
              <Sparkles className="w-3.5 h-3.5 text-brand-orange animate-pulse" />
              <span>Smart Grocery Management System</span>
            </div>

            {/* Title track with Haalkhata Logo */}
            <div className="flex flex-col items-center justify-center">
              <img src="/logo.png" alt="হালখাতা" className="w-44 sm:w-56 object-contain mb-2 drop-shadow-md hover:scale-105 transition-transform" />
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-text">
                {lang === 'bn' ? 'হালখাতা' : 'Haalkhata'}
              </h1>
            </div>

            {/* Secondary title line */}
            <p className="mt-2 text-sm sm:text-base md:text-lg font-semibold text-accent max-w-md mx-auto leading-relaxed">
              {lang === 'bn' ? 'স্মার্ট মুদিখানা ও ইনভেন্টরি ম্যানেজমেন্ট সিস্টেম' : 'Smart Grocery Inventory & Management System'}
            </p>

            {/* Smart Grocery Flow Crate Animation */}
            <div className="mt-3">
              <CrateAnimation />
            </div>
          </div>

          {/* Authentication Card */}
          <div className="bg-card rounded-3xl border border-border shadow-card p-5 sm:p-7">
            {/* 2-Mode Selector: Log In (Shop Owner) | Account Registration */}
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-amber-50 dark:bg-black/40 border border-amber-200/60 dark:border-amber-900/40 mb-5 gap-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setErrorMessage(null)
                  setSuccessMessage(null)
                }}
                className={cn(
                  'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-bold text-sm transition-all duration-200',
                  mode === 'login'
                    ? 'bg-brand-yellow text-brand-brown shadow-md shadow-amber-500/20'
                    : 'text-brand-brown/70 dark:text-brand-cream/70 hover:text-brand-brown dark:hover:text-brand-cream'
                )}
              >
                <UserCheck className="w-4 h-4" />
                <span>{lang === 'bn' ? 'লগইন (মালিক)' : 'Sign In'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('register')
                  setErrorMessage(null)
                  setSuccessMessage(null)
                }}
                className={cn(
                  'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-bold text-sm transition-all duration-200',
                  mode === 'register'
                    ? 'bg-brand-yellow text-brand-brown shadow-md shadow-amber-500/20'
                    : 'text-brand-brown/70 dark:text-brand-cream/70 hover:text-brand-brown dark:hover:text-brand-cream'
                )}
              >
                <UserPlus className="w-4 h-4" />
                <span>{lang === 'bn' ? 'নতুন অ্যাকাউন্ট' : 'Register'}</span>
              </button>
            </div>

            {/* Session Notice (e.g. Expired JWT / Re-auth Required) */}
            {authNotice && !errorMessage && (
              <div className="mb-4 flex items-start justify-between gap-2.5 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs sm:text-sm">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-brand-orange" />
                  <span className="font-medium">{authNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={clearAuthNotice}
                  className="text-xs underline shrink-0"
                >
                  {lang === 'bn' ? 'বন্ধ' : 'Dismiss'}
                </button>
              </div>
            )}

            {/* Error Message */}
            {errorMessage && (
              <div className="mb-4 flex items-start gap-2.5 p-3 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs sm:text-sm animate-in fade-in duration-200">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600 dark:text-red-400" />
                <span className="font-medium">{errorMessage}</span>
              </div>
            )}

            {/* Success Message */}
            {successMessage && (
              <div className="mb-4 flex items-start gap-2.5 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm animate-in fade-in duration-200">
                <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="font-medium">{successMessage}</span>
              </div>
            )}

            {/* Sign In Form: User ID and User Password */}
            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream uppercase tracking-wider mb-1.5">
                    {lang === 'bn' ? 'ইউজার আইডি' : 'User ID'}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-brand-brown/40 dark:text-brand-cream/40">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      placeholder={lang === 'bn' ? 'আপনার ইউজার আইডি দিন' : 'Enter your User ID'}
                      autoFocus
                      required
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-black/30 text-brand-brown dark:text-brand-cream placeholder:text-brand-brown/40 dark:placeholder:text-brand-cream/30 focus:outline-none focus:ring-2 focus:ring-brand-yellow focus:border-transparent text-sm transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream uppercase tracking-wider mb-1.5">
                    {lang === 'bn' ? 'ইউজার পাসওয়ার্ড' : 'User Password'}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-brand-brown/40 dark:text-brand-cream/40">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={lang === 'bn' ? 'পাসওয়ার্ড দিন' : 'Enter your password'}
                      required
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-black/30 text-brand-brown dark:text-brand-cream placeholder:text-brand-brown/40 dark:placeholder:text-brand-cream/30 focus:outline-none focus:ring-2 focus:ring-brand-yellow focus:border-transparent text-sm transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-brand-brown/40 dark:text-brand-cream/40 hover:text-brand-brown dark:hover:text-brand-cream"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full mt-2 py-3 px-4 rounded-xl font-extrabold text-sm sm:text-base text-brand-brown bg-gradient-to-r from-brand-yellow via-amber-400 to-brand-yellow hover:brightness-105 active:scale-[0.99] shadow-lg shadow-amber-500/25 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <div className="w-5 h-5 border-2 border-brand-brown border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>{lang === 'bn' ? 'দোকানের সিস্টেমে সাইন ইন করুন' : 'Sign In as Shop Owner'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {/* Footer Switcher */}
                <div className="text-center pt-3 border-t border-amber-100 dark:border-amber-900/40">
                  <span className="text-xs text-brand-brown/70 dark:text-brand-cream/70">
                    {t.auth.dontHaveAccount}{' '}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register')
                      setErrorMessage(null)
                    }}
                    className="text-xs font-bold text-brand-orange hover:underline focus:outline-none"
                  >
                    {t.auth.registerNow}
                  </button>
                </div>
              </form>
            ) : (
              /* Register Form */
              <form onSubmit={handleRegister} className="space-y-3">
                {/* Shopkeeper Type Selection Cards (Two-Journey Architecture) */}
                <div>
                  <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream uppercase tracking-wider mb-1.5">
                    {lang === 'bn' ? 'দোকানদারের ধরন নির্বাচন করুন' : 'Select Your Shopkeeper Journey'} <span className="text-red-500">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShopkeeperType('existing')}
                      className={cn(
                        'p-3 rounded-2xl border-2 text-left transition-all',
                        shopkeeperType === 'existing'
                          ? 'border-brand-orange bg-amber-50/90 dark:bg-amber-950/40 ring-2 ring-brand-yellow/60'
                          : 'border-border bg-background hover:border-amber-300'
                      )}
                    >
                      <div className="flex items-center gap-2 font-extrabold text-xs text-brand-brown dark:text-brand-cream">
                        <Store className="w-4 h-4 text-brand-orange shrink-0" />
                        <span>{lang === 'bn' ? 'বিদ্যমান দোকানদার' : 'Existing Shopkeeper'}</span>
                      </div>
                      <p className="text-[11px] font-semibold text-text mt-1">
                        আমার আগে থেকেই মুদি দোকান আছে
                      </p>
                      <p className="text-[10px] text-text-secondary mt-0.5">
                        {lang === 'bn' ? 'বর্তমান স্টক ও বিক্রি সরাসরি যুক্ত করুন' : 'Bring your existing shop & stock'}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShopkeeperType('new')}
                      className={cn(
                        'p-3 rounded-2xl border-2 text-left transition-all',
                        shopkeeperType === 'new'
                          ? 'border-emerald-600 bg-emerald-50/90 dark:bg-emerald-950/40 ring-2 ring-emerald-400/50'
                          : 'border-border bg-background hover:border-emerald-300'
                      )}
                    >
                      <div className="flex items-center gap-2 font-extrabold text-xs text-brand-brown dark:text-brand-cream">
                        <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{lang === 'bn' ? 'নতুন দোকানদার' : 'New Shopkeeper'}</span>
                      </div>
                      <p className="text-[11px] font-semibold text-text mt-1">
                        আমি নতুন মুদি দোকান শুরু করছি
                      </p>
                      <p className="text-[10px] text-text-secondary mt-0.5">
                        {lang === 'bn' ? 'স্মার্ট শপ স্টার্টার গাইড যাত্রা' : 'Smart Shop Starter journey'}
                      </p>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream uppercase tracking-wider mb-1">
                    {lang === 'bn' ? 'ইউজার আইডি' : 'User ID'} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-brand-brown/40 dark:text-brand-cream/40">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      placeholder={lang === 'bn' ? 'নতুন ইউজার আইডি দিন' : 'Enter User ID (e.g. my_shop)'}
                      required
                      autoFocus
                      className="w-full pl-10 pr-4 py-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-black/30 text-brand-brown dark:text-brand-cream placeholder:text-brand-brown/40 dark:placeholder:text-brand-cream/30 focus:outline-none focus:ring-2 focus:ring-brand-yellow focus:border-transparent text-sm transition-all"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream uppercase tracking-wider mb-1">
                      {lang === 'bn' ? 'মালিকের নাম' : 'Owner Name'}
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={lang === 'bn' ? 'উদাঃ রহিম আহমেদ' : 'e.g. Rahim Ahmed'}
                      className="w-full px-3.5 py-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-black/30 text-brand-brown dark:text-brand-cream placeholder:text-brand-brown/40 dark:placeholder:text-brand-cream/30 focus:outline-none focus:ring-2 focus:ring-brand-yellow focus:border-transparent text-sm transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream uppercase tracking-wider mb-1">
                      {lang === 'bn' ? 'দোকানের নাম / ব্র্যান্ড' : 'Shop / Brand Name'}
                    </label>
                    <input
                      type="text"
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder={lang === 'bn' ? 'উদাঃ হাট-বাজার সুপার গ্রোসারি' : 'e.g. Haat-Bazar Super Grocery'}
                      className="w-full px-3.5 py-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-black/30 text-brand-brown dark:text-brand-cream placeholder:text-brand-brown/40 dark:placeholder:text-brand-cream/30 focus:outline-none focus:ring-2 focus:ring-brand-yellow focus:border-transparent text-sm transition-all"
                    />
                  </div>
                </div>

                {/* Dhaka City Pilot Location & Market Profile (Geographic Zone kept separate from Area Type) */}
                <div className="p-3 rounded-2xl bg-amber-50/80 dark:bg-black/40 border border-amber-200/80 dark:border-amber-900/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-xs font-bold text-brand-orange">
                      <MapPin className="w-4 h-4" />
                      <span>{lang === 'bn' ? 'দোকানের অবস্থান (বাংলাদেশ • ঢাকা পাইলট)' : 'Shop Location (Bangladesh • Dhaka Pilot)'}</span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/80 dark:bg-black/40 border border-border font-semibold text-text-secondary">
                      Bangladesh
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-brand-brown/70 dark:text-brand-cream/70 mb-1">
                        {lang === 'bn' ? 'জেলা / শহর' : 'District / City'} <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={primaryDistrict}
                        onChange={(e) => setPrimaryDistrict(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-border bg-input text-text text-xs focus:ring-2 focus:ring-accent focus:outline-none"
                      >
                        {BD_DISTRICTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-text-secondary mb-1">
                        {lang === 'bn' ? 'ঢাকা জোন (৮টি পাইলট জোন)' : 'Dhaka Pilot Zone (8 Zones)'} <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={selectedZoneId}
                        onChange={(e) => handleZoneChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-border bg-input text-text text-xs focus:ring-2 focus:ring-accent focus:outline-none"
                      >
                        {DHAKA_PILOT_ZONES.map((z) => (
                          <option key={z.zone_id} value={z.zone_id}>
                            {z.zone_id} — {lang === 'bn' ? z.zone_name_bn : z.zone_name} ({z.included_areas.join(', ')})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-text-secondary mb-1">
                      {lang === 'bn' ? 'নির্দিষ্ট এলাকা / মহল্লা (জোন অনুযায়ী)' : 'Specific Area / Neighbourhood (Zone-Matched)'} <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={primaryArea}
                      onChange={(e) => setPrimaryArea(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-xl border border-border bg-input text-text text-xs focus:ring-2 focus:ring-accent focus:outline-none"
                    >
                      {selectedZone.included_areas.map((areaName) => (
                        <option key={areaName} value={areaName}>
                          {areaName}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Orthogonal Market Profile: Area Type & Business Size */}
                  <div className="pt-2 border-t border-amber-200/60 dark:border-amber-900/40 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-text-secondary mb-1 flex items-center gap-1">
                        <Compass className="w-3 h-3 text-brand-orange" />
                        <span>{lang === 'bn' ? 'এলাকার বাজারের ধরন (Area Type)' : 'Market Environment (Area Type)'}</span>
                      </label>
                      <select
                        value={selectedAreaType}
                        onChange={(e) => setSelectedAreaType(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-border bg-input text-text text-xs focus:ring-2 focus:ring-accent focus:outline-none"
                      >
                        {BENCHMARK_AREA_TYPES.map((a) => (
                          <option key={a.value} value={a.value}>
                            {lang === 'bn' ? `${a.labelBn} (${a.labelEn})` : a.labelEn}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-text-secondary mb-1">
                        {lang === 'bn' ? 'দোকানের আকার (Business Size)' : 'Shop Scale (Business Size)'}
                      </label>
                      <select
                        value={selectedBusinessSize}
                        onChange={(e) => setSelectedBusinessSize(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-border bg-input text-text text-xs focus:ring-2 focus:ring-accent focus:outline-none"
                      >
                        {BUSINESS_SIZES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {lang === 'bn' ? s.labelBn : s.labelEn}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Refrigeration & Conditional Initial Budget */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center pt-1">
                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-border bg-white/70 dark:bg-black/30 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={hasRefrigeration}
                        onChange={(e) => setHasRefrigeration(e.target.checked)}
                        className="w-4 h-4 accent-brand-orange rounded"
                      />
                      <ThermometerSnowflake className="w-4 h-4 text-sky-600 shrink-0" />
                      <span className="font-semibold text-text">
                        {lang === 'bn' ? 'দোকানে ফ্রিজ/কুলার আছে' : 'Refrigeration Available'}
                      </span>
                    </label>

                    {shopkeeperType === 'new' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-1 flex items-center gap-1">
                          <Wallet className="w-3 h-3" />
                          <span>{lang === 'bn' ? 'প্রাথমিক পুঁজি / বাজেট (৳)' : 'Initial Budget (BDT)'} <span className="text-red-500">*</span></span>
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="100"
                          required={shopkeeperType === 'new'}
                          value={initialBudgetBdt}
                          onChange={(e) => setInitialBudgetBdt(e.target.value)}
                          placeholder={lang === 'bn' ? 'উদাঃ ৫০,০০০' : 'e.g. 50000'}
                          className="w-full px-3 py-2 rounded-xl border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-black/40 text-text text-xs font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  {/* Extra branches dynamically added during registration */}
                  {extraBranches.map((b, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl border border-dashed border-border bg-background-secondary space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-text">
                          {lang === 'bn' ? `শাখা ${idx + 2}` : `Branch ${idx + 2}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExtraBranches(extraBranches.filter((_, i) => i !== idx))}
                          className="text-red-500 hover:text-red-700 text-xs flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? 'মুছুন' : 'Remove'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={b.district}
                          onChange={(e) => {
                            const updated = [...extraBranches]
                            updated[idx].district = e.target.value
                            setExtraBranches(updated)
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-input text-text text-xs focus:ring-2 focus:ring-accent"
                        >
                          {BD_DISTRICTS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        <select
                          value={b.zone_id}
                          onChange={(e) => {
                            const updated = [...extraBranches]
                            const nextZoneId = e.target.value
                            const nextZone = DHAKA_PILOT_ZONES.find((z) => z.zone_id === nextZoneId) || DHAKA_PILOT_ZONES[0]
                            updated[idx].zone_id = nextZoneId
                            updated[idx].area = nextZone.included_areas[0]
                            updated[idx].name = `${nextZone.included_areas[0]}, ${updated[idx].district}`
                            setExtraBranches(updated)
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-input text-text text-xs focus:ring-2 focus:ring-accent"
                        >
                          {DHAKA_PILOT_ZONES.map((z) => (
                            <option key={z.zone_id} value={z.zone_id}>
                              {z.zone_id} ({z.zone_name})
                            </option>
                          ))}
                        </select>
                        <select
                          value={b.area}
                          onChange={(e) => {
                            const updated = [...extraBranches]
                            updated[idx].area = e.target.value
                            updated[idx].name = `${e.target.value}, ${updated[idx].district}`
                            setExtraBranches(updated)
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-input text-text text-xs focus:ring-2 focus:ring-accent"
                        >
                          {(DHAKA_PILOT_ZONES.find((z) => z.zone_id === b.zone_id)?.included_areas || []).map((areaName) => (
                            <option key={areaName} value={areaName}>
                              {areaName}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setExtraBranches([
                        ...extraBranches,
                        { name: '', district: primaryDistrict, area: selectedZone.included_areas[0], zone_id: selectedZoneId },
                      ])
                    }
                    className="w-full py-1.5 px-3 rounded-xl border border-dashed border-amber-400 dark:border-amber-700 text-brand-orange hover:bg-amber-100/60 dark:hover:bg-white/5 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? '+ অন্য কোনো শাখা থাকলে যোগ করুন' : '+ Add More Branches'}</span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream uppercase tracking-wider mb-1">
                    {lang === 'bn' ? 'ইউজার পাসওয়ার্ড' : 'User Password'} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-brand-brown/40 dark:text-brand-cream/40">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={lang === 'bn' ? 'কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড' : 'At least 4 characters'}
                      required
                      className="w-full pl-10 pr-10 py-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-black/30 text-brand-brown dark:text-brand-cream placeholder:text-brand-brown/40 dark:placeholder:text-brand-cream/30 focus:outline-none focus:ring-2 focus:ring-brand-yellow focus:border-transparent text-sm transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-brand-brown/40 dark:text-brand-cream/40 hover:text-brand-brown dark:hover:text-brand-cream"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-brand-brown dark:text-brand-cream uppercase tracking-wider mb-1">
                    {t.auth.confirmPassword} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-brand-brown/40 dark:text-brand-cream/40">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t.auth.confirmPasswordPlaceholder}
                      required
                      className="w-full pl-10 pr-10 py-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-black/30 text-brand-brown dark:text-brand-cream placeholder:text-brand-brown/40 dark:placeholder:text-brand-cream/30 focus:outline-none focus:ring-2 focus:ring-brand-yellow focus:border-transparent text-sm transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-brand-brown/40 dark:text-brand-cream/40 hover:text-brand-brown dark:hover:text-brand-cream"
                      tabIndex={-1}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Submit Register */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full mt-3 py-3 px-4 rounded-xl font-extrabold text-sm sm:text-base text-brand-brown bg-gradient-to-r from-brand-yellow via-amber-400 to-brand-yellow hover:brightness-105 active:scale-[0.99] shadow-lg shadow-amber-500/25 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <div className="w-5 h-5 border-2 border-brand-brown border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>{lang === 'bn' ? 'দোকানের অ্যাকাউন্ট খুলুন' : 'Register Shop Account'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {/* Switch back to Login */}
                <div className="text-center pt-2 border-t border-amber-100 dark:border-amber-900/40">
                  <span className="text-xs text-brand-brown/70 dark:text-brand-cream/70">
                    {t.auth.alreadyHaveAccount}{' '}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login')
                      setErrorMessage(null)
                    }}
                    className="text-xs font-bold text-brand-orange hover:underline focus:outline-none"
                  >
                    {t.auth.signInNow}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Feature Highlights */}
          <div className="mt-6 grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-2xl bg-card border border-border shadow-card">
              <Package className="w-5 h-5 mx-auto text-accent mb-1" />
              <div className="text-xs font-bold text-text">
                {lang === 'bn' ? 'স্মার্ট স্টক' : 'Smart Stock'}
              </div>
              <div className="text-[10px] text-text-secondary">
                {lang === 'bn' ? 'মেয়াদ ও ব্যাচ' : 'AI Expiry & Batch'}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-card border border-border shadow-card">
              <TrendingUp className="w-5 h-5 mx-auto text-accent mb-1" />
              <div className="text-xs font-bold text-text">
                {lang === 'bn' ? 'চাহিদা পূর্বাভাস' : 'Demand Forecast'}
              </div>
              <div className="text-[10px] text-text-secondary">
                {lang === 'bn' ? 'বহু-শাখা হিসাব' : 'Multi-Branch'}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-card border border-border shadow-card">
              <ShieldCheck className="w-5 h-5 mx-auto text-success mb-1" />
              <div className="text-xs font-bold text-text">
                {lang === 'bn' ? 'মালিকের ড্যাশবোর্ড' : 'Shop Owner'}
              </div>
              <div className="text-[10px] text-text-secondary">
                {lang === 'bn' ? 'পূর্ণ নিয়ন্ত্রণ' : 'Full ERP Access'}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full text-center py-3 px-4 text-xs text-brand-brown/60 dark:text-brand-cream/50">
        <p>
          © {new Date().getFullYear()} হালখাতা (Haalkhata) — {t.auth.systemSubtitle}
        </p>
      </footer>
    </div>
  )
}
