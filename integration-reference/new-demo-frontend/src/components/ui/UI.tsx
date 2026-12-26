import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Mic,
  MicOff,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { useTranslation } from '@/locales/i18n';
import { MOTION_EASE, type ToastTone } from '@/lib/core';
import { generateCopilotReply } from '@/services/mockServices';

/* ================= LOADERS (8 PATTERNS) ================= */
export const Spinner: React.FC<{ size?: number; className?: string }> = ({ size = 20, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`animate-spin ${className}`} aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.5" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

export const TypingDots: React.FC<{ label?: string }> = ({ label }) => (
  <div className="inline-flex items-center gap-2 text-hk-muted text-sm" role="status">
    <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-hk-surface2 border border-hk-border">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-1.5 h-1.5 rounded-full bg-hk-primary"
          animate={{ y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
          transition={{ duration: 0.75, repeat: Infinity, delay: i * 0.14, ease: 'easeInOut' }}
        />
      ))}
    </div>
    {label && <span>{label}</span>}
  </div>
);

export const ProgressBar: React.FC<{ value: number; max?: number; label?: string }> = ({ value, max = 100, label }) => {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className="w-full">
      {label && (
        <div className="flex justify-between text-xs text-hk-muted mb-1.5">
          <span>{label}</span>
          <span className="font-latin font-semibold">{Math.round(pct)}%</span>
        </div>
      )}
      <div className="w-full h-2 rounded-full bg-hk-surface2 overflow-hidden border border-hk-border/60" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <motion.div className="h-full rounded-full bg-hk-primary" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} />
      </div>
    </div>
  );
};

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-5 w-full' }) => (
  <div className={`relative overflow-hidden rounded-xl bg-hk-surface2/85 animate-pulse ${className}`} aria-hidden="true" />
);

export const DashboardSkeleton: React.FC = () => (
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
);

export const AIShimmerCard: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div className="relative overflow-hidden rounded-hk-lg border border-hk-primary/30 bg-hk-surface p-5 hk-shimmer">
    <div className="flex items-center gap-2 mb-3">
      <span className="w-2.5 h-2.5 rounded-full bg-hk-primary animate-pulse" />
      <SkeletonBlock className="h-4 w-44" />
    </div>
    <div className="space-y-2.5">
      {Array.from({ length: lines }).map((_, idx) => (
        <SkeletonBlock key={idx} className={`h-3.5 ${idx === lines - 1 ? 'w-2/3' : 'w-full'}`} />
      ))}
    </div>
  </div>
);

export const ProgressRing: React.FC<{ value: number; size?: number; stroke?: number; label?: string }> = ({ value, size = 56, stroke = 5, label }) => {
  const clamped = Math.min(100, Math.max(0, value));
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  return (
    <div className="inline-flex items-center gap-2.5">
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-secondary)" strokeWidth={stroke} />
          <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--primary)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} initial={{ strokeDashoffset: circumference }} animate={{ strokeDashoffset: circumference - (clamped / 100) * circumference }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} />
        </svg>
        <span className="absolute text-xs font-bold font-latin text-hk-text">{Math.round(clamped)}%</span>
      </div>
      {label && <span className="text-sm text-hk-muted">{label}</span>}
    </div>
  );
};

export const PullToRefreshIndicator: React.FC<{ pullDistance: number; isRefreshing: boolean; label: string }> = ({ pullDistance, isRefreshing, label }) => {
  const clamped = Math.min(72, Math.max(0, pullDistance));
  if (clamped <= 2 && !isRefreshing) return null;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: isRefreshing ? 1 : 0.88 + (clamped / 72) * 0.14, y: isRefreshing ? 8 : Math.min(24, clamped * 0.35) }}
      exit={{ opacity: 0, scale: 0.85 }}
      className="flex items-center justify-center py-2"
    >
      <div className="liquid-glass inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-medium text-hk-text">
        {isRefreshing ? <Spinner size={15} className="text-hk-primary" /> : <span className="w-2.5 h-2.5 rounded-full bg-hk-primary transition-transform" style={{ transform: `scaleY(${1 + clamped / 110})` }} />}
        <span>{label}</span>
      </div>
    </motion.div>
  );
};

