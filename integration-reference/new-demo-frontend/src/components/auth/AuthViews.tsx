import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  LogIn,
  Moon,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '@/store/AppContext';
import { useTranslation } from '@/locales/i18n';
import {
  isValidBDPhone,
  MOTION_EASE,
  normalizeBDPhone,
  type Branch,
  type DhakaPilotZone,
  type JourneyType,
  type MarketEnvironment,
  type ShopSize,
} from '@/lib/core';
import {
  createDefaultBranch,
  generateUniqueUserId,
  loginOwnerAccount,
  registerOwnerAccount,
} from '@/services/mockServices';
import { AmbientBackground, BrandLogo, Button, InputField, Spinner } from '@/components/ui/UI';
import { BranchLocationPicker } from '@/components/location/BranchLocationPicker';

/* ================= LOGIN FORM ================= */
const loginSchema = z.object({
  userId: z.string().trim().min(4, 'User ID কমপক্ষে ৪ অক্ষরের হতে হবে'),
  password: z.string().min(8, 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে'),
});
type LoginValues = z.infer<typeof loginSchema>;

export const LoginForm: React.FC<{ onSwitchToRegister: () => void }> = ({ onSwitchToRegister }) => {
  const { t, language } = useTranslation();
  const { setOwnerSession, pushToast } = useApp();
  const navigate = useNavigate();
  const [authError, setAuthError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), mode: 'onBlur' });

  const onSubmit = async (data: LoginValues) => {
    setAuthError(null);
    try {
      const account = await loginOwnerAccount(data.userId, data.password);
      setOwnerSession(account);
      pushToast({
        tone: 'success',
        title: language === 'bn' ? `স্বাগতম, ${account.ownerName}` : `Welcome, ${account.ownerName}`,
        description: account.shopName,
      });
      navigate(account.onboardingCompleted ? '/dashboard' : '/onboarding', { replace: true });
    } catch {
      setAuthError(
        language === 'bn'
          ? 'User ID অথবা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Invalid User ID or password. Please verify and try again.'
      );
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="mb-7">
        <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">{t.auth.welcomeBack}</h1>
        <p className="text-sm text-hk-muted mt-1.5">{t.auth.loginSubtitle}</p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <InputField
          label={t.auth.userIdLabel}
          placeholder={t.auth.userIdPlaceholder}
          autoComplete="username"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          error={errors.userId?.message}
          {...register('userId')}
        />
        <InputField
          label={t.auth.passwordLabel}
          type="password"
          placeholder="••••••••"
          autoComplete="current-password"
          required
          error={errors.password?.message}
          {...register('password')}
        />
        {authError && (
          <div role="alert" className="p-3 rounded-hk-md bg-hk-danger-soft border border-hk-danger/40 text-xs font-medium text-hk-danger">
            {authError}
          </div>
        )}
        <Button type="submit" variant="primary" size="lg" loading={isSubmitting} icon={<LogIn className="w-4 h-4" />} className="w-full mt-2">
          {t.auth.login}
        </Button>
      </form>
      <div className="mt-6 pt-5 border-t border-hk-border flex items-center justify-between gap-3 text-sm">
        <span className="text-hk-muted">{t.auth.noAccountPrompt}</span>
        <button type="button" onClick={onSwitchToRegister} className="inline-flex items-center gap-1 font-bold text-hk-primary hover:underline">
          <span>{t.auth.createAccount}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

/* ================= REGISTER FORM ================= */
const passwordPolicy = z
  .string()
  .min(8, 'কমপক্ষে ৮ অক্ষর হতে হবে')
  .regex(/[A-Z]/, 'কমপক্ষে একটি বড় হাতের অক্ষর (A–Z) দিন')
  .regex(/[a-z]/, 'কমপক্ষে একটি ছোট হাতের অক্ষর (a–z) দিন')
  .regex(/[0-9]/, 'কমপক্ষে একটি সংখ্যা (0–9) দিন');

const registerSchema = z
  .object({
    ownerName: z.string().trim().min(2, 'মালিকের পূর্ণ নাম লিখুন'),
    shopName: z.string().trim().min(2, 'দোকানের নাম লিখুন'),
    phone: z
      .string()
      .trim()
      .refine((val) => isValidBDPhone(val), {
        message: 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX বা +88017XXXXXXXX)',
      }),
    password: passwordPolicy,
    confirmPassword: z.string(),
    journey: z.enum(['new_owner', 'existing_owner']),
    pilotZone: z.enum(['mirpur', 'dhanmondi', 'uttara', 'mohammadpur', 'badda', 'jatrabari', 'outside_dhaka']).optional(),
    marketEnvironment: z.enum(['neighborhood', 'bazaar', 'apartment_hub', 'highway']).optional(),
    shopSize: z.enum(['small', 'medium', 'large']).optional(),
    hasRefrigeration: z.boolean().optional(),
    startupBudget: z.coerce.number().min(10000).max(5000000).optional(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'পাসওয়ার্ড দুটি মেলেনি',
  });

type RegisterValues = z.infer<typeof registerSchema>;

export const RegisterForm: React.FC<{ onSwitchToLogin: () => void }> = ({ onSwitchToLogin }) => {
  const { t, language } = useTranslation();
  const { setOwnerSession, pushToast } = useApp();
  const navigate = useNavigate();

  const [generatedUserId, setGeneratedUserId] = useState('');
  const [generatingId, setGeneratingId] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [branches, setBranches] = useState<Branch[]>(() => [createDefaultBranch()]);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onBlur',
    defaultValues: {
      journey: 'new_owner',
      pilotZone: 'mirpur',
      marketEnvironment: 'neighborhood',
      shopSize: 'medium',
      hasRefrigeration: true,
      startupBudget: 100000,
    },
  });

  const ownerName = watch('ownerName') ?? '';
  const password = watch('password') ?? '';
  const journey = watch('journey');
  const hasRefrigeration = watch('hasRefrigeration');

  useEffect(() => {
    const trimmed = ownerName.trim();
    if (trimmed.length < 2) {
      setGeneratedUserId('');
      return;
    }
    let cancelled = false;
    setGeneratingId(true);
    const timer = window.setTimeout(async () => {
      const id = await generateUniqueUserId(trimmed);
      if (!cancelled) {
        setGeneratedUserId(id);
        setGeneratingId(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ownerName]);

  const rules = [
    { key: 'upper', ok: /[A-Z]/.test(password), label: t.auth.passwordRules.uppercase },
    { key: 'lower', ok: /[a-z]/.test(password), label: t.auth.passwordRules.lowercase },
    { key: 'digit', ok: /[0-9]/.test(password), label: t.auth.passwordRules.digit },
    { key: 'len', ok: password.length >= 8, label: t.auth.passwordRules.length },
  ];
  const passedCount = rules.filter((r) => r.ok).length;
  const strengthLabel = passedCount <= 1 ? t.auth.strengthWeak : passedCount <= 3 ? t.auth.strengthFair : t.auth.strengthStrong;

  const handleCopyId = async () => {
    if (!generatedUserId) return;
    try {
      await navigator.clipboard.writeText(generatedUserId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
      pushToast({ tone: 'info', title: `${t.common.copied}: ${generatedUserId}` });
    } catch {
      // Ignore
    }
  };

  const onSubmit = async (data: RegisterValues) => {
    let ensuredId = generatedUserId;
    if (!ensuredId) {
      ensuredId = await generateUniqueUserId(data.ownerName);
      setGeneratedUserId(ensuredId);
    }
    const res = await registerOwnerAccount({
      userId: ensuredId,
      ownerName: data.ownerName,
      shopName: data.shopName,
      phone: normalizeBDPhone(data.phone),
      password: data.password,
      journey: data.journey as JourneyType,
      pilotZone: data.pilotZone as DhakaPilotZone,
      marketEnvironment: data.marketEnvironment as MarketEnvironment,
      shopSize: data.shopSize as ShopSize,
      hasRefrigeration: data.hasRefrigeration,
      startupBudget: data.journey === 'new_owner' ? data.startupBudget : undefined,
      branches,
    });
    setOwnerSession(res.account, res.branches);
    pushToast({
      tone: 'success',
      title: language === 'bn' ? `অ্যাকাউন্ট তৈরি হয়েছে (${res.account.userId})` : `Account created (${res.account.userId})`,
      description: res.account.shopName,
    });
    navigate('/onboarding', { replace: true });
  };

  return (
    <div className="w-full max-w-2xl mx-auto pb-8">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-[28px] font-bold text-hk-text">{t.auth.createAccount}</h1>
        <p className="text-sm text-hk-muted mt-1">{t.auth.registerSubtitle}</p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
        <div className="space-y-4">
          <InputField label={t.auth.ownerNameLabel} placeholder={t.auth.ownerNamePlaceholder} autoComplete="name" required error={errors.ownerName?.message} {...register('ownerName')} />

          <div className="rounded-hk-lg border border-hk-primary/45 bg-hk-primary-soft/60 p-4 transition-all">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-hk-muted">{t.auth.generatedIdTitle}</p>
                {generatingId ? (
                  <div className="flex items-center gap-2 mt-1.5 text-sm font-medium text-hk-text">
                    <Spinner size={16} className="text-hk-primary" />
                    <span>{t.auth.generatingId}</span>
                  </div>
                ) : generatedUserId ? (
                  <p className="text-xl font-bold font-latin tracking-tight text-hk-text mt-0.5">{generatedUserId}</p>
                ) : (
                  <p className="text-xs text-hk-muted mt-1">{t.auth.enterNameForId}</p>
                )}
              </div>
              {generatedUserId && !generatingId && (
                <button type="button" onClick={handleCopyId} className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-hk-surface border border-hk-border text-xs font-semibold text-hk-text hover:border-hk-primary inline-flex items-center gap-1.5 shadow-hk-sm shrink-0">
                  {copiedId ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-hk-success" />
                      <span>{t.common.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t.common.copy}</span>
                    </>
                  )}
                </button>
              )}
            </div>
            {generatedUserId && <p className="text-xs text-hk-muted mt-2 leading-relaxed">{t.auth.generatedIdDesc}</p>}
          </div>

          <InputField label={t.auth.shopNameLabel} placeholder={t.auth.shopNamePlaceholder} required error={errors.shopName?.message} {...register('shopName')} />
          <InputField label={t.auth.phoneLabel} type="tel" inputMode="numeric" placeholder={t.auth.phonePlaceholder} autoComplete="tel" required error={errors.phone?.message} {...register('phone')} />
        </div>

        <div className="space-y-3">
          <InputField label={t.auth.passwordLabel} type="password" placeholder="••••••••" autoComplete="new-password" required error={errors.password?.message} {...register('password')} />
          <div className="rounded-hk-md bg-hk-surface2/55 border border-hk-border p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-hk-muted font-medium">{language === 'bn' ? 'পাসওয়ার্ডের শক্তি' : 'Password strength'}</span>
              <span className={`font-bold ${passedCount === 4 ? 'text-hk-success' : passedCount >= 2 ? 'text-hk-warning' : 'text-hk-danger'}`}>{strengthLabel}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`h-1.5 rounded-full transition-colors duration-200 ${i < passedCount ? (passedCount === 4 ? 'bg-hk-success' : passedCount >= 2 ? 'bg-hk-warning' : 'bg-hk-danger') : 'bg-hk-border'}`} />
              ))}
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
              {rules.map((r) => (
                <li key={r.key} className={`inline-flex items-center gap-1.5 text-xs ${r.ok ? 'text-hk-success font-medium' : 'text-hk-muted'}`}>
                  {r.ok ? <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> : <X className="w-3.5 h-3.5 shrink-0 opacity-60" aria-hidden="true" />}
                  <span>{r.label}</span>
                </li>
              ))}
            </ul>
          </div>
          <InputField label={t.auth.confirmPasswordLabel} type="password" placeholder="••••••••" autoComplete="new-password" required error={errors.confirmPassword?.message} {...register('confirmPassword')} />
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-bold text-hk-text mb-1">{t.auth.journeyTitle}</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                { value: 'new_owner', title: t.auth.journeyNew, desc: t.auth.journeyNewDesc, icon: Sparkles },
                { value: 'existing_owner', title: t.auth.journeyExisting, desc: t.auth.journeyExistingDesc, icon: Store },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = journey === opt.value;
              return (
                <label key={opt.value} className={`relative flex flex-col gap-2 p-4 rounded-hk-lg border cursor-pointer transition-all ${selected ? 'border-hk-primary bg-hk-primary-soft shadow-hk-sm' : 'border-hk-border bg-hk-surface hover:border-hk-primary/50'}`}>
                  <input type="radio" value={opt.value} {...register('journey')} className="visually-hidden" />
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-xl bg-hk-surface2 inline-flex items-center justify-center text-hk-text">
                      <Icon className="w-4 h-4 text-hk-primary" />
                    </span>
                    <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selected ? 'border-hk-primary bg-hk-primary' : 'border-hk-border'}`}>
                      {selected && <Check className="w-3 h-3 text-hk-primaryText" />}
                    </span>
                  </div>
                  <p className="font-bold text-sm text-hk-text leading-snug">{opt.title}</p>
                  <p className="text-xs text-hk-muted leading-relaxed">{opt.desc}</p>
                </label>
              );
            })}
          </div>
        </fieldset>

        {journey === 'new_owner' && (
          <div className="rounded-hk-lg border border-hk-border bg-hk-surface2/45 p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-hk-text mb-1">{t.auth.pilotZoneLabel}</label>
                <select {...register('pilotZone')} className="w-full min-h-[46px] px-3 rounded-hk-sm bg-hk-surface border border-hk-border text-sm text-hk-text">
                  <option value="mirpur">Mirpur (মিরপুর)</option>
                  <option value="dhanmondi">Dhanmondi (ধানমন্ডি)</option>
                  <option value="uttara">Uttara (উত্তরা)</option>
                  <option value="mohammadpur">Mohammadpur (মোহাম্মদপুর)</option>
                  <option value="badda">Badda (বাড্ডা)</option>
                  <option value="jatrabari">Jatrabari (যাত্রাবাড়ী)</option>
                  <option value="outside_dhaka">Outside Dhaka (ঢাকার বাইরে)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-hk-text mb-1">{t.auth.marketEnvLabel}</label>
                <select {...register('marketEnvironment')} className="w-full min-h-[46px] px-3 rounded-hk-sm bg-hk-surface border border-hk-border text-sm text-hk-text">
                  <option value="neighborhood">পাড়া/মহল্লা (Neighborhood)</option>
                  <option value="bazaar">কাঁচাবাজার / হাট (Bazaar)</option>
                  <option value="apartment_hub">আবাসিক অ্যাপার্টমেন্ট (Residential Hub)</option>
                  <option value="highway">প্রধান সড়ক সংলগ্ন (Main Road)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-hk-text mb-1">{t.auth.shopSizeLabel}</label>
                <select {...register('shopSize')} className="w-full min-h-[46px] px-3 rounded-hk-sm bg-hk-surface border border-hk-border text-sm text-hk-text">
                  <option value="small">ছোট (৮০–১৫০ বর্গফুট)</option>
                  <option value="medium">মাঝারি (১৫০–৩৫০ বর্গফুট)</option>
                  <option value="large">বড় (৩৫০+ বর্গফুট)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-hk-text mb-1">{t.auth.budgetLabel}</label>
                <input type="number" min={10000} step={5000} {...register('startupBudget')} className="w-full min-h-[46px] px-3.5 rounded-hk-sm bg-hk-surface border border-hk-border text-sm text-hk-text font-latin" />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs font-semibold text-hk-text">{t.auth.fridgeLabel}</span>
              <div className="inline-flex rounded-full p-1 bg-hk-surface border border-hk-border">
                <button type="button" onClick={() => setValue('hasRefrigeration', true)} className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${hasRefrigeration ? 'bg-hk-primary text-hk-primaryText' : 'text-hk-muted'}`}>{t.auth.yes}</button>
                <button type="button" onClick={() => setValue('hasRefrigeration', false)} className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${!hasRefrigeration ? 'bg-hk-primary text-hk-primaryText' : 'text-hk-muted'}`}>{t.auth.no}</button>
              </div>
            </div>
          </div>
        )}

        <BranchLocationPicker branches={branches} onChange={setBranches} />

        <Button type="submit" variant="primary" size="lg" loading={isSubmitting} icon={<UserPlus className="w-4 h-4" />} className="w-full">
          {t.auth.createAccount}
        </Button>
      </form>
      <div className="mt-6 pt-5 border-t border-hk-border flex items-center justify-between gap-3 text-sm">
        <span className="text-hk-muted">{t.auth.haveAccountPrompt}</span>
        <button type="button" onClick={onSwitchToLogin} className="font-bold text-hk-primary hover:underline">{t.auth.login}</button>
      </div>
    </div>
  );
};

/* ================= 80/20 AUTH PORTAL ================= */
type AuthMode = 'home' | 'login' | 'register';

const GroceryShelfIllustration: React.FC = () => (
  <svg viewBox="0 0 420 210" fill="none" className="w-full max-w-md h-auto select-none" aria-hidden="true">
    <rect x="12" y="18" width="396" height="174" rx="24" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
    <rect x="34" y="88" width="352" height="7" rx="3.5" fill="var(--border)" />
    <rect x="34" y="154" width="352" height="7" rx="3.5" fill="var(--border)" />
    <rect x="52" y="42" width="44" height="46" rx="10" fill="var(--primary)" fillOpacity="0.88" />
    <rect x="62" y="54" width="24" height="10" rx="4" fill="var(--surface)" />
    <rect x="108" y="48" width="34" height="40" rx="8" fill="var(--surface-secondary)" stroke="var(--border)" />
    <rect x="150" y="38" width="30" height="50" rx="9" fill="var(--success)" fillOpacity="0.78" />
    <rect x="192" y="52" width="46" height="36" rx="8" fill="var(--warning)" fillOpacity="0.75" />
    <rect x="256" y="34" width="116" height="48" rx="12" fill="var(--surface-secondary)" stroke="var(--border)" />
    <path d="M270 68 L290 56 L308 62 L330 46 L356 50" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="330" cy="46" r="4" fill="var(--success)" />
    <rect x="52" y="110" width="58" height="44" rx="9" fill="var(--surface-secondary)" stroke="var(--border)" />
    <path d="M66 126 H96 M66 136 H88" stroke="var(--text-secondary)" strokeWidth="2.5" strokeLinecap="round" />
    <rect x="122" y="106" width="52" height="48" rx="9" fill="var(--primary)" fillOpacity="0.3" stroke="var(--primary)" />
    <rect x="186" y="116" width="66" height="38" rx="9" fill="var(--surface-secondary)" stroke="var(--border)" />
    <rect x="264" y="108" width="108" height="46" rx="11" fill="var(--primary)" />
    <path d="M282 126 H354 M282 137 H330" stroke="#382719" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

export const AuthPortal: React.FC<{ initialMode?: AuthMode }> = ({ initialMode = 'home' }) => {
  const { t, language, setLanguage } = useTranslation();
  const { owner, resolvedTheme, setTheme } = useApp();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const navigate = useNavigate();
  const location = useLocation();
  const isExpanded = mode !== 'home';

  useEffect(() => {
    document.title = 'হালখাতা (Haalkhata) | প্রবেশ করুন';
    if (owner) navigate(owner.onboardingCompleted ? '/dashboard' : '/onboarding', { replace: true });
  }, [owner, navigate]);

  const goHome = () => {
    setMode('home');
    if (location.pathname !== '/auth') navigate('/auth', { replace: true });
  };

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden flex flex-col md:flex-row">
      <AmbientBackground />

      <div className="hidden md:flex fixed top-4 right-4 z-30 items-center gap-2">
        <button type="button" onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')} aria-label="Toggle language" className="liquid-glass min-h-[40px] px-3 rounded-full text-xs font-semibold text-hk-text inline-flex items-center gap-1.5 hover:border-hk-primary/60 transition-colors">
          <Globe className="w-3.5 h-3.5 text-hk-primary" />
          <span>{language === 'bn' ? 'EN' : 'বাংলা'}</span>
        </button>
        <button type="button" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" className="liquid-glass min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-full text-hk-text hover:border-hk-primary/60 transition-colors">
          {resolvedTheme === 'dark' ? <Sun className="w-4 h-4 text-hk-primary" /> : <Moon className="w-4 h-4 text-hk-text" />}
        </button>
      </div>

      {/* DESKTOP 80/20 SPLIT -> 16/84 EXPANSION */}
      <div className="hidden md:flex w-full min-h-dvh">
        <motion.aside
          animate={{ width: isExpanded ? '16%' : '80%' }}
          transition={MOTION_EASE.authSplitSpring}
          className={`relative flex flex-col justify-between p-5 lg:p-10 border-r border-hk-border overflow-hidden shrink-0 transition-colors duration-300 ${
            isExpanded ? 'min-w-[204px] bg-[#F5EDE3] dark:bg-[#232323]' : 'bg-[#FFFFFF] dark:bg-[#1B1B1B]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <BrandLogo size={isExpanded ? 'md' : 'lg'} compact={isExpanded} showText={!isExpanded} />
          </div>

          <AnimatePresence mode="wait">
            {!isExpanded ? (
              <motion.div key="intro-content" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.25, ease: MOTION_EASE.out }} className="max-w-3xl my-auto py-8 space-y-8">
                <div className="space-y-4">
                  <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-hk-primary-soft border border-hk-primary/30 text-xs font-bold text-hk-text">
                    <ShieldCheck className="w-3.5 h-3.5 text-hk-primary" />
                    <span>{t.brand.tagline}</span>
                  </span>
                  <h1 className="text-4xl lg:text-5xl font-bold text-hk-text leading-[1.15]">{t.brand.heroHeadline}</h1>
                  <p className="text-lg text-hk-muted max-w-2xl leading-relaxed">{t.brand.heroSubtitle}</p>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-7 space-y-3">
                    {t.auth.features.map((feat, idx) => (
                      <div key={idx} className="p-4 rounded-hk-lg bg-hk-surface/85 border border-hk-border shadow-hk-sm flex items-start gap-3">
                        <span className="w-2.5 h-2.5 rounded-full bg-hk-primary mt-2 shrink-0" />
                        <div>
                          <p className="font-bold text-sm text-hk-text">{feat.title}</p>
                          <p className="text-xs text-hk-muted mt-0.5">{feat.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="lg:col-span-5"><GroceryShelfIllustration /></div>
                </div>
              </motion.div>
            ) : (
              <motion.div key="collapsed-sidebar" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ delay: 0.18, duration: 0.2 }} className="my-auto flex flex-col items-center gap-4 text-center px-1">
                <p className="text-sm font-bold text-hk-text">{t.brand.name}</p>
                <button type="button" onClick={goHome} className="min-h-[44px] px-4 py-2 rounded-full bg-[#FFFFFF] dark:bg-hk-surface border border-hk-border shadow-hk-sm text-xs font-semibold text-hk-text inline-flex items-center justify-center gap-2 whitespace-nowrap hover:border-hk-primary transition-colors">
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.common.backToHome}</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="text-xs text-hk-muted">{!isExpanded && <span>© {new Date().getFullYear()} হালখাতা • বাংলাদেশ</span>}</div>
        </motion.aside>

        <motion.main
          animate={{ width: isExpanded ? '84%' : '20%' }}
          transition={MOTION_EASE.authSplitSpring}
          className={`relative flex flex-col justify-center px-6 lg:px-14 py-10 overflow-y-auto transition-colors duration-300 ${
            isExpanded ? 'bg-[#FFFFFF] dark:bg-[#202020]' : 'bg-[#F5EDE3] dark:bg-[#242424]'
          }`}
        >
          <AnimatePresence mode="wait">
            {!isExpanded ? (
              <motion.div key="action-rail" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.22 }} className="w-full max-w-xs mx-auto flex flex-col gap-3.5">
                <div className="mb-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-hk-muted">{t.brand.englishName}</p>
                  <h2 className="text-xl font-bold text-hk-text mt-1">{language === 'bn' ? 'শুরু করুন' : 'Get Started'}</h2>
                </div>
                <Button variant="primary" size="lg" onClick={() => setMode('login')} icon={<LogIn className="w-4 h-4" />} className="w-full">{t.auth.login}</Button>
                <Button variant="secondary" size="lg" onClick={() => setMode('register')} icon={<UserPlus className="w-4 h-4" />} className="w-full">{t.auth.signUp}</Button>
              </motion.div>
            ) : (
              <motion.div key={`form-${mode}`} initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.28, delay: 0.14, ease: MOTION_EASE.out }} className="w-full py-4">
                {mode === 'login' ? <LoginForm onSwitchToRegister={() => setMode('register')} /> : <RegisterForm onSwitchToLogin={() => setMode('login')} />}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.main>
      </div>

      {/* MOBILE STACKED EXPERIENCE */}
      <div className="flex md:hidden flex-col min-h-dvh w-full">
        <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2 z-20">
          <div>
            {isExpanded ? (
              <button type="button" onClick={goHome} className="min-h-[40px] px-3.5 rounded-full bg-hk-surface2 border border-hk-border text-xs font-semibold text-hk-text inline-flex items-center gap-1.5 whitespace-nowrap">
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{t.common.backToHome}</span>
              </button>
            ) : (
              <BrandLogo size="sm" showText={false} />
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')} aria-label="Toggle language" className="liquid-glass min-h-[38px] px-3 rounded-full text-xs font-semibold text-hk-text inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-hk-primary" />
              <span>{language === 'bn' ? 'EN' : 'বাংলা'}</span>
            </button>
            <button type="button" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" className="liquid-glass min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-full text-hk-text">
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4 text-hk-primary" /> : <Moon className="w-4 h-4 text-hk-text" />}
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {!isExpanded ? (
            <motion.div key="mobile-home" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="flex-1 flex flex-col justify-between px-5 pt-2 pb-5 gap-6">
              <div className="space-y-5">
                <BrandLogo size="md" subtitle={t.brand.tagline} />
                <h1 className="text-[28px] font-bold text-hk-text leading-tight">{t.brand.heroHeadline}</h1>
                <p className="text-base text-hk-muted leading-relaxed">{t.brand.heroSubtitle}</p>
                <GroceryShelfIllustration />
                <div className="space-y-2.5">
                  {t.auth.features.map((feat, idx) => (
                    <div key={idx} className="p-3.5 rounded-hk-md bg-hk-surface border border-hk-border text-xs">
                      <p className="font-bold text-hk-text">{feat.title}</p>
                      <p className="text-hk-muted mt-0.5">{feat.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="sticky bottom-0 py-3 bg-hk-bg/90 backdrop-blur-md flex flex-col gap-2.5">
                <Button variant="primary" size="lg" onClick={() => setMode('login')} icon={<LogIn className="w-4 h-4" />} className="w-full">{t.auth.login}</Button>
                <Button variant="secondary" size="lg" onClick={() => setMode('register')} icon={<UserPlus className="w-4 h-4" />} className="w-full">{t.auth.signUp}</Button>
              </div>
            </motion.div>
          ) : (
            <motion.div key={`mobile-${mode}`} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 18 }} transition={{ duration: 0.25, ease: MOTION_EASE.out }} className="flex-1 bg-hk-surface p-5 pt-3 rounded-t-3xl border-t border-hk-border">
              {mode === 'login' ? <LoginForm onSwitchToRegister={() => setMode('register')} /> : <RegisterForm onSwitchToLogin={() => setMode('login')} />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
