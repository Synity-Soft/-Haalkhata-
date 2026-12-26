import React, {
  forwardRef,
  useEffect,
  useCallback,
  useId,
  useRef,
  useState,
  ButtonHTMLAttributes,
} from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Loader2,
  Database,
  Server,
  WifiOff,
  RefreshCw,
  X,
  LucideIcon,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Trash2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePerfTier } from '@/lib/perf'
import { MOTION_EASE, shouldAnimateMotion } from '@/lib/motionPresets'

// ─── 1. Badge ───────────────────────────────────────────────────────────────
export interface BadgeProps {
  children: React.ReactNode
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info' | 'cream'
  className?: string
}

const badgeVariantClasses: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'bg-brand-yellow text-brand-brown',
  success: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
  warning: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
  danger: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  info: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  cream: 'bg-brand-cream text-brand-brown',
}

export function Badge({ children, variant = 'default', className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold leading-none whitespace-nowrap',
        badgeVariantClasses[variant],
        className
      )}
    >
      {children}
    </span>
  )
}

// ─── 2. Button ──────────────────────────────────────────────────────────────
type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'glass'
type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  children: React.ReactNode
}

const buttonVariantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-[#493522] hover:opacity-90 active:scale-[0.98] shadow-sm font-bold',
  secondary: 'bg-brand-orange text-white hover:bg-orange-700 active:scale-[0.98] shadow-sm font-bold',
  outline: 'border border-border text-text bg-background-secondary hover:bg-accent hover:text-[#493522] active:scale-[0.98]',
  ghost: 'bg-transparent text-text hover:bg-background-secondary active:scale-[0.98]',
  danger: 'bg-danger text-white hover:opacity-90 active:scale-[0.98] shadow-sm font-bold',
  glass: 'liquid-glass text-hk-text hover:border-hk-primary/50 active:scale-[0.98] font-medium',
}

const buttonSizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm rounded-lg',
  md: 'h-11 px-5 text-base rounded-xl min-h-[44px]',
  lg: 'h-13 px-7 text-lg rounded-2xl min-h-[52px]',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      children,
      className,
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-semibold',
          'transition-all duration-150 ease-out',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow focus-visible:ring-offset-2',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          'select-none',
          buttonVariantClasses[variant],
          buttonSizeClasses[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
        {children}
      </button>
    )
  }
)
Button.displayName = 'Button'

// ─── 3. Card ────────────────────────────────────────────────────────────────
type CardPadding = 'sm' | 'md' | 'lg'

export interface CardProps {
  children: React.ReactNode
  className?: string
  padding?: CardPadding
  onClick?: () => void
}

const cardPaddingClasses: Record<CardPadding, string> = {
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-6',
}

export function Card({ children, className, padding = 'md', onClick }: CardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'rounded-2xl border',
        'bg-card border-border text-text',
        'shadow-card transition-all duration-150',
        cardPaddingClasses[padding],
        onClick && 'cursor-pointer hover:shadow-card-elevated hover:border-accent/50 active:scale-[0.99]',
        className
      )}
    >
      {children}
    </div>
  )
}

// ─── 4. DemoBadge ───────────────────────────────────────────────────────────
export interface DemoBadgeProps {
  source?: 'backend' | 'local' | 'loading' | 'error'
  outletId?: string | null
  error?: string | null
  className?: string
  onRetry?: () => void
}