export const MorphingLoader: React.FC<{ label?: string }> = ({ label }) => (
  <div className="flex flex-col items-center justify-center gap-4 py-10" role="status">
    <motion.div
      className="w-14 h-14 bg-hk-primary/90 shadow-hk-md flex items-center justify-center"
      animate={{ borderRadius: ['28%', '50%', '34%', '28%'], rotate: [0, 90, 180, 360], scale: [1, 1.08, 0.96, 1] }}
      transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
    >
      <div className="w-6 h-6 rounded-lg bg-[#382719]" />
    </motion.div>
    {label && <p className="text-sm font-medium text-hk-muted">{label}</p>}
  </div>
);

/* ================= BRAND LOGO & AMBIENT BACKGROUND ================= */
const LOGO_SIZES = { sm: 36, md: 44, lg: 54 };

export const BrandLogo: React.FC<{ size?: 'sm' | 'md' | 'lg'; showText?: boolean; subtitle?: string; compact?: boolean }> = ({
  size = 'md',
  showText = true,
  subtitle,
  compact = false,
}) => {
  const px = LOGO_SIZES[size];
  return (
    <motion.div initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={MOTION_EASE.springGentle} className="inline-flex items-center gap-3 select-none">
      <div className="relative flex items-center justify-center rounded-2xl shadow-hk-sm shrink-0 overflow-hidden" style={{ width: px, height: px }}>
        <svg width={px} height={px} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <rect width="64" height="64" rx="18" fill="var(--primary)" />
          <path d="M19 16.5C19 14.567 20.567 13 22.5 13H43.5C45.433 13 47 14.567 47 16.5V47.5C47 49.433 45.433 51 43.5 51H22.5C20.567 51 19 49.433 19 47.5V16.5Z" fill="#382719" />
          <path d="M16 21H22M16 32H22M16 43H22" stroke="#FAF7EF" strokeWidth="3" strokeLinecap="round" />
          <path d="M27.5 23.5H40.5M27.5 31.5H38M27.5 39.5H34.5" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="42" cy="41.5" r="4.5" fill="#FAF7EF" />
        </svg>
      </div>
      {showText && !compact && (
        <div className="flex flex-col">
          <div className="flex items-baseline gap-2">
            <span className="font-bold tracking-tight text-hk-text text-xl leading-none">হালখাতা</span>
            <span className="font-latin text-xs font-semibold uppercase tracking-wider text-hk-muted">Haalkhata</span>
          </div>
          {subtitle && <span className="text-xs text-hk-muted mt-0.5 leading-tight">{subtitle}</span>}
        </div>
      )}
    </motion.div>
  );
};

const FLOATING_BALLS = [
  { id: 'ball-1', size: 168, posClass: 'top-[8%] left-[6%]', lightBg: 'radial-gradient(circle at 32% 30%, rgba(255, 249, 232, 0.9), rgba(217, 173, 53, 0.24) 68%, rgba(201, 155, 37, 0.12))', shadow: '0 24px 48px rgba(56, 39, 25, 0.10)', animate: { x: [0, 26, -12, 0], y: [0, -20, 14, 0], scale: [1, 1.05, 0.97, 1] }, duration: 18 },
  { id: 'ball-2', size: 118, posClass: 'top-[22%] right-[10%]', lightBg: 'radial-gradient(circle at 30% 28%, rgba(242, 248, 244, 0.85), rgba(57, 134, 90, 0.18) 70%, rgba(57, 134, 90, 0.06))', shadow: '0 20px 40px rgba(56, 39, 25, 0.09)', animate: { x: [0, -24, 14, 0], y: [0, 22, -14, 0], scale: [1, 0.95, 1.04, 1] }, duration: 22 },
  { id: 'ball-3', size: 210, posClass: 'bottom-[10%] left-[18%]', lightBg: 'radial-gradient(circle at 35% 32%, rgba(255, 245, 228, 0.82), rgba(197, 138, 40, 0.18) 68%, rgba(197, 138, 40, 0.05))', shadow: '0 28px 54px rgba(56, 39, 25, 0.11)', animate: { x: [0, 22, -18, 0], y: [0, -16, 18, 0], scale: [1, 1.04, 0.98, 1] }, duration: 26 },
  { id: 'ball-4', size: 92, posClass: 'bottom-[24%] right-[18%]', lightBg: 'radial-gradient(circle at 30% 30%, rgba(255, 250, 242, 0.88), rgba(185, 74, 66, 0.16) 72%, rgba(185, 74, 66, 0.04))', shadow: '0 16px 34px rgba(56, 39, 25, 0.09)', animate: { x: [0, -18, 16, 0], y: [0, -22, 10, 0], scale: [1, 1.06, 0.96, 1] }, duration: 20 },
];

