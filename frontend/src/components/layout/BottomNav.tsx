// Mobile liquid-glass bottom dock + swipeable all-module tile sheet
import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'framer-motion'
import { LayoutGrid, Plus, Sparkles, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { shouldShowStarterResumeLink } from '@/lib/starterUi'
import { usePerfTier } from '@/lib/perf'
import {
  MOTION_EASE,
  shouldAnimateMotion,
  tileItemVariants,
  tileStaggerVariants,
} from '@/lib/motionPresets'
import { MOBILE_DOCK_ITEMS, MOBILE_MORE_TILES } from './navConfig'

interface BottomNavProps {
  onOpenBranches?: () => void
}

export function BottomNav({ onOpenBranches }: BottomNavProps) {
  const { t, lang } = useLang()
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const dragControls = useDragControls()
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)

  const [moreOpen, setMoreOpen] = useState(false)
  const [pendingPath, setPendingPath] = useState<string | null>(null)
  const tapTimerRef = useRef<number | null>(null)

  const navDict = t.navigation as unknown as Record<string, string>
  const showStarterTile = shouldShowStarterResumeLink(user)
  const isSecondaryActive =
    MOBILE_MORE_TILES.some((item) => item.to === location.pathname) ||
    (showStarterTile && location.pathname === '/onboarding/starter')

  useEffect(() => {
    setPendingPath(null)
  }, [location.pathname])

  useEffect(() => {
    return () => {
      if (tapTimerRef.current !== null) {
        window.clearTimeout(tapTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!moreOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [moreOpen])

  const handleTileTap = (to: string) => {
    if (tapTimerRef.current !== null) {
      window.clearTimeout(tapTimerRef.current)
    }
    setPendingPath(to)
    navigate(to)
    tapTimerRef.current = window.setTimeout(() => {
      setMoreOpen(false)
      setPendingPath(null)
      tapTimerRef.current = null
    }, isAnimated ? 110 : 0)
  }

  return (
    <>
      <nav
        aria-label={lang === 'bn' ? 'মোবাইল নেভিগেশন' : 'Mobile primary navigation'}
        className={cn(
          'lg:hidden fixed bottom-3 left-3 right-3 z-40 rounded-full',
          'liquid-glass-strong px-2 py-1.5 pb-safe',
          'flex items-center justify-around'
        )}
      >
        {MOBILE_DOCK_ITEMS.map((item) => {
          const Icon = item.icon
          const label = item.getShortLabel
            ? item.getShortLabel(navDict, lang)
            : item.getLabel(navDict, lang)
          const active =
            (item.to === '/' ? location.pathname === '/' : location.pathname === item.to) &&
            !moreOpen

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMoreOpen(false)}
              className={cn(
                'relative min-w-[54px] min-h-[48px] px-2.5 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors',
                active ? 'text-hk-primaryText font-bold' : 'text-hk-muted hover:text-hk-text'
              )}
            >
              {active &&
                (isAnimated ? (
                  <motion.span
                    layoutId="mobile-dock-active"
                    transition={MOTION_EASE.springSnappy}
                    className="absolute inset-0 rounded-full bg-hk-primary shadow-hk-sm -z-10"
                  />
                ) : (
                  <span className="absolute inset-0 rounded-full bg-hk-primary shadow-hk-sm -z-10" />
                ))}
              <Icon className="w-5 h-5" />
              <span className="leading-tight truncate max-w-[60px]">{label}</span>
            </NavLink>
          )
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          aria-controls="mobile-more-modules-sheet"
          className={cn(
            'min-w-[54px] min-h-[48px] px-2.5 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors',
            moreOpen || isSecondaryActive
              ? 'bg-hk-primary text-hk-primaryText font-bold shadow-hk-sm'
              : 'text-hk-muted hover:text-hk-text'
          )}
        >
          <LayoutGrid className="w-5 h-5" />
          <span className="leading-tight">{lang === 'bn' ? 'আরও' : 'More'}</span>
        </button>
      </nav>

      <AnimatePresence>
        {moreOpen && (
          <>
            <motion.div
              initial={isAnimated ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              exit={isAnimated ? { opacity: 0 } : undefined}
              transition={isAnimated ? { duration: 0.2 } : { duration: 0 }}
              onClick={() => setMoreOpen(false)}
              className="lg:hidden fixed inset-0 z-40 bg-black/45 backdrop-blur-sm"
              aria-hidden="true"
            />
            <motion.div
              id="mobile-more-modules-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={lang === 'bn' ? 'সব মডিউল' : 'All Modules'}
              initial={isAnimated ? { y: '100%', opacity: 0.75 } : false}
              animate={{ y: 0, opacity: 1 }}
              exit={isAnimated ? { y: '100%', opacity: 0.75 } : undefined}
              transition={isAnimated ? MOTION_EASE.springGentle : { duration: 0 }}
              drag={isAnimated ? 'y' : false}
              dragControls={isAnimated ? dragControls : undefined}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 180 }}
              dragElastic={0.18}
              onDragEnd={(_, info) => {
                if (info.offset.y > 70) setMoreOpen(false)
              }}
              className="lg:hidden fixed inset-x-0 bottom-0 z-50 rounded-t-[28px] bg-hk-surface border-t border-hk-border shadow-hk-lg p-5 pb-safe max-h-[82dvh] overflow-y-auto"
            >
              {isAnimated && (
                <div
                  onPointerDown={(e) => dragControls.start(e)}
                  className="py-2 -mt-2 mb-2 cursor-grab active:cursor-grabbing touch-none flex justify-center"
                >
                  <div className="w-11 h-1.5 rounded-full bg-hk-border" />
                </div>
              )}

              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-hk-text">
                  {lang === 'bn' ? 'সব মডিউল ও টুলস' : 'All Modules & Tools'}
                </h2>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label={t.common.close}
                  className="min-w-[48px] min-h-[48px] rounded-full bg-hk-surface2 border border-hk-border inline-flex items-center justify-center text-hk-text active:scale-95 transition-transform"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <motion.div
                variants={isAnimated ? tileStaggerVariants : undefined}
                initial={isAnimated ? 'hidden' : false}
                animate="visible"
                className="grid grid-cols-3 gap-2.5"
              >
                {MOBILE_MORE_TILES.map((tile) => {
                  const Icon = tile.icon
                  const label = tile.getLabel(navDict, lang)
                  const active =
                    pendingPath === tile.to ||
                    (!pendingPath && location.pathname === tile.to)
                  return (
                    <motion.button
                      key={tile.to}
                      variants={isAnimated ? tileItemVariants : undefined}
                      whileTap={isAnimated ? { scale: 0.95 } : undefined}
                      type="button"
                      onClick={() => handleTileTap(tile.to)}
                      className={cn(
                        'min-h-[88px] rounded-hk-lg border overflow-hidden flex flex-col items-stretch text-center transition-colors duration-150',
                        active
                          ? 'bg-hk-primary text-hk-primaryText border-hk-primary font-bold shadow-hk-md ring-2 ring-hk-primary/35'
                          : cn(
                              tile.tintClass,
                              'border-hk-border text-hk-text active:bg-hk-primary/25 hover:border-hk-primary'
                            )
                      )}
                    >
                      <span
                        className={cn(
                          'w-full py-1 px-2 text-[10px] font-bold tracking-wide flex items-center justify-center',
                          active
                            ? 'bg-[#382719] text-[#FAF7EF] dark:bg-[#1B1B1B] dark:text-[#E6B84C]'
                            : tile.bannerClass
                        )}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <span className="flex-1 px-2 py-2 flex items-center justify-center text-xs font-semibold leading-tight">
                        {label}
                      </span>
                    </motion.button>
                  )
                })}

                {showStarterTile && (
                  <motion.button
                    variants={isAnimated ? tileItemVariants : undefined}
                    whileTap={isAnimated ? { scale: 0.95 } : undefined}
                    type="button"
                    onClick={() => handleTileTap('/onboarding/starter')}
                    className="min-h-[88px] rounded-hk-lg border border-emerald-400/60 bg-emerald-50/85 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200 overflow-hidden flex flex-col items-stretch text-center"
                  >
                    <span className="w-full py-1 px-2 bg-emerald-600 text-white flex items-center justify-center">
                      <Sparkles className="w-3.5 h-3.5" />
                    </span>
                    <span className="flex-1 px-2 py-2 flex items-center justify-center text-xs font-bold leading-tight">
                      {lang === 'bn' ? 'স্টার্টার সেটআপ' : 'Starter Setup'}
                    </span>
                  </motion.button>
                )}

                {onOpenBranches && (
                  <motion.button
                    variants={isAnimated ? tileItemVariants : undefined}
                    whileTap={isAnimated ? { scale: 0.95 } : undefined}
                    type="button"
                    onClick={() => {
                      setMoreOpen(false)
                      onOpenBranches()
                    }}
                    className="min-h-[88px] rounded-hk-lg border border-hk-border bg-hk-surface2/80 text-hk-text overflow-hidden flex flex-col items-stretch text-center hover:border-hk-primary"
                  >
                    <span className="w-full py-1 px-2 bg-[#382719] text-[#FAF7EF] flex items-center justify-center">
                      <Plus className="w-3.5 h-3.5" />
                    </span>
                    <span className="flex-1 px-2 py-2 flex items-center justify-center text-xs font-bold leading-tight">
                      {lang === 'bn' ? '+ নতুন শাখা' : '+ Add Branch'}
                    </span>
                  </motion.button>
                )}
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