export function DemoBadge({
  source = 'local',
  outletId,
  error,
  className,
  onRetry,
}: DemoBadgeProps) {
  if (source === 'backend') {
    return (
      <div className={cn('inline-flex items-center gap-1.5', className)}>
        <Badge variant="success" className="gap-1 py-1 px-2.5 shadow-sm text-[11px]">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <Server className="w-3 h-3 text-emerald-700 dark:text-emerald-300" />
          <span>লাইভ ব্যাকএন্ড ({outletId})</span>
        </Badge>
      </div>
    )
  }

  if (source === 'loading') {
    return (
      <div className={cn('inline-flex items-center gap-1.5', className)}>
        <Badge variant="info" className="gap-1 py-1 px-2.5 shadow-sm text-[11px]">
          <RefreshCw className="w-3 h-3 animate-spin text-blue-600 dark:text-blue-300" />
          <span>ব্যাকএন্ড সংযুক্ত হচ্ছে...</span>
        </Badge>
      </div>
    )
  }

  if (source === 'error') {
    return (
      <div className={cn('inline-flex items-center gap-1.5', className)} title={error || 'অফলাইন মোড'}>
        <Badge variant="warning" className="gap-1 py-1 px-2.5 shadow-sm text-[11px]">
          <WifiOff className="w-3 h-3 text-amber-700 dark:text-amber-300" />
          <span>অফলাইন মোড (Dexie ফলব্যাক)</span>
        </Badge>
        {onRetry && (
          <button
            onClick={onRetry}
            className="text-[11px] text-brand-brown/70 hover:text-brand-brown dark:text-brand-cream/70 dark:hover:text-brand-cream underline ml-1"
          >
            পুনরায় চেষ্টা
          </button>
        )}
      </div>
    )
  }

  return (
    <div className={cn('inline-flex items-center gap-1.5', className)}>
      <Badge variant="cream" className="gap-1 py-1 px-2.5 shadow-sm text-[11px] text-brand-brown/80 border border-brand-brown/15">
        <Database className="w-3 h-3 text-brand-orange" />
        <span>লোকাল ডেমো স্টোর {outletId ? `(${outletId})` : ''}</span>
      </Badge>
    </div>
  )
}

// ─── 5. EmptyState ──────────────────────────────────────────────────────────
export interface EmptyStateAction {
  label: string
  onClick: () => void
}

export interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description?: string
  action?: EmptyStateAction
  className?: string
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center py-16 px-6',
        className
      )}
    >
      <div className="w-20 h-20 rounded-full bg-brand-cream dark:bg-brand-brown/30 flex items-center justify-center mb-5 shadow-inner">
        <Icon className="w-9 h-9 text-brand-orange dark:text-brand-yellow" strokeWidth={1.5} />
      </div>
      <h3 className="text-xl font-bold text-brand-brown dark:text-brand-cream mb-2">
        {title}
      </h3>
      {description && (
        <p className="text-sm text-brand-brown/60 dark:text-brand-cream/60 max-w-xs leading-relaxed mb-6">
          {description}
        </p>
      )}
      {action && (
        <Button variant="primary" size="md" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  )
}

// ─── 6. Modal ───────────────────────────────────────────────────────────────
type ModalSize = 'sm' | 'md' | 'lg'

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title?: string
  children: React.ReactNode
  size?: ModalSize
}

const modalSizeClasses: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-2xl',
}

const modalOverlayVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
}