export const AmbientBackground: React.FC = () => {
  const reducedMotion = useReducedMotion();
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 transition-opacity duration-300" style={{ background: 'radial-gradient(1200px 700px at 12% 8%, var(--ambient-1), transparent 65%), radial-gradient(900px 600px at 88% 85%, var(--ambient-2), transparent 65%)' }} />
      {FLOATING_BALLS.map((ball) => (
        <motion.div
          key={ball.id}
          animate={reducedMotion ? undefined : ball.animate}
          transition={reducedMotion ? undefined : { duration: ball.duration, repeat: Infinity, ease: 'easeInOut' }}
          style={{ width: ball.size, height: ball.size, background: ball.lightBg, boxShadow: ball.shadow, willChange: 'transform' }}
          className={`absolute rounded-full border border-hk-border/35 dark:border-white/[0.08] opacity-75 dark:opacity-25 ${ball.posClass}`}
        />
      ))}
      <svg className="hk-ambient-b absolute -bottom-28 -right-24 w-[440px] h-[440px] opacity-30" viewBox="0 0 400 400" fill="none">
        <circle cx="220" cy="220" r="130" stroke="var(--border)" strokeWidth="1.5" strokeDasharray="6 8" />
        <circle cx="220" cy="220" r="82" fill="var(--primary)" fillOpacity="0.035" />
      </svg>
    </div>
  );
};

/* ================= BUTTON & INPUT ================= */
export type ButtonVariant = 'primary' | 'secondary' | 'glass' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-hk-primary text-hk-primaryText hover:bg-hk-primaryHover shadow-hk-sm border border-transparent font-semibold',
  secondary: 'bg-hk-surface2 text-hk-text hover:bg-hk-surface border border-hk-border font-medium',
  glass: 'liquid-glass text-hk-text hover:border-hk-primary/50 font-medium',
  ghost: 'bg-transparent text-hk-text hover:bg-hk-surface2/70 border border-transparent font-medium',
  danger: 'bg-hk-danger text-[#FFFDF8] hover:opacity-90 border border-transparent font-semibold',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] px-3.5 py-2 text-sm rounded-full',
  md: 'min-h-[48px] px-5 py-2.5 text-[15px] rounded-full',
  lg: 'min-h-[52px] px-6 py-3 text-base rounded-full',
};

