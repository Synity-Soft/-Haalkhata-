import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Moon,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  ThermometerSnowflake,
  Trash2,
  TrendingUp,
  User,
  UserCheck,
  UserPlus,
  Plus,
  Wallet,
  X,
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
import {
  BD_DISTRICTS,
  composeAddressLine,
  evaluatePasswordStrength,
  isDuplicateUsernameError,
  sanitizeUserId,
  suggestUserId,
} from '@/lib/authRegistration'
import { ShopLocationPicker } from '@/components/auth/ShopLocationPicker'
import type { ShopkeeperType } from '@/types'

export default function AuthPage() {
  const { login, register, authNotice, clearAuthNotice } = useAuth()
  const { t, lang, setLang } = useLang()
  const { isDark, setTheme } = useTheme()
  const navigate = useNavigate()

  const [mode, setMode] = useState<'login' | 'register'>('login')

  // Core credentials (login keeps legacy validation permissive; register uses smart User ID + strength rules)
  const [userId, setUserId] = useState('')
  const [userIdEditedManually, setUserIdEditedManually] = useState(false)
  const [copiedId, setCopiedId] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [shopName, setShopName] = useState('')

  // Two-Journey & Dhaka Pilot Location/Market Profile
  const [shopkeeperType, setShopkeeperType] = useState<ShopkeeperType>('existing')
  const [primaryDistrict, setPrimaryDistrict] = useState('Dhaka')
  const [selectedZoneId, setSelectedZoneId] = useState('DHA-01')
  const [primaryArea, setPrimaryArea] = useState('Dhanmondi')
  const [streetAddress, setStreetAddress] = useState('')
  const [locationCoords, setLocationCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [selectedAreaType, setSelectedAreaType] = useState('Middle-income residential')
  const [selectedBusinessSize, setSelectedBusinessSize] = useState('Small')
  const [hasRefrigeration, setHasRefrigeration] = useState(false)
  const [initialBudgetBdt, setInitialBudgetBdt] = useState<string>('')
  const [extraBranches, setExtraBranches] = useState<
    Array<{ name: string; district: string; area: string; zone_id: string }>
  >([])

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [duplicateIdHit, setDuplicateIdHit] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const selectedZone =
    DHAKA_PILOT_ZONES.find((z) => z.zone_id === selectedZoneId) || DHAKA_PILOT_ZONES[0]

  // Auto-suggest an editable User ID from owner/shop name in Register mode unless user edited it manually
  useEffect(() => {
    if (mode !== 'register' || userIdEditedManually) return
    const hasNameInput = fullName.trim().length >= 2 || shopName.trim().length >= 2
    if (!hasNameInput) return
    const timer = window.setTimeout(() => {
      setUserId((prev) => prev || suggestUserId(fullName, shopName))
    }, 220)
    return () => window.clearTimeout(timer)
  }, [mode, fullName, shopName, userIdEditedManually])

  const passwordEvaluation = evaluatePasswordStrength(password)

  const handleZoneChange = (newZoneId: string) => {
    setSelectedZoneId(newZoneId)
    const z = DHAKA_PILOT_ZONES.find((item) => item.zone_id === newZoneId)
    if (z && z.included_areas.length > 0) {
      setPrimaryArea(z.included_areas[0])
    }
  }

  const handleRegenerateUserId = () => {
    const next = suggestUserId(fullName, shopName)
    setUserId(next)
    setUserIdEditedManually(false)
    setDuplicateIdHit(false)
    setErrorMessage(null)
  }

  const handleCopyUserId = async () => {
    const clean = userId.trim()
    if (!clean || typeof navigator === 'undefined' || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(clean)
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 1800)
    } catch {
      // Clipboard write optional
    }
  }

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode)
    setErrorMessage(null)
    setSuccessMessage(null)
    setDuplicateIdHit(false)
    if (nextMode === 'login') {
      setUserIdEditedManually(false)
    }
  }

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)
    setDuplicateIdHit(false)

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
        window.setTimeout(() => {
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
      setErrorMessage(err?.message || 'Login failed')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)
    setDuplicateIdHit(false)

    const cleanUsername = sanitizeUserId(userId)
    if (!cleanUsername || !password.trim()) {
      setErrorMessage(
        lang === 'bn'
          ? 'ইউজার আইডি এবং পাসওয়ার্ড উভয়ই প্রদান করুন।'
          : 'Please enter both User ID and Password.'
      )
      return
    }

    if (cleanUsername.length < 3) {
      setErrorMessage(
        lang === 'bn'
          ? 'ইউজার আইডি কমপক্ষে ৩ অক্ষরের হতে হবে (যেমন: rahim_1234)।'
          : 'User ID must be at least 3 characters (e.g. rahim_1234).'
      )
      return
    }

    if (!passwordEvaluation.meetsMinimumPolicy) {
      setErrorMessage(
        lang === 'bn'
          ? 'নতুন অ্যাকাউন্টের জন্য কমপক্ষে ৮ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন (বড় অক্ষর, ছোট অক্ষর এবং সংখ্যা সহ)।'
          : 'Please use a strong password (at least 8 characters with uppercase, lowercase, and a number).'
      )
      return
    }

    if (password !== confirmPassword) {
      setErrorMessage(t.auth.passwordMismatch)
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
      const isDhaka = primaryDistrict === 'Dhaka'
      const cleanArea = isDhaka
        ? selectedZone.included_areas.includes(primaryArea)
          ? primaryArea
          : selectedZone.included_areas[0]
        : primaryArea.trim() || primaryDistrict

      const fullAddressLine = composeAddressLine(streetAddress, cleanArea, primaryDistrict)

      const primaryBranch = {
        name: shopName.trim() || `${cleanArea}, ${primaryDistrict}`,
        country: 'Bangladesh',
        district: primaryDistrict,
        city: isDhaka ? 'Dhaka' : primaryDistrict,
        zone_id: isDhaka ? selectedZoneId : '',
        area: cleanArea,
        area_type: selectedAreaType,
        business_size: selectedBusinessSize,
        has_refrigeration: hasRefrigeration,
      }

      const validExtra = extraBranches
        .filter((b) => b.area.trim() || b.district.trim())
        .map((b) => {
          const bIsDhaka = b.district === 'Dhaka'
          return {
            name: b.name || `${b.area.trim() || b.district}, ${b.district}`,
            country: 'Bangladesh',
            district: b.district,
            city: bIsDhaka ? 'Dhaka' : b.district,
            zone_id: bIsDhaka ? b.zone_id || selectedZoneId : '',
            area: b.area.trim() || b.district,
            area_type: selectedAreaType,
            business_size: selectedBusinessSize,
            has_refrigeration: hasRefrigeration,
          }
        })

      const allBranches = [primaryBranch, ...validExtra]

      const res = await register({
        username: cleanUsername,
        password,
        shopkeeper_type: shopkeeperType,
        fullName: fullName.trim() || undefined,
        shopName: primaryBranch.name,
        address: fullAddressLine,
        country: 'Bangladesh',
        district: primaryDistrict,
        city: isDhaka ? 'Dhaka' : primaryDistrict,
        zone_id: isDhaka ? selectedZoneId : '',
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
            ? lang === 'bn'
              ? 'অ্যাকাউন্ট তৈরি হয়েছে! স্মার্ট শপ স্টার্টার যাত্রায় নিয়ে যাওয়া হচ্ছে...'
              : 'Account registered! Opening Smart Shop Starter onboarding...'
            : lang === 'bn'
            ? 'অ্যাকাউন্ট তৈরি হয়েছে! বর্তমান স্টক অনবোর্ডিংয়ে নিয়ে যাওয়া হচ্ছে...'
            : 'Account registered! Opening existing-shop onboarding...'
        )
        const targetRoute =
          res.onboardingRoute ||
          (shopkeeperType === 'new' ? '/onboarding/starter' : '/onboarding/existing')
        window.setTimeout(() => {
          navigate(targetRoute, { replace: true })
        }, 350)
      } else {
        const msg = res.error || 'Registration failed'
        if (isDuplicateUsernameError(msg)) {
          setDuplicateIdHit(true)
          setErrorMessage(
            lang === 'bn'
              ? `ইউজার আইডি "${cleanUsername}" ইতিমধ্যে ব্যবহৃত হচ্ছে। অনুগ্রহ করে আইডি পরিবর্তন করুন অথবা নতুন প্রস্তাবিত আইডি নিন।`
              : `User ID "${cleanUsername}" is already taken on the server. Edit it or generate another suggestion.`
          )
        } else {
          setErrorMessage(msg)
        }
      }
    } catch (err: any) {
      const msg = err?.message || 'Registration failed'
      if (isDuplicateUsernameError(msg)) {
        setDuplicateIdHit(true)
      }
      setErrorMessage(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const strengthColorClass =
    passwordEvaluation.level === 'strong'
      ? 'bg-hk-success'
      : passwordEvaluation.level === 'good'
      ? 'bg-hk-primary'
      : passwordEvaluation.level === 'fair'
      ? 'bg-hk-warning'
      : 'bg-hk-danger'

  const strengthLabel =
    passwordEvaluation.level === 'strong'
      ? lang === 'bn'
        ? 'মজবুত (Strong)'
        : 'Strong'
      : passwordEvaluation.level === 'good'
      ? lang === 'bn'
        ? 'ভালো (Good)'
        : 'Good'
      : passwordEvaluation.level === 'fair'
      ? lang === 'bn'
        ? 'মাঝারি (Fair)'
        : 'Fair'
      : lang === 'bn'
      ? 'দুর্বল (Weak)'
      : 'Weak'

  const ruleLabels: Record<string, string> = {
    minLength: lang === 'bn' ? 'কমপক্ষে ৮ অক্ষর' : 'At least 8 characters',
    uppercase: lang === 'bn' ? 'বড় হাতের অক্ষর (A–Z)' : 'Uppercase letter (A–Z)',
    lowercase: lang === 'bn' ? 'ছোট হাতের অক্ষর (a–z)' : 'Lowercase letter (a–z)',
    digit: lang === 'bn' ? 'কমপক্ষে একটি সংখ্যা (0–9)' : 'At least one number (0–9)',
    special: lang === 'bn' ? 'বিশেষ চিহ্ন (!@# — প্রস্তাবিত)' : 'Special character (!@# — recommended)',
  }

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-hk-bg text-hk-text transition-colors duration-150">
      {/* Top Header Bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="হালখাতা" className="w-10 h-10 object-contain drop-shadow-sm" />
          <div>
            <span className="font-extrabold text-lg tracking-tight text-hk-text block leading-tight">
              {lang === 'bn' ? 'হালখাতা' : 'Haalkhata'}
            </span>
            <span className="text-xs font-semibold text-hk-primary block">
              {lang === 'bn' ? 'স্মার্ট মুদিখানা ও পরিবেশক প্ল্যাটফর্ম' : 'Smart Grocery & Distributor Platform'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Language Toggle */}
          <div className="flex items-center rounded-full border border-hk-border bg-hk-surface p-0.5 shadow-hk-sm">
            {(['bn', 'en'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={cn(
                  'min-h-[36px] px-3 py-1 text-xs font-bold rounded-full transition-all',
                  lang === l
                    ? 'bg-hk-primary text-hk-primaryText shadow-hk-sm'
                    : 'text-hk-muted hover:text-hk-text'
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
            className="w-12 h-12 sm:w-10 sm:h-10 rounded-full border border-hk-border bg-hk-surface flex items-center justify-center text-hk-text hover:border-hk-primary transition-colors shadow-hk-sm"
          >
            {isDark ? <Sun className="w-4 h-4 text-hk-primary" /> : <Moon className="w-4 h-4 text-hk-text" />}
          </button>
        </div>
      </header>

      {/* Main Split Editorial Layout */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-8 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
          {/* Left Brand Showcase Column */}
          <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-6">
            <div className="rounded-hk-xl bg-[#382719] text-[#FAF7EF] dark:bg-[#24211D] dark:text-[#F5F2EB] border border-[#D9AD35]/35 p-6 sm:p-7 shadow-hk-md space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D9AD35]/20 border border-[#D9AD35]/40 text-[#E6B84C] text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>AI-Powered Grocery OS • Dhaka Pilot</span>
              </div>

              <div className="flex items-center gap-4">
                <img
                  src="/logo.png"
                  alt="হালখাতা"
                  className="w-20 h-20 object-contain drop-shadow-md rounded-2xl bg-[#FAF7EF]/95 p-1.5 shrink-0"
                />
                <div>
                  <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[#FAF7EF]">
                    {lang === 'bn' ? 'হালখাতা' : 'Haalkhata'}
                  </h1>
                  <p className="text-sm text-[#E2D6C3] mt-1 leading-relaxed">
                    {lang === 'bn'
                      ? 'স্মার্ট মুদিখানা, FEFO মজুদ, মেয়াদ সতর্কতা ও বাকি হিসাবের পূর্ণাঙ্গ সিস্টেম'
                      : 'Complete Grocery POS, FEFO Inventory, Expiry Alert & Hybrid Credit System'}
                  </p>
                </div>
              </div>

              <div className="pt-1">
                <CrateAnimation />
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-white/10 text-center">
                <div className="p-2.5 rounded-hk-md bg-white/5 border border-white/10">
                  <Package className="w-4 h-4 mx-auto text-[#E6B84C] mb-1" />
                  <p className="text-[11px] font-bold text-[#FAF7EF]">
                    {lang === 'bn' ? 'স্মার্ট স্টক' : 'Smart Stock'}
                  </p>
                  <p className="text-[10px] text-[#C9BAA5]">
                    {lang === 'bn' ? 'FEFO ব্যাচ' : 'FEFO Batch'}
                  </p>
                </div>
                <div className="p-2.5 rounded-hk-md bg-white/5 border border-white/10">
                  <TrendingUp className="w-4 h-4 mx-auto text-[#E6B84C] mb-1" />
                  <p className="text-[11px] font-bold text-[#FAF7EF]">
                    {lang === 'bn' ? 'চাহিদা পূর্বাভাস' : 'Forecast AI'}
                  </p>
                  <p className="text-[10px] text-[#C9BAA5]">
                    {lang === 'bn' ? 'বহু-শাখা' : 'Multi-Branch'}
                  </p>
                </div>
                <div className="p-2.5 rounded-hk-md bg-white/5 border border-white/10">
                  <ShieldCheck className="w-4 h-4 mx-auto text-emerald-400 mb-1" />
                  <p className="text-[11px] font-bold text-[#FAF7EF]">
                    {lang === 'bn' ? 'হাইব্রিড সিঙ্ক' : 'Offline First'}
                  </p>
                  <p className="text-[10px] text-[#C9BAA5]">
                    {lang === 'bn' ? 'সার্ভার সুরক্ষিত' : 'SQLite Verified'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Auth Form Column */}
          <div className="lg:col-span-7">
            <div className="rounded-hk-xl bg-hk-surface border border-hk-border shadow-hk-md p-5 sm:p-7">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 p-1 rounded-full bg-hk-surface2 border border-hk-border mb-5 gap-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={cn(
                    'min-h-[44px] flex items-center justify-center gap-2 py-2 px-3 rounded-full font-bold text-sm transition-all',
                    mode === 'login'
                      ? 'bg-hk-primary text-hk-primaryText shadow-hk-sm'
                      : 'text-hk-muted hover:text-hk-text'
                  )}
                >
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>{lang === 'bn' ? 'লগইন (মালিক)' : 'Sign In'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={cn(
                    'min-h-[44px] flex items-center justify-center gap-2 py-2 px-3 rounded-full font-bold text-sm transition-all',
                    mode === 'register'
                      ? 'bg-hk-primary text-hk-primaryText shadow-hk-sm'
                      : 'text-hk-muted hover:text-hk-text'
                  )}
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>{lang === 'bn' ? 'নতুন অ্যাকাউন্ট' : 'Register'}</span>
                </button>
              </div>

              {/* Session Notice */}
              {authNotice && !errorMessage && (
                <div className="mb-4 flex items-start justify-between gap-2.5 p-3 rounded-hk-md bg-hk-warning-soft border border-hk-warning/40 text-hk-text text-xs sm:text-sm">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-hk-warning" />
                    <span className="font-medium">{authNotice}</span>
                  </div>
                  <button type="button" onClick={clearAuthNotice} className="text-xs underline shrink-0">
                    {lang === 'bn' ? 'বন্ধ' : 'Dismiss'}
                  </button>
                </div>
              )}

              {/* Error Banner */}
              {errorMessage && (
                <div
                  role="alert"
                  className="mb-4 flex flex-col gap-2 p-3 rounded-hk-md bg-hk-danger-soft border border-hk-danger/40 text-hk-danger text-xs sm:text-sm"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span className="font-medium">{errorMessage}</span>
                  </div>
                  {duplicateIdHit && mode === 'register' && (
                    <button
                      type="button"
                      onClick={handleRegenerateUserId}
                      className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-hk-surface border border-hk-danger/40 text-hk-text text-xs font-bold hover:border-hk-primary"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'bn' ? 'নতুন ইউজার আইডি প্রস্তাব করুন' : 'Suggest another User ID'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Success Banner */}
              {successMessage && (
                <div className="mb-4 flex items-start gap-2.5 p-3 rounded-hk-md bg-hk-success-soft border border-hk-success/40 text-hk-success text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                  <span className="font-medium">{successMessage}</span>
                </div>
              )}

              {/* LOGIN FORM */}
              {mode === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-hk-text">
                      {lang === 'bn' ? 'আপনার দোকানে স্বাগতম' : 'Welcome back'}
                    </h2>
                    <p className="text-xs text-hk-muted mt-0.5">
                      {lang === 'bn'
                        ? 'আপনার ইউজার আইডি ও পাসওয়ার্ড দিয়ে প্রবেশ করুন।'
                        : 'Sign in with your User ID and password.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-hk-text mb-1.5">
                      {lang === 'bn' ? 'ইউজার আইডি (User ID)' : 'User ID'}
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-hk-muted">
                        <User className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        value={userId}
                        onChange={(e) => setUserId(e.target.value)}
                        placeholder={lang === 'bn' ? 'আপনার ইউজার আইডি দিন' : 'Enter your User ID'}
                        autoComplete="username"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        autoFocus
                        required
                        className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-hk-text placeholder:text-hk-muted/70 focus:outline-none focus:ring-2 focus:ring-hk-primary text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-hk-text mb-1.5">
                      {lang === 'bn' ? 'পাসওয়ার্ড (Password)' : 'User Password'}
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-hk-muted">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={lang === 'bn' ? 'পাসওয়ার্ড দিন' : 'Enter your password'}
                        autoComplete="current-password"
                        required
                        className="w-full min-h-[46px] pl-10 pr-12 py-2.5 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-hk-text placeholder:text-hk-muted/70 focus:outline-none focus:ring-2 focus:ring-hk-primary text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 min-w-[44px] px-3 flex items-center justify-center text-hk-muted hover:text-hk-text"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[48px] py-3 px-5 rounded-full font-bold text-sm sm:text-base bg-hk-primary hover:bg-hk-primaryHover text-hk-primaryText shadow-hk-md transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <div className="w-5 h-5 border-2 border-hk-primaryText border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <span>{lang === 'bn' ? 'দোকানের সিস্টেমে সাইন ইন করুন' : 'Sign In as Shop Owner'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="text-center pt-3 border-t border-hk-border">
                    <span className="text-xs text-hk-muted">{t.auth.dontHaveAccount} </span>
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="text-xs font-bold text-hk-primary hover:underline"
                    >
                      {t.auth.registerNow}
                    </button>
                  </div>
                </form>
              ) : (
                /* REGISTER FORM */
                <form onSubmit={handleRegister} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-hk-text">
                      {lang === 'bn' ? 'নতুন দোকানদার অ্যাকাউন্ট' : 'Create Shop Account'}
                    </h2>
                    <p className="text-xs text-hk-muted mt-0.5">
                      {lang === 'bn'
                        ? 'আপনার দোকানের ধরন, অবস্থান ও নিরাপত্তা তথ্য দিয়ে শুরু করুন।'
                        : 'Set up your shop profile, location, User ID, and strong password.'}
                    </p>
                  </div>

                  {/* Two-Journey Selection */}
                  <div>
                    <label className="block text-xs font-bold text-hk-text mb-1.5">
                      {lang === 'bn' ? 'দোকানদারের ধরন নির্বাচন করুন' : 'Select Your Shopkeeper Journey'}{' '}
                      <span className="text-hk-danger">*</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShopkeeperType('existing')}
                        className={cn(
                          'p-3.5 rounded-hk-md border-2 text-left transition-all',
                          shopkeeperType === 'existing'
                            ? 'border-hk-primary bg-hk-primary-soft shadow-hk-sm'
                            : 'border-hk-border bg-hk-surface2/40 hover:border-hk-primary/50'
                        )}
                      >
                        <div className="flex items-center gap-2 font-extrabold text-xs text-hk-text">
                          <Store className="w-4 h-4 text-hk-primary shrink-0" />
                          <span>{lang === 'bn' ? 'বিদ্যমান দোকানদার' : 'Existing Shopkeeper'}</span>
                        </div>
                        <p className="text-[11px] font-semibold text-hk-text mt-1">
                          {lang === 'bn' ? 'আমার আগে থেকেই মুদি দোকান আছে' : 'I already operate a grocery shop'}
                        </p>
                        <p className="text-[10px] text-hk-muted mt-0.5">
                          {lang === 'bn' ? 'বর্তমান স্টক ও বাকি সরাসরি যুক্ত করুন' : 'Bring your existing stock & balances'}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShopkeeperType('new')}
                        className={cn(
                          'p-3.5 rounded-hk-md border-2 text-left transition-all',
                          shopkeeperType === 'new'
                            ? 'border-hk-success bg-hk-success-soft shadow-hk-sm'
                            : 'border-hk-border bg-hk-surface2/40 hover:border-hk-success/50'
                        )}
                      >
                        <div className="flex items-center gap-2 font-extrabold text-xs text-hk-text">
                          <Sparkles className="w-4 h-4 text-hk-success shrink-0" />
                          <span>{lang === 'bn' ? 'নতুন দোকানদার' : 'New Shopkeeper'}</span>
                        </div>
                        <p className="text-[11px] font-semibold text-hk-text mt-1">
                          {lang === 'bn' ? 'আমি নতুন মুদি দোকান শুরু করছি' : 'I am starting a new grocery shop'}
                        </p>
                        <p className="text-[10px] text-hk-muted mt-0.5">
                          {lang === 'bn' ? 'এআই স্মার্ট শপ স্টার্টার গাইড যাত্রা' : 'AI Smart Shop Starter guidance'}
                        </p>
                      </button>
                    </div>
                  </div>

                  {/* Owner & Shop Name */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-hk-text mb-1">
                        {lang === 'bn' ? 'মালিকের নাম' : 'Owner Name'}
                      </label>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={lang === 'bn' ? 'উদাঃ রহিম আহমেদ' : 'e.g. Rahim Ahmed'}
                        autoComplete="name"
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-hk-text placeholder:text-hk-muted/70 focus:outline-none focus:ring-2 focus:ring-hk-primary text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-hk-text mb-1">
                        {lang === 'bn' ? 'দোকানের নাম / ব্র্যান্ড' : 'Shop / Brand Name'}
                      </label>
                      <input
                        type="text"
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        placeholder={lang === 'bn' ? 'উদাঃ হালখাতা সুপার স্টোর' : 'e.g. Haalkhata Super Store'}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-hk-text placeholder:text-hk-muted/70 focus:outline-none focus:ring-2 focus:ring-hk-primary text-sm"
                      />
                    </div>
                  </div>

                  {/* Smart Auto-Suggested & Editable User ID */}
                  <div
                    className={cn(
                      'rounded-hk-lg border p-3.5 space-y-2.5',
                      duplicateIdHit
                        ? 'border-hk-danger bg-hk-danger-soft/50'
                        : 'border-hk-primary/45 bg-hk-primary-soft/45'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label htmlFor="reg-user-id" className="text-xs font-bold text-hk-text">
                        {lang === 'bn'
                          ? 'ইউজার আইডি (লগইন করার ইউজারনেম)'
                          : 'User ID (Your Unique Login Username)'}{' '}
                        <span className="text-hk-danger">*</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleRegenerateUserId}
                          className="min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-full bg-hk-surface border border-hk-border text-[11px] font-bold text-hk-text hover:border-hk-primary inline-flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{lang === 'bn' ? 'স্বয়ংক্রিয় প্রস্তাব' : 'Suggest ID'}</span>
                        </button>
                        {userId.trim() && (
                          <button
                            type="button"
                            onClick={handleCopyUserId}
                            className="min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-full bg-hk-surface border border-hk-border text-[11px] font-bold text-hk-text hover:border-hk-primary inline-flex items-center gap-1"
                          >
                            {copiedId ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 text-hk-success" />
                                <span>{lang === 'bn' ? 'কপি হয়েছে' : 'Copied'}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>{lang === 'bn' ? 'কপি' : 'Copy'}</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-hk-muted">
                        <User className="w-4 h-4" />
                      </div>
                      <input
                        id="reg-user-id"
                        type="text"
                        value={userId}
                        onChange={(e) => {
                          setUserIdEditedManually(true)
                          setDuplicateIdHit(false)
                          setUserId(e.target.value)
                        }}
                        placeholder={lang === 'bn' ? 'যেমন: rahim_4821 (সম্পাদনাযোগ্য)' : 'e.g. rahim_4821 (editable)'}
                        autoComplete="username"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-hk-text placeholder:text-hk-muted/70 focus:outline-none focus:ring-2 focus:ring-hk-primary font-latin text-sm font-semibold"
                      />
                    </div>

                    <p className="text-[11px] text-hk-muted leading-relaxed">
                      {lang === 'bn'
                        ? 'মালিকের নাম লিখলে একটি সহজ User ID প্রস্তাব করা হবে — আপনি চাইলে এটি পরিবর্তন করতে পারেন। ভবিষ্যতে লগইন করতে এটি সংরক্ষণ করুন; সার্ভার থেকে ইউনিকনেস যাচাই করা হয়।'
                        : 'An editable User ID is auto-suggested from your name. Save it for future logins; uniqueness is verified by the backend server.'}
                    </p>
                  </div>

                  {/* GPS / Interactive Map / Manual Location Experience */}
                  <ShopLocationPicker
                    lang={lang}
                    district={primaryDistrict}
                    zoneId={selectedZoneId}
                    area={primaryArea}
                    streetAddress={streetAddress}
                    coords={locationCoords}
                    onDistrictChange={setPrimaryDistrict}
                    onZoneChange={handleZoneChange}
                    onAreaChange={setPrimaryArea}
                    onStreetAddressChange={setStreetAddress}
                    onCoordsChange={setLocationCoords}
                  />

                  {/* Orthogonal Market Profile & Scale */}
                  <div className="rounded-hk-lg bg-hk-surface2/45 border border-hk-border p-3.5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-hk-muted mb-1 flex items-center gap-1">
                          <Compass className="w-3 h-3 text-hk-primary" />
                          <span>
                            {lang === 'bn'
                              ? 'এলাকার বাজারের ধরন (Area Type)'
                              : 'Market Environment (Area Type)'}
                          </span>
                        </label>
                        <select
                          value={selectedAreaType}
                          onChange={(e) => setSelectedAreaType(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-hk-text text-xs font-medium focus:ring-2 focus:ring-hk-primary focus:outline-none"
                        >
                          {BENCHMARK_AREA_TYPES.map((a) => (
                            <option key={a.value} value={a.value}>
                              {lang === 'bn' ? `${a.labelBn} (${a.labelEn})` : a.labelEn}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-hk-muted mb-1">
                          {lang === 'bn' ? 'দোকানের আকার (Business Size)' : 'Shop Scale (Business Size)'}
                        </label>
                        <select
                          value={selectedBusinessSize}
                          onChange={(e) => setSelectedBusinessSize(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-border bg-hk-surface text-hk-text text-xs font-medium focus:ring-2 focus:ring-hk-primary focus:outline-none"
                        >
                          {BUSINESS_SIZES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {lang === 'bn' ? s.labelBn : s.labelEn}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                      <label className="flex items-center gap-2 min-h-[42px] p-2.5 rounded-hk-sm border border-hk-border bg-hk-surface cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={hasRefrigeration}
                          onChange={(e) => setHasRefrigeration(e.target.checked)}
                          className="w-4 h-4 accent-amber-500 rounded"
                        />
                        <ThermometerSnowflake className="w-4 h-4 text-sky-500 shrink-0" />
                        <span className="font-semibold text-hk-text">
                          {lang === 'bn' ? 'দোকানে ফ্রিজ/কুলার আছে' : 'Refrigeration Available'}
                        </span>
                      </label>

                      {shopkeeperType === 'new' && (
                        <div>
                          <label className="block text-[11px] font-semibold text-hk-success mb-1 flex items-center gap-1">
                            <Wallet className="w-3 h-3" />
                            <span>
                              {lang === 'bn' ? 'প্রাথমিক পুঁজি / বাজেট (৳)' : 'Initial Budget (BDT)'}{' '}
                              <span className="text-hk-danger">*</span>
                            </span>
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="100"
                            required={shopkeeperType === 'new'}
                            value={initialBudgetBdt}
                            onChange={(e) => setInitialBudgetBdt(e.target.value)}
                            placeholder={lang === 'bn' ? 'উদাঃ ৫০,০০০' : 'e.g. 50000'}
                            className="w-full min-h-[42px] px-3 py-2 rounded-hk-sm border border-hk-success bg-hk-surface text-hk-text text-xs font-bold focus:ring-2 focus:ring-hk-success focus:outline-none"
                          />
                        </div>
                      )}
                    </div>

                    {/* Extra Branches */}
                    {extraBranches.map((b, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-hk-sm border border-dashed border-hk-border bg-hk-surface space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-hk-text">
                            {lang === 'bn' ? `শাখা ${idx + 2}` : `Branch ${idx + 2}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExtraBranches(extraBranches.filter((_, i) => i !== idx))}
                            className="text-hk-danger hover:underline text-xs flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'মুছুন' : 'Remove'}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={b.district}
                            onChange={(e) => {
                              const nextDistrict = e.target.value
                              setExtraBranches((prev) =>
                                prev.map((item, i) => {
                                  if (i !== idx) return item
                                  if (nextDistrict !== 'Dhaka') {
                                    return {
                                      ...item,
                                      district: nextDistrict,
                                      area: nextDistrict,
                                      name: `${nextDistrict}, ${nextDistrict}`,
                                    }
                                  }
                                  const z =
                                    DHAKA_PILOT_ZONES.find((zItem) => zItem.zone_id === item.zone_id) ||
                                    DHAKA_PILOT_ZONES[0]
                                  return {
                                    ...item,
                                    district: nextDistrict,
                                    zone_id: z.zone_id,
                                    area: z.included_areas[0],
                                    name: `${z.included_areas[0]}, ${nextDistrict}`,
                                  }
                                })
                              )
                            }}
                            className="w-full px-2.5 py-1.5 rounded-hk-sm border border-hk-border bg-hk-surface2 text-hk-text text-xs"
                          >
                            {BD_DISTRICTS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>

                          {b.district === 'Dhaka' ? (
                            <>
                              <select
                                value={b.zone_id}
                                onChange={(e) => {
                                  const nextZoneId = e.target.value
                                  const nextZone =
                                    DHAKA_PILOT_ZONES.find((z) => z.zone_id === nextZoneId) ||
                                    DHAKA_PILOT_ZONES[0]
                                  setExtraBranches((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            zone_id: nextZoneId,
                                            area: nextZone.included_areas[0],
                                            name: `${nextZone.included_areas[0]}, ${item.district}`,
                                          }
                                        : item
                                    )
                                  )
                                }}
                                className="w-full px-2.5 py-1.5 rounded-hk-sm border border-hk-border bg-hk-surface2 text-hk-text text-xs"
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
                                  const nextArea = e.target.value
                                  setExtraBranches((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            area: nextArea,
                                            name: `${nextArea}, ${item.district}`,
                                          }
                                        : item
                                    )
                                  )
                                }}
                                className="w-full px-2.5 py-1.5 rounded-hk-sm border border-hk-border bg-hk-surface2 text-hk-text text-xs"
                              >
                                {(
                                  DHAKA_PILOT_ZONES.find((z) => z.zone_id === b.zone_id)
                                    ?.included_areas || []
                                ).map((areaName) => (
                                  <option key={areaName} value={areaName}>
                                    {areaName}
                                  </option>
                                ))}
                              </select>
                            </>
                          ) : (
                            <input
                              type="text"
                              value={b.area}
                              onChange={(e) => {
                                const nextArea = e.target.value
                                setExtraBranches((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          area: nextArea,
                                          name: `${nextArea}, ${item.district}`,
                                        }
                                      : item
                                  )
                                )
                              }}
                              placeholder={lang === 'bn' ? 'এলাকা / বাজার' : 'Area / Market'}
                              className="sm:col-span-2 w-full px-2.5 py-1.5 rounded-hk-sm border border-hk-border bg-hk-surface2 text-hk-text text-xs"
                            />
                          )}
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() =>
                        setExtraBranches([
                          ...extraBranches,
                          {
                            name: '',
                            district: primaryDistrict,
                            area:
                              primaryDistrict === 'Dhaka'
                                ? selectedZone.included_areas[0]
                                : primaryDistrict,
                            zone_id: selectedZoneId,
                          },
                        ])
                      }
                      className="w-full min-h-[38px] py-1.5 px-3 rounded-full border border-dashed border-hk-primary/50 text-hk-primary hover:bg-hk-primary-soft/50 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'bn' ? 'অন্য কোনো শাখা থাকলে যোগ করুন' : 'Add Another Branch'}
                      </span>
                    </button>
                  </div>

                  {/* Password Creation Guidance & Strength Validation */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-hk-text mb-1">
                        {lang === 'bn' ? 'ইউজার পাসওয়ার্ড' : 'Create Password'}{' '}
                        <span className="text-hk-danger">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-hk-muted">
                          <Lock className="w-4 h-4" />
                        </div>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            lang === 'bn'
                              ? 'কমপক্ষে ৮ অক্ষর (উদাঃ Haalkhata@26)'
                              : 'Min 8 chars (e.g. Haalkhata@26)'
                          }
                          autoComplete="new-password"
                          required
                          className="w-full min-h-[44px] pl-10 pr-12 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-hk-text placeholder:text-hk-muted/70 focus:outline-none focus:ring-2 focus:ring-hk-primary text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute inset-y-0 right-0 min-w-[44px] px-3 flex items-center justify-center text-hk-muted hover:text-hk-text"
                          tabIndex={-1}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Strength Meter & Live Guidance Checklist */}
                    <div className="rounded-hk-md bg-hk-surface2/55 border border-hk-border p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-hk-muted">
                          {lang === 'bn' ? 'পাসওয়ার্ডের শক্তি' : 'Password strength'}
                        </span>
                        <span
                          className={cn(
                            'font-bold',
                            passwordEvaluation.level === 'strong'
                              ? 'text-hk-success'
                              : passwordEvaluation.level === 'good'
                              ? 'text-hk-primary'
                              : passwordEvaluation.level === 'fair'
                              ? 'text-hk-warning'
                              : 'text-hk-danger'
                          )}
                        >
                          {password ? strengthLabel : lang === 'bn' ? 'অপেক্ষমাণ' : 'Pending'}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[0, 1, 2, 3, 4].map((idx) => (
                          <div
                            key={idx}
                            className={cn(
                              'h-1.5 rounded-full transition-colors duration-200',
                              idx < passwordEvaluation.score ? strengthColorClass : 'bg-hk-border'
                            )}
                          />
                        ))}
                      </div>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        {passwordEvaluation.rules.map((r) => (
                          <li
                            key={r.key}
                            className={cn(
                              'inline-flex items-center gap-1.5 text-[11px]',
                              r.ok ? 'text-hk-success font-semibold' : 'text-hk-muted'
                            )}
                          >
                            {r.ok ? (
                              <Check className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <X className="w-3.5 h-3.5 shrink-0 opacity-60" />
                            )}
                            <span>{ruleLabels[r.key]}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-hk-text mb-1">
                        {t.auth.confirmPassword} <span className="text-hk-danger">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-hk-muted">
                          <Lock className="w-4 h-4" />
                        </div>
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder={t.auth.confirmPasswordPlaceholder}
                          autoComplete="new-password"
                          required
                          className="w-full min-h-[44px] pl-10 pr-12 py-2 rounded-hk-sm border border-hk-border bg-hk-surface2/60 text-hk-text placeholder:text-hk-muted/70 focus:outline-none focus:ring-2 focus:ring-hk-primary text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute inset-y-0 right-0 min-w-[44px] px-3 flex items-center justify-center text-hk-muted hover:text-hk-text"
                          tabIndex={-1}
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {confirmPassword && confirmPassword !== password && (
                        <p className="text-[11px] text-hk-danger font-medium mt-1">
                          {t.auth.passwordMismatch}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Submit Register */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[48px] py-3 px-5 rounded-full font-bold text-sm sm:text-base bg-hk-primary hover:bg-hk-primaryHover text-hk-primaryText shadow-hk-md transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <div className="w-5 h-5 border-2 border-hk-primaryText border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <span>
                          {lang === 'bn' ? 'দোকানের অ্যাকাউন্ট খুলুন' : 'Register Shop Account'}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="text-center pt-2 border-t border-hk-border">
                    <span className="text-xs text-hk-muted">{t.auth.alreadyHaveAccount} </span>
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="text-xs font-bold text-hk-primary hover:underline"
                    >
                      {t.auth.signInNow}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full text-center py-3 px-4 text-xs text-hk-muted">
        <p>
          © {new Date().getFullYear()} হালখাতা (Haalkhata) — {t.auth.systemSubtitle}
        </p>
      </footer>
    </div>
  )
}