export function Modal({ isOpen, onClose, title, children, size = 'md' }: ModalProps) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)

  const modalContentVariants = {
    hidden: isAnimated ? { opacity: 0, y: 24, scale: 0.97 } : { opacity: 0 },
    visible: isAnimated ? { opacity: 1, y: 0, scale: 1 } : { opacity: 1 },
    exit: isAnimated ? { opacity: 0, y: 12, scale: 0.98 } : { opacity: 0 },
  }

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    },
    [onClose]
  )

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = ''
    }
  }, [isOpen, handleKeyDown])

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            variants={modalOverlayVariants}
            initial={isAnimated ? 'hidden' : false}
            animate="visible"
            exit={isAnimated ? 'hidden' : undefined}
            transition={isAnimated ? { duration: 0.2 } : { duration: 0 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? 'modal-title' : undefined}
            variants={modalContentVariants}
            initial={isAnimated ? 'hidden' : false}
            animate="visible"
            exit={isAnimated ? 'exit' : undefined}
            transition={isAnimated ? { duration: 0.25, ease: [0.22, 1, 0.36, 1] } : { duration: 0 }}
            className={cn(
              'relative z-10 w-full',
              modalSizeClasses[size],
              'bg-card text-text',
              'rounded-t-2xl sm:rounded-2xl',
              'border border-border',
              'shadow-card-elevated',
              'max-h-[90dvh] flex flex-col'
            )}
          >
            {title && (
              <div className="flex items-center justify-between p-4 border-b border-amber-100 dark:border-slate-700 shrink-0">
                <h2
                  id="modal-title"
                  className="text-lg font-bold text-brand-brown dark:text-brand-cream"
                >
                  {title}
                </h2>
                <button
                  onClick={onClose}
                  aria-label="Close modal"
                  className={cn(
                    'w-9 h-9 flex items-center justify-center rounded-xl',
                    'text-brand-brown/60 dark:text-brand-cream/60',
                    'hover:bg-brand-cream dark:hover:bg-white/10',
                    'transition-colors duration-150'
                  )}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            )}
            <div className="overflow-y-auto flex-1 p-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

// ─── 7. ProductIcon ─────────────────────────────────────────────────────────
export type ProductCategory =
  | 'rice'
  | 'staples'
  | 'dal'
  | 'lentils'
  | 'oil'
  | 'dairy'
  | 'milk'
  | 'egg'
  | 'eggs'
  | 'noodles'
  | 'tea'
  | 'beverage'
  | 'spices'
  | 'bakery'
  | 'bread'
  | 'hygiene'
  | 'soap'
  | 'snacks'
  | 'biscuit'
  | 'sugar'
  | 'salt'
  | 'other'

export interface ProductIconProps {
  category?: string
  name?: string
  size?: number | string
  className?: string
  title?: string
}

function resolveSymbolId(category?: string, name?: string): string {
  const query = `${category || ''} ${name || ''}`.toLowerCase()

  if (query.includes('চাল') || query.includes('rice') || query.includes('staple')) {
    return 'icon-rice-bag'
  }
  if (query.includes('ডাল') || query.includes('dal') || query.includes('lentil')) {
    return 'icon-dal-jar'
  }
  if (query.includes('তেল') || query.includes('oil') || query.includes('soyabean') || query.includes('সয়াবিন') || query.includes('সয়াবিন')) {
    return 'icon-oil-bottle'
  }
  if (query.includes('দুধ') || query.includes('milk') || query.includes('dairy') || query.includes('ডিপ্লোমা')) {
    return 'icon-milk-carton'
  }
  if (query.includes('ডিম') || query.includes('egg')) {
    return 'icon-egg-tray'
  }
  if (query.includes('নুডলস') || query.includes('noodle') || query.includes('ম্যাগি')) {
    return 'icon-noodles-pack'
  }
  if (query.includes('চা') || query.includes('tea') || query.includes('ইস্পাহানি') || query.includes('তাঁজা')) {
    return 'icon-tea-box'
  }
  if (query.includes('মসলা') || query.includes('spice') || query.includes('হলুদ') || query.includes('মরিচ') || query.includes('রাঁধুনী')) {
    return 'icon-spice-jar'
  }
  if (query.includes('রুটি') || query.includes('bread') || query.includes('বন') || query.includes('bakery')) {
    return 'icon-bread'
  }
  if (query.includes('সাবান') || query.includes('soap') || query.includes('লাক্স') || query.includes('লাইফবয়') || query.includes('hygiene') || query.includes('ডিটারজেন্ট')) {
    return 'icon-soap'
  }
  if (query.includes('বিস্কুট') || query.includes('biscuit') || query.includes('কুকিজ') || query.includes('টায়গার') || query.includes('snack')) {
    return 'icon-biscuit'
  }
  if (query.includes('চিনি') || query.includes('লবণ') || query.includes('sugar') || query.includes('salt')) {
    return 'icon-sugar-salt'
  }

  return 'icon-basket'
}

export function ProductIcon({ category, name, size = 32, className = '', title }: ProductIconProps) {
  const symbolId = resolveSymbolId(category, name)

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`inline-block shrink-0 select-none ${className}`}
      aria-label={title || category || name || 'Product'}
      role="img"
    >
      <use href={`/sprites/grocery.svg#${symbolId}`} />
    </svg>
  )
}

// ─── 8. SoftIcon ────────────────────────────────────────────────────────────
export type SoftIconTone = 'yellow' | 'blue' | 'green' | 'red' | 'purple'

export interface SoftIconProps {
  icon: LucideIcon
  tone?: SoftIconTone
  size?: number | 'sm' | 'md' | 'lg'
  delayIndex?: number
  className?: string
  iconSize?: number
  badge?: React.ReactNode
}

const TONE_STYLES: Record<
  SoftIconTone,
  {
    gradient: string
    border: string
    iconColor: string
    highlight: string
    shadow: string
  }