export const Button: React.FC<Omit<HTMLMotionProps<'button'>, 'children'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}> = ({ variant = 'primary', size = 'md', loading = false, icon, children, className = '', disabled, type = 'button', ...rest }) => {
  const isDisabled = disabled || loading;
  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      whileHover={isDisabled ? undefined : { y: -1 }}
      whileTap={isDisabled ? undefined : { scale: 0.96 }}
      transition={MOTION_EASE.springSnappy}
      className={`inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed select-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? <Spinner size={18} /> : icon}
      <span>{children}</span>
    </motion.button>
  );
};

interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  rightSlot?: React.ReactNode;
}

export const InputField = React.forwardRef<HTMLInputElement, InputFieldProps>(
  ({ label, error, hint, rightSlot, type = 'text', className = '', id, required, ...rest }, ref) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const errorId = `${inputId}-err`;
    const hintId = `${inputId}-hint`;
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === 'password';
    const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;

    return (
      <div className="flex flex-col gap-1.5 w-full">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={inputId} className="text-sm font-semibold text-hk-text leading-snug">
            {label}{required && <span aria-hidden="true" className="text-hk-danger ml-1">*</span>}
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
            className={`hk-input w-full min-h-[48px] px-4 py-2.5 rounded-hk-md bg-hk-surface2/60 border text-hk-text placeholder:text-hk-muted/65 focus:placeholder:opacity-0 transition-all duration-150 ${
              error ? 'border-hk-danger' : 'border-hk-border hover:border-hk-primary/60'
            } ${isPassword ? 'pr-12' : ''} ${className}`}
            {...rest}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2 min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-full text-hk-muted hover:text-hk-text hover:bg-hk-surface2 transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          )}
        </div>
        {hint && !error && <p id={hintId} className="text-xs text-hk-muted leading-snug">{hint}</p>}
        {error && (
          <p id={errorId} className="inline-flex items-center gap-1.5 text-xs font-medium text-hk-danger leading-snug">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
      </div>
    );
  }
);
InputField.displayName = 'InputField';

/* ================= COUNT UP, WORD STREAM, MODAL, SWIPE & TOAST ================= */
export const CountUp: React.FC<{ value: number; formatter: (val: number) => string; durationMs?: number }> = ({
  value,
  formatter,
  durationMs = 520,
}) => {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }
    const startVal = prevRef.current;
    const diff = value - startVal;
    if (Math.abs(diff) < 0.01) {
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      setDisplay(startVal + diff * (1 - Math.pow(1 - t, 3)));
      if (t < 1) rafId = requestAnimationFrame(tick);
      else prevRef.current = value;
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return <span>{formatter(display)}</span>;
};

export const WordStreamText: React.FC<{ text: string; speedMs?: number; skipLabel?: string; className?: string }> = ({
  text,
  speedMs = 28,
  skipLabel,
  className = '',
}) => {
  const words = text.split(/(\s+)/);
  const [visibleCount, setVisibleCount] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisibleCount(words.length);
      return;
    }
    setVisibleCount(1);
    const timer = window.setInterval(() => {
      setVisibleCount((prev) => {
        if (prev >= words.length) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + 1;
      });
    }, speedMs);
    return () => window.clearInterval(timer);
  }, [text, speedMs, words.length]);

  const isStreaming = visibleCount < words.length;
  return (
    <div className={className}>
      <p className="whitespace-pre-line leading-relaxed">
        {words.slice(0, visibleCount).join('')}
        {isStreaming && <span aria-hidden="true" className="inline-block w-1.5 h-4 ml-1 align-middle bg-hk-primary animate-pulse rounded-sm" />}
      </p>
      {isStreaming && skipLabel && (
        <button type="button" onClick={() => setVisibleCount(words.length)} className="mt-1.5 text-xs font-medium text-hk-primary hover:underline">
          {skipLabel}
        </button>
      )}
    </div>
  );
};

export const ModalDialog: React.FC<{ open: boolean; onClose: () => void; title: string; children: React.ReactNode; maxWidthClass?: string }> = ({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'w-[92vw] max-w-xl',
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} onClose={onClose} onClick={(e) => { if (e.target === dialogRef.current) onClose(); }} className="m-auto rounded-hk-xl overflow-visible">
      <div className={`${maxWidthClass} rounded-hk-xl bg-hk-surface border border-hk-border shadow-hk-lg p-5 sm:p-6 text-hk-text max-h-[88dvh] overflow-y-auto`}>
        <div className="flex items-center justify-between gap-4 mb-4 pb-3 border-b border-hk-border/70">
          <h1 id={titleId} className="text-lg sm:text-xl font-bold text-hk-text">{title}</h1>
          <button type="button" onClick={onClose} aria-label="Close" className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-full bg-hk-surface2 text-hk-text hover:bg-hk-border/50 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};

export const SwipeableRow: React.FC<{ children: React.ReactNode; onDelete: () => void; deleteLabel?: string }> = ({
  children,
  onDelete,
  deleteLabel = 'Delete',
}) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="relative overflow-hidden rounded-hk-md">
      <div className="absolute inset-y-0 right-0 flex items-center pr-3 bg-hk-danger/15">
        <button type="button" onClick={() => { setRevealed(false); onDelete(); }} aria-label={deleteLabel} className="min-h-[44px] px-3 rounded-full bg-hk-danger text-[#FFFDF8] text-xs font-semibold inline-flex items-center gap-1.5">
          <Trash2 className="w-3.5 h-3.5" />
          <span>{deleteLabel}</span>
        </button>
      </div>
      <motion.div drag="x" dragConstraints={{ left: -110, right: 0 }} dragElastic={0.12} onDragEnd={(_, info) => setRevealed(info.offset.x < -52)} animate={{ x: revealed ? -104 : 0 }} transition={{ type: 'spring', stiffness: 360, damping: 32 }} style={{ touchAction: 'pan-y' }} className="relative bg-hk-surface">
        {children}
      </motion.div>
    </div>
  );
};

const TONE_ICON: Record<ToastTone, React.ReactNode> = {
  success: <CheckCircle2 className="w-4 h-4 text-hk-success shrink-0" />,
  error: <AlertCircle className="w-4 h-4 text-hk-danger shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 text-hk-warning shrink-0" />,
  info: <Info className="w-4 h-4 text-hk-primary shrink-0" />,
  loading: <Spinner size={16} className="text-hk-primary shrink-0" />,
};

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  return (
    <div aria-live="polite" className="fixed top-4 right-4 left-4 sm:left-auto z-50 flex flex-col items-end gap-2 pointer-events-none">
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <motion.div key={toast.id} layout initial={{ opacity: 0, y: -12, scale: 0.94, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -8, scale: 0.95 }} transition={MOTION_EASE.springGentle} className="pointer-events-auto liquid-glass-strong flex items-center gap-3 px-4 py-2.5 rounded-full max-w-md w-full sm:w-auto" role="status">
            {TONE_ICON[toast.tone]}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-hk-text truncate">{toast.title}</p>
              {toast.description && <p className="text-xs text-hk-muted truncate">{toast.description}</p>}
            </div>
            {toast.undoLabel && toast.onUndo && (
              <button type="button" onClick={() => { toast.onUndo?.(); dismissToast(toast.id); }} className="text-xs font-bold text-hk-primary hover:underline px-2 py-1 rounded-full shrink-0">{toast.undoLabel}</button>
            )}
            <button type="button" onClick={() => dismissToast(toast.id)} aria-label="Dismiss notification" className="p-1 rounded-full text-hk-muted hover:text-hk-text hover:bg-hk-surface2 shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

/* ================= VOICE ASSISTANT FAB ================= */
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export const VoiceAssistantFab: React.FC = () => {
  const { language } = useTranslation();
  const { products, sales, activeBranchId } = useApp();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setListening(false);
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const runVoiceQuery = async (text: string) => {
    setTranscript(text);
    setThinking(true);
    setReply(null);
    const answer = await generateCopilotReply({ prompt: text, products, sales, branchId: activeBranchId, lang: language });
    setThinking(false);
    setReply(answer);
  };

  const handleStartListening = () => {
    setOpen(true);
    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = language === 'bn' ? 'bn-BD' : 'en-US';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        setListening(true);
        rec.onresult = (event) => {
          const spoken = event.results[0]?.[0]?.transcript ?? '';
          setListening(false);
          if (spoken.trim()) void runVoiceQuery(spoken);
        };
        rec.onerror = () => setListening(false);
        rec.onend = () => setListening(false);
        rec.start();
        return;
      } catch {
        setListening(false);
      }
    }
    setListening(true);
    window.setTimeout(() => setListening(false), 1100);
  };

  const quickVoicePrompts = language === 'bn'
    ? ['আজকের লাভ কত?', 'কোন পণ্যের স্টক কমে গেছে?', 'কোন পণ্য বেশি বিক্রি হচ্ছে?']
    : ["What is today's profit?", 'Which items are low stock?', 'Top selling product?'];

  return (
    <div className="fixed right-4 sm:right-7 bottom-24 md:bottom-7 z-30 flex flex-col items-end gap-3">
      <AnimatePresence>
        {open && (
          <motion.div role="dialog" aria-label={language === 'bn' ? 'ভয়েস সহায়তা' : 'Voice Assistant'} initial={{ opacity: 0, y: 12, scale: 0.94, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }} exit={{ opacity: 0, y: 8, scale: 0.95 }} transition={MOTION_EASE.springGentle} className="w-[min(88vw,340px)] rounded-hk-xl bg-hk-surface border border-hk-border shadow-hk-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-hk-border/70">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-full bg-hk-primary/20 text-hk-primary inline-flex items-center justify-center"><Sparkles className="w-3.5 h-3.5" /></span>
                <span className="text-sm font-bold text-hk-text">{language === 'bn' ? 'ভয়েস কপাইলট' : 'Voice Copilot'}</span>
              </div>
              <button type="button" onClick={() => { setListening(false); setOpen(false); }} aria-label="Close voice assistant" className="w-8 h-8 rounded-full bg-hk-surface2 inline-flex items-center justify-center text-hk-text hover:bg-hk-border/40">
                <X className="w-4 h-4" />
              </button>
            </div>
            {listening ? (
              <div className="py-3 flex items-center gap-2.5 text-xs font-semibold text-hk-primary">
                <span className="w-2.5 h-2.5 rounded-full bg-hk-danger animate-ping" />
                <span>{language === 'bn' ? 'শুনছি... কথা বলুন অথবা নিচের প্রশ্ন বাছাই করুন' : 'Listening... speak now or tap a prompt below'}</span>
              </div>
            ) : (
              <p className="text-xs text-hk-muted">{language === 'bn' ? 'মাইকে বলুন অথবা দ্রুত ভয়েস প্রশ্ন নির্বাচন করুন:' : 'Speak into your mic or tap a quick voice prompt:'}</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {quickVoicePrompts.map((p) => (
                <button key={p} type="button" onClick={() => void runVoiceQuery(p)} className="px-3 py-1.5 rounded-full bg-hk-surface2 border border-hk-border hover:border-hk-primary text-xs font-semibold text-hk-text transition-colors">{p}</button>
              ))}
            </div>
            {transcript && <div className="p-2.5 rounded-hk-md bg-hk-primary/15 text-xs font-semibold text-hk-text">“{transcript}”</div>}
            {thinking && <TypingDots label={language === 'bn' ? 'উত্তর তৈরি হচ্ছে...' : 'Thinking...'} />}
            {reply && !thinking && <div className="p-3 rounded-hk-md bg-hk-surface2/75 border border-hk-border text-xs text-hk-text max-h-44 overflow-y-auto"><WordStreamText text={reply} /></div>}
            <div className="flex items-center justify-between pt-1">
              <button type="button" onClick={handleStartListening} className="text-xs font-bold text-hk-primary inline-flex items-center gap-1 hover:underline"><Mic className="w-3.5 h-3.5" /><span>{language === 'bn' ? 'আবার শুনুন' : 'Listen again'}</span></button>
              <button type="button" onClick={() => { setOpen(false); navigate('/copilot'); }} className="text-xs font-semibold text-hk-muted hover:text-hk-text inline-flex items-center gap-1"><span>{language === 'bn' ? 'পূর্ণ কপাইলট' : 'Full Copilot'}</span><ArrowUpRight className="w-3.5 h-3.5" /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.button
        type="button"
        onClick={() => { if (open) { setListening(false); setOpen(false); } else handleStartListening(); }}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        transition={MOTION_EASE.springSnappy}
        aria-label={language === 'bn' ? 'ভয়েস সহায়তা চালু করুন' : 'Open voice assistant'}
        aria-expanded={open}
        className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-full inline-flex items-center justify-center shadow-hk-lg border-2 transition-colors ${
          listening ? 'bg-hk-danger text-[#FFFDF8] border-[#FFFDF8]/70 ring-4 ring-hk-danger/25' : 'bg-hk-primary text-hk-primaryText border-hk-surface ring-4 ring-hk-primary/20 hover:bg-hk-primaryHover'
        }`}
      >
        {listening ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
      </motion.button>
    </div>
  );
};
