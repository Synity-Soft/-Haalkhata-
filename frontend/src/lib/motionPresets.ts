// Motion presets and reduced-motion/performance-tier gating helpers (Batch A Foundation)
import type { Transition, Variants } from 'framer-motion'
import type { PerfTier } from '@/lib/perf'

export const MOTION_TIMING = {
  micro: 0.15,
  standard: 0.24,
  panel: 0.32,
  authSplit: 0.65,
} as const

export const MOTION_EASE = {
  out: [0.22, 1, 0.36, 1] as const,
  inOut: [0.4, 0, 0.2, 1] as const,
  springGentle: { type: 'spring', stiffness: 290, damping: 30, mass: 0.9 } satisfies Transition,
  springSnappy: { type: 'spring', stiffness: 420, damping: 32 } satisfies Transition,
  authSplitSpring: { duration: 0.65, ease: [0.22, 1, 0.36, 1] } satisfies Transition,
}

export const tileStaggerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.035, delayChildren: 0.04 } },
}

export const tileItemVariants: Variants = {
  hidden: { opacity: 0, scale: 0.92, y: 10 },
  visible: { opacity: 1, scale: 1, y: 0, transition: MOTION_EASE.springGentle },
}

/**
 * Pure helper combining hardware/FPS perf tier with OS reduced-motion preference.
 * Ensures animations are disabled cleanly on low-tier devices or when reduced motion is requested.
 */
export function shouldAnimateMotion(
  canAnimate: boolean,
  tier: PerfTier,
  prefersReducedMotion: boolean | null
): boolean {
  return Boolean(canAnimate && tier !== 'low' && !prefersReducedMotion)
}