> = {
  yellow: {
    gradient: 'from-[#FCD34D] via-[#F59E0B] to-[#D97706]',
    border: 'border-[#F59E0B]',
    iconColor: 'text-[#4A2E0F]',
    highlight: 'rgba(255, 255, 255, 0.7)',
    shadow: 'rgba(217, 119, 6, 0.35)',
  },
  blue: {
    gradient: 'from-[#93C5FD] via-[#3B82F6] to-[#1D4ED8]',
    border: 'border-[#2563EB]',
    iconColor: 'text-white',
    highlight: 'rgba(255, 255, 255, 0.65)',
    shadow: 'rgba(29, 78, 216, 0.35)',
  },
  green: {
    gradient: 'from-[#86EFAC] via-[#22C55E] to-[#15803D]',
    border: 'border-[#16A34A]',
    iconColor: 'text-white',
    highlight: 'rgba(255, 255, 255, 0.65)',
    shadow: 'rgba(21, 128, 61, 0.35)',
  },
  red: {
    gradient: 'from-[#FCA5A5] via-[#EF4444] to-[#B91C1C]',
    border: 'border-[#DC2626]',
    iconColor: 'text-white',
    highlight: 'rgba(255, 255, 255, 0.65)',
    shadow: 'rgba(185, 28, 28, 0.35)',
  },
  purple: {
    gradient: 'from-[#D8B4FE] via-[#A855F7] to-[#7E22CE]',
    border: 'border-[#9333EA]',
    iconColor: 'text-white',
    highlight: 'rgba(255, 255, 255, 0.65)',
    shadow: 'rgba(126, 34, 206, 0.35)',
  },
}

export function SoftIcon({
  icon: Icon,
  tone = 'yellow',
  size = 66,
  delayIndex = 0,
  className = '',
  iconSize,
  badge,
}: SoftIconProps) {
  const numericSize =
    typeof size === 'number'
      ? size
      : size === 'sm'
      ? 38
      : size === 'md'
      ? 52
      : 66

  const { canAnimate, tier } = usePerfTier()
  const style = TONE_STYLES[tone] || TONE_STYLES.yellow

  const actualIconSize = iconSize || Math.round(numericSize * 0.44)
  const isAnimated = canAnimate && tier !== 'low'
  const delaySec = (delayIndex * 0.35) % 1.5

  return (
    <div
      className={cn('relative inline-flex items-center justify-center select-none', className)}
      style={{ width: numericSize, height: numericSize }}
    >
      <div
        className={cn(
          'w-full h-full rounded-2xl flex items-center justify-center',
          'bg-gradient-to-b',
          style.gradient,
          'border',
          style.border,
          'transition-transform duration-150 active:scale-[0.96] cursor-pointer'
        )}
        style={{
          boxShadow: `
            inset 0 1.5px 1.5px 0 ${style.highlight},
            inset 0 -3px 4px 0 rgba(0, 0, 0, 0.18),
            0 8px 16px -4px ${style.shadow}
          `,
          animation: isAnimated ? `softFloat 3.2s ease-in-out infinite ${delaySec}s` : 'none',
          willChange: isAnimated ? 'transform' : 'auto',
        }}
      >
        <Icon
          size={actualIconSize}
          className={cn(style.iconColor, 'drop-shadow-sm')}
          strokeWidth={2.2}
        />
      </div>

      {badge && (
        <div className="absolute -top-1 -right-1 z-10">
          {badge}
        </div>
      )}

      <style>{`
        @keyframes softFloat {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-5px);
          }
        }
      `}</style>
    </div>
  )
}

// ─── 9. Batch A Loaders, Brand, Ambient Background, Inputs & Dialogs ───────
export function Spinner({ size = 20, className = '' }: { size?: number; className?: string }) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={cn(isAnimated && 'animate-spin', className)}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

export function TypingDots({ label }: { label?: string }) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  return (
    <div className="inline-flex items-center gap-2 text-hk-muted text-sm" role="status">
      <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-hk-surface2 border border-hk-border">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="w-1.5 h-1.5 rounded-full bg-hk-primary"
            animate={isAnimated ? { y: [0, -4, 0], opacity: [0.45, 1, 0.45] } : undefined}
            transition={
              isAnimated
                ? { duration: 0.75, repeat: Infinity, delay: i * 0.14, ease: 'easeInOut' }
                : undefined
            }
          />
        ))}
      </div>
      {label && <span>{label}</span>}
    </div>
  )
}

export function ProgressBar({
  value,
  max = 100,
  label,
}: {
  value: number
  max?: number
  label?: string
}) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  const safeMax = max > 0 ? max : 100
  const pct = Math.min(100, Math.max(0, (value / safeMax) * 100))

  return (
    <div className="w-full">
      {label && (
        <div className="flex justify-between text-xs text-hk-muted mb-1.5">
          <span>{label}</span>
          <span className="font-latin font-semibold">{Math.round(pct)}%</span>
        </div>
      )}
      <div
        className="w-full h-2 rounded-full bg-hk-surface2 overflow-hidden border border-hk-border/60"
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <motion.div
          className="h-full rounded-full bg-hk-primary"
          initial={isAnimated ? { width: 0 } : false}
          animate={{ width: `${pct}%` }}
          transition={isAnimated ? { duration: 0.35, ease: MOTION_EASE.out } : { duration: 0 }}
        />
      </div>
    </div>
  )
}

export function SkeletonBlock({ className = 'h-5 w-full' }: { className?: string }) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl bg-hk-surface2/85',
        isAnimated && 'animate-pulse',
        className
      )}
      aria-hidden="true"
    />
  )
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="p-5 rounded-hk-lg bg-hk-surface border border-hk-border space-y-3">
            <SkeletonBlock className="h-4 w-24" />
            <SkeletonBlock className="h-8 w-36" />
            <SkeletonBlock className="h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 p-6 rounded-hk-lg bg-hk-surface border border-hk-border space-y-4">
          <SkeletonBlock className="h-5 w-48" />
          <SkeletonBlock className="h-56 w-full" />
        </div>
        <div className="p-6 rounded-hk-lg bg-hk-surface border border-hk-border space-y-4">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="h-56 w-full rounded-full" />
        </div>
      </div>
    </div>
  )
}

export function AIShimmerCard({ lines = 3 }: { lines?: number }) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-hk-lg border border-hk-primary/30 bg-hk-surface p-5',
        isAnimated && 'hk-shimmer'
      )}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className={cn('w-2.5 h-2.5 rounded-full bg-hk-primary', isAnimated && 'animate-pulse')} />
        <SkeletonBlock className="h-4 w-44" />
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: lines }).map((_, idx) => (
          <SkeletonBlock key={idx} className={cn('h-3.5', idx === lines - 1 ? 'w-2/3' : 'w-full')} />
        ))}
      </div>
    </div>
  )
}

export function MetricProgressRing({
  value,
  size = 56,
  stroke = 5,
  label,
}: {
  value: number
  size?: number
  stroke?: number
  label?: string
}) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  const clamped = Math.min(100, Math.max(0, value))
  const r = (size - stroke) / 2
  const circumference = 2 * Math.PI * r
  const targetOffset = circumference - (clamped / 100) * circumference

  return (
    <div className="inline-flex items-center gap-2.5">
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--surface-secondary)"
            strokeWidth={stroke}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--primary)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={isAnimated ? { strokeDashoffset: circumference } : false}
            animate={{ strokeDashoffset: targetOffset }}
            transition={isAnimated ? { duration: 0.45, ease: MOTION_EASE.out } : { duration: 0 }}
          />
        </svg>
        <span className="absolute text-xs font-bold font-latin text-hk-text">{Math.round(clamped)}%</span>
      </div>
      {label && <span className="text-sm text-hk-muted">{label}</span>}
    </div>
  )
}

export function PullToRefreshIndicator({
  pullDistance,
  isRefreshing,
  label,
}: {
  pullDistance: number
  isRefreshing: boolean
  label: string
}) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  const clamped = Math.min(72, Math.max(0, pullDistance))
  if (clamped <= 2 && !isRefreshing) return null

  return (
    <motion.div
      initial={isAnimated ? { opacity: 0, scale: 0.9 } : false}
      animate={{
        opacity: 1,
        scale: isRefreshing ? 1 : 0.88 + (clamped / 72) * 0.14,
        y: isRefreshing ? 8 : Math.min(24, clamped * 0.35),
      }}
      exit={isAnimated ? { opacity: 0, scale: 0.85 } : undefined}
      transition={isAnimated ? undefined : { duration: 0 }}
      className="flex items-center justify-center py-2"
    >
      <div className="liquid-glass inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-medium text-hk-text">
        {isRefreshing ? (
          <Spinner size={15} className="text-hk-primary" />
        ) : (
          <span
            className="w-2.5 h-2.5 rounded-full bg-hk-primary transition-transform"
            style={{ transform: `scaleY(${1 + clamped / 110})` }}
          />
        )}
        <span>{label}</span>
      </div>
    </motion.div>
  )
}

export function MorphingLoader({ label }: { label?: string }) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-10" role="status">
      <motion.div
        className="w-14 h-14 rounded-2xl bg-hk-primary/90 shadow-hk-md flex items-center justify-center"
        animate={
          isAnimated
            ? { borderRadius: ['28%', '50%', '34%', '28%'], rotate: [0, 90, 180, 360], scale: [1, 1.08, 0.96, 1] }
            : undefined
        }
        transition={isAnimated ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' } : undefined}
      >
        <div className="w-6 h-6 rounded-lg bg-[#382719]" />
      </motion.div>
      {label && <p className="text-sm font-medium text-hk-muted">{label}</p>}
    </div>
  )
}

const BRAND_LOGO_SIZES = { sm: 36, md: 44, lg: 54 } as const

export function BrandLogo({
  size = 'md',
  showText = true,
  subtitle,
  compact = false,
}: {
  size?: 'sm' | 'md' | 'lg'
  showText?: boolean
  subtitle?: string
  compact?: boolean
}) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  const px = BRAND_LOGO_SIZES[size]

  return (
    <motion.div
      initial={isAnimated ? { opacity: 0, scale: 0.92 } : false}
      animate={{ opacity: 1, scale: 1 }}
      transition={isAnimated ? MOTION_EASE.springGentle : { duration: 0 }}
      className="inline-flex items-center gap-3 select-none"
    >
      <div
        className="relative flex items-center justify-center rounded-2xl shadow-hk-sm shrink-0 overflow-hidden"
        style={{ width: px, height: px }}
      >
        <svg width={px} height={px} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <rect width="64" height="64" rx="18" fill="var(--primary)" />
          <path
            d="M19 16.5C19 14.567 20.567 13 22.5 13H43.5C45.433 13 47 14.567 47 16.5V47.5C47 49.433 45.433 51 43.5 51H22.5C20.567 51 19 49.433 19 47.5V16.5Z"
            fill="#382719"
          />
          <path d="M16 21H22M16 32H22M16 43H22" stroke="#FAF7EF" strokeWidth="3" strokeLinecap="round" />
          <path d="M27.5 23.5H40.5M27.5 31.5H38M27.5 39.5H34.5" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="42" cy="41.5" r="4.5" fill="#FAF7EF" />
        </svg>
      </div>
      {showText && !compact && (
        <div className="flex flex-col">
          <div className="flex items-baseline gap-2">
            <span className="font-bold tracking-tight text-hk-text text-xl leading-none">হালখাতা</span>
            <span className="font-latin text-xs font-semibold uppercase tracking-wider text-hk-muted">
              Haalkhata
            </span>
          </div>
          {subtitle && <span className="text-xs text-hk-muted mt-0.5 leading-tight">{subtitle}</span>}
        </div>
      )}
    </motion.div>
  )
}

const AMBIENT_ORBS = [
  {
    id: 'orb-1',
    size: 168,
    posClass: 'top-[8%] left-[6%]',
    lightBg:
      'radial-gradient(circle at 32% 30%, rgba(255, 249, 232, 0.9), rgba(217, 173, 53, 0.24) 68%, rgba(201, 155, 37, 0.12))',
    shadow: '0 24px 48px rgba(56, 39, 25, 0.10)',
    animate: { x: [0, 26, -12, 0], y: [0, -20, 14, 0], scale: [1, 1.05, 0.97, 1] },
    duration: 18,
  },
  {
    id: 'orb-2',
    size: 118,
    posClass: 'top-[22%] right-[10%]',
    lightBg:
      'radial-gradient(circle at 30% 28%, rgba(242, 248, 244, 0.85), rgba(57, 134, 90, 0.18) 70%, rgba(57, 134, 90, 0.06))',
    shadow: '0 20px 40px rgba(56, 39, 25, 0.09)',
    animate: { x: [0, -24, 14, 0], y: [0, 22, -14, 0], scale: [1, 0.95, 1.04, 1] },
    duration: 22,
  },
  {
    id: 'orb-3',
    size: 210,
    posClass: 'bottom-[10%] left-[18%]',
    lightBg:
      'radial-gradient(circle at 35% 32%, rgba(255, 245, 228, 0.82), rgba(197, 138, 40, 0.18) 68%, rgba(197, 138, 40, 0.05))',
    shadow: '0 28px 54px rgba(56, 39, 25, 0.11)',
    animate: { x: [0, 22, -18, 0], y: [0, -16, 18, 0], scale: [1, 1.04, 0.98, 1] },
    duration: 26,
  },
  {
    id: 'orb-4',
    size: 92,
    posClass: 'bottom-[24%] right-[18%]',
    lightBg:
      'radial-gradient(circle at 30% 30%, rgba(255, 250, 242, 0.88), rgba(185, 74, 66, 0.16) 72%, rgba(185, 74, 66, 0.04))',
    shadow: '0 16px 34px rgba(56, 39, 25, 0.09)',
    animate: { x: [0, -18, 16, 0], y: [0, -22, 10, 0], scale: [1, 1.06, 0.96, 1] },
    duration: 20,
  },
]

export function AmbientBackground() {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  const visibleOrbs = tier === 'low' ? AMBIENT_ORBS.slice(0, 2) : AMBIENT_ORBS

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden perf-contain">
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background:
            'radial-gradient(1200px 700px at 12% 8%, var(--ambient-1), transparent 65%), radial-gradient(900px 600px at 88% 85%, var(--ambient-2), transparent 65%)',
        }}
      />
      {visibleOrbs.map((orb) => (
        <motion.div
          key={orb.id}
          animate={isAnimated ? orb.animate : undefined}
          transition={isAnimated ? { duration: orb.duration, repeat: Infinity, ease: 'easeInOut' } : undefined}
          style={{
            width: orb.size,
            height: orb.size,
            background: orb.lightBg,
            boxShadow: orb.shadow,
            willChange: isAnimated ? 'transform' : 'auto',
          }}
          className={cn(
            'absolute rounded-full border border-hk-border/35 dark:border-white/[0.08] opacity-75 dark:opacity-25',
            orb.posClass
          )}
        />
      ))}
      <svg
        className={cn(
          'absolute -bottom-28 -right-24 w-[440px] h-[440px] opacity-30',
          isAnimated && 'hk-ambient-b'
        )}
        viewBox="0 0 400 400"
        fill="none"
      >
        <circle cx="220" cy="220" r="130" stroke="var(--border)" strokeWidth="1.5" strokeDasharray="6 8" />
        <circle cx="220" cy="220" r="82" fill="var(--primary)" fillOpacity="0.035" />
      </svg>
    </div>
  )
}

export interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  hint?: string
  rightSlot?: React.ReactNode
}

export const InputField = forwardRef<HTMLInputElement, InputFieldProps>(
  ({ label, error, hint, rightSlot, type = 'text', className = '', id, required, ...rest }, ref) => {
    const autoId = useId()
    const inputId = id ?? autoId
    const errorId = `${inputId}-err`
    const hintId = `${inputId}-hint`
    const [showPassword, setShowPassword] = useState(false)
    const isPassword = type === 'password'
    const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined

    return (
      <div className="flex flex-col gap-1.5 w-full">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={inputId} className="text-sm font-semibold text-hk-text leading-snug">
            {label}
            {required && (
              <span aria-hidden="true" className="text-hk-danger ml-1">
                *
              </span>
            )}
          </label>
          {rightSlot}
        </div>
        <div className="relative flex items-center">
          <input
            ref={ref}
            id={inputId}
            type={isPassword ? (showPassword ? 'text' : 'password') : type}
            required={required}
            aria-invalid={error ? 'true' : 'false'}
            aria-describedby={describedBy}
            className={cn(
              'hk-input w-full min-h-[48px] px-4 py-2.5 rounded-hk-md bg-hk-surface2/60 border text-hk-text placeholder:text-hk-muted/65 focus:placeholder:opacity-0 transition-all duration-150',
              error ? 'border-hk-danger' : 'border-hk-border hover:border-hk-primary/60',
              isPassword && 'pr-14',
              className
            )}
            {...rest}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-0.5 min-w-[48px] min-h-[48px] inline-flex items-center justify-center rounded-full text-hk-muted hover:text-hk-text hover:bg-hk-surface2 transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          )}
        </div>
        {hint && !error && (
          <p id={hintId} className="text-xs text-hk-muted leading-snug">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className="inline-flex items-center gap-1.5 text-xs font-medium text-hk-danger leading-snug">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
      </div>
    )
  }
)
InputField.displayName = 'InputField'

export function ModalDialog({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'w-[92vw] max-w-xl',
}: {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  maxWidthClass?: string
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal?.()
    else if (!open && dialog.open) dialog.close?.()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose()
      }}
      className="m-auto rounded-hk-xl overflow-visible"
    >
      <div
        className={cn(
          maxWidthClass,
          'rounded-hk-xl bg-hk-surface border border-hk-border shadow-hk-lg p-5 sm:p-6 text-hk-text max-h-[88dvh] overflow-y-auto'
        )}
      >
        <div className="flex items-center justify-between gap-4 mb-4 pb-3 border-b border-hk-border/70">
          <h2 id={titleId} className="text-lg sm:text-xl font-bold text-hk-text">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[48px] min-h-[48px] inline-flex items-center justify-center rounded-full bg-hk-surface2 text-hk-text hover:bg-hk-border/50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function SwipeableRow({
  children,
  onDelete,
  deleteLabel = 'Delete',
}: {
  children: React.ReactNode
  onDelete: () => void
  deleteLabel?: string
}) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)
  const [revealed, setRevealed] = useState(false)

  if (!isAnimated) {
    return (
      <div className="relative rounded-hk-md bg-hk-surface flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        <button
          type="button"
          onClick={onDelete}
          aria-label={deleteLabel}
          className="min-h-[44px] px-3 mr-2 rounded-full bg-hk-danger text-[#FFFDF8] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{deleteLabel}</span>
        </button>
      </div>
    )
  }

  return (
    <div className="relative overflow-hidden rounded-hk-md">
      <div className="absolute inset-y-0 right-0 flex items-center pr-3 bg-hk-danger/15">
        <button
          type="button"
          onClick={() => {
            setRevealed(false)
            onDelete()
          }}
          aria-label={deleteLabel}
          className="min-h-[44px] px-3 rounded-full bg-hk-danger text-[#FFFDF8] text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{deleteLabel}</span>
        </button>
      </div>
      <motion.div
        drag="x"
        dragConstraints={{ left: -110, right: 0 }}
        dragElastic={0.12}
        onDragEnd={(_, info) => setRevealed(info.offset.x < -52)}
        animate={{ x: revealed ? -104 : 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        style={{ touchAction: 'pan-y' }}
        className="relative bg-hk-surface"
      >
        {children}
      </motion.div>
    </div>
  )
}

export type ToastTone = 'success' | 'error' | 'warning' | 'info' | 'loading'

export interface ToastNoticeItem {
  id: string
  tone: ToastTone
  title: string
  description?: string
  undoLabel?: string
  onUndo?: () => void
}

const TOAST_TONE_ICON: Record<ToastTone, React.ReactNode> = {
  success: <CheckCircle2 className="w-4 h-4 text-hk-success shrink-0" />,
  error: <AlertCircle className="w-4 h-4 text-hk-danger shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 text-hk-warning shrink-0" />,
  info: <Info className="w-4 h-4 text-hk-primary shrink-0" />,
  loading: <Spinner size={16} className="text-hk-primary shrink-0" />,
}

export function ToastNoticeContainer({
  toasts,
  dismissToast,
}: {
  toasts: ToastNoticeItem[]
  dismissToast: (id: string) => void
}) {
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 left-4 sm:left-auto z-50 flex flex-col items-end gap-2 pointer-events-none"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout={isAnimated}
            initial={isAnimated ? { opacity: 0, y: -12, scale: 0.94, filter: 'blur(4px)' } : false}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={isAnimated ? { opacity: 0, y: -8, scale: 0.95 } : undefined}
            transition={isAnimated ? MOTION_EASE.springGentle : { duration: 0 }}
            className="pointer-events-auto liquid-glass-strong flex items-center gap-3 px-4 py-2.5 rounded-full max-w-md w-full sm:w-auto"
            role="status"
          >
            {TOAST_TONE_ICON[toast.tone]}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-hk-text truncate">{toast.title}</p>
              {toast.description && <p className="text-xs text-hk-muted truncate">{toast.description}</p>}
            </div>
            {toast.undoLabel && toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  toast.onUndo?.()
                  dismissToast(toast.id)
                }}
                className="text-xs font-bold text-hk-primary hover:underline px-2 py-1 rounded-full shrink-0"
              >
                {toast.undoLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="min-w-[48px] min-h-[48px] -my-2 -mr-2 inline-flex items-center justify-center rounded-full text-hk-muted hover:text-hk-text hover:bg-hk-surface2 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
