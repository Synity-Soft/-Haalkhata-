// Floating liquid-glass desktop navigation rail with collapsible drill groups
import { useEffect, useState } from 'react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Plus,
  Sparkles,
  User,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { shouldShowStarterResumeLink } from '@/lib/starterUi'
import { usePerfTier } from '@/lib/perf'
import { MOTION_EASE, shouldAnimateMotion } from '@/lib/motionPresets'
import { ProfileModal } from '@/components/profile/ProfileModal'
import { DESKTOP_CORE_ITEMS, DESKTOP_DRILL_GROUPS } from './navConfig'

interface SidebarProps {
  isOpen?: boolean
  onToggle?: () => void
}

const RAIL_COLLAPSED_STORAGE_KEY = 'hb_sidebar_collapsed'

export function Sidebar({ isOpen: _isOpen = true }: SidebarProps) {
  const { t, lang } = useLang()
  const { user, logout } = useAuth()
  const location = useLocation()
  const { canAnimate, tier } = usePerfTier()
  const reducedMotion = useReducedMotion()
  const isAnimated = shouldAnimateMotion(canAnimate, tier, reducedMotion)

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(RAIL_COLLAPSED_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [activeGroup, setActiveGroup] = useState<string | null>(() => {
    const match = DESKTOP_DRILL_GROUPS.find((g) =>
      g.items.some((i) => i.to === location.pathname)
    )
    return match ? match.id : 'operations'
  })
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [profileModalTab, setProfileModalTab] = useState<'profile' | 'branches'>('profile')

  useEffect(() => {
    const match = DESKTOP_DRILL_GROUPS.find((g) =>
      g.items.some((i) => i.to === location.pathname)
    )
    if (match) {
      setActiveGroup(match.id)
    }
  }, [location.pathname])

  const updateCollapsed = (next: boolean) => {
    setCollapsed(next)
    try {
      localStorage.setItem(RAIL_COLLAPSED_STORAGE_KEY, String(next))
    } catch {
      // Ignore storage errors
    }
  }

  const navDict = t.navigation as unknown as Record<string, string>
  const isExpanded = !collapsed

  return (
    <>
      <aside
        aria-label={lang === 'bn' ? 'প্রধান ডেস্কটপ নেভিগেশন' : 'Primary desktop navigation'}
        style={{ width: isExpanded ? 256 : 80 }}
        className={cn(
          'hidden lg:flex flex-col flex-shrink-0',
          isAnimated && 'transition-[width] duration-300 ease-out',
          'sticky top-4 h-[calc(100dvh-2rem)] ml-3 my-4 rounded-[28px]',
          'liquid-glass-strong text-hk-text z-30 select-none overflow-hidden py-3 px-2.5'
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            'flex items-center mb-3 px-1 min-h-[48px]',
            collapsed ? 'justify-between gap-1' : 'justify-between gap-2'
          )}
        >
          <Link
            to="/"
            className="flex items-center gap-2.5 min-w-0 rounded-2xl p-1 hover:bg-hk-surface2/70 transition-colors"
            title={lang === 'bn' ? 'হালখাতা হোম' : 'Haalkhata Home'}
          >
            <div className="w-10 h-10 rounded-2xl bg-hk-primary/20 border border-hk-primary/35 p-1 flex items-center justify-center shrink-0 shadow-hk-sm">
              <img src="/logo.png" alt="হালখাতা" className="w-8 h-8 object-contain" />
            </div>
            {isExpanded && (
              <div className="flex flex-col min-w-0">
                <span className="font-extrabold text-base text-hk-text leading-tight truncate">
                  {lang === 'bn' ? 'হালখাতা' : 'Haalkhata'}
                </span>
                <span className="text-[11px] font-semibold text-hk-primary truncate">
                  {lang === 'bn' ? 'স্মার্ট মুদিখানা' : 'Smart Grocery'}
                </span>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => updateCollapsed(!collapsed)}
            aria-expanded={isExpanded}
            aria-label={
              collapsed
                ? lang === 'bn'
                  ? 'নেভিগেশন প্রসারিত করুন'
                  : 'Expand navigation'
                : lang === 'bn'
                ? 'নেভিগেশন সংকুচিত করুন'
                : 'Collapse navigation'
            }
            title={
              collapsed
                ? lang === 'bn'
                  ? 'প্রসারিত করুন'
                  : 'Expand Sidebar'
                : lang === 'bn'
                ? 'সংকুচিত করুন'
                : 'Collapse Sidebar'
            }
            className="min-w-[36px] min-h-[44px] w-9 h-11 rounded-full bg-hk-surface2/80 border border-hk-border/70 hover:border-hk-primary/60 inline-flex items-center justify-center text-hk-muted hover:text-hk-text transition-colors shrink-0"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Navigation Links & Groups */}
        <nav className="no-scrollbar flex-1 overflow-y-auto overflow-x-hidden space-y-1.5 pr-0.5">
          {DESKTOP_CORE_ITEMS.map((item) => {
            const Icon = item.icon
            const label = item.getLabel(navDict, lang)
            const active =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname === item.to

            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={collapsed ? label : undefined}
                className={cn(
                  'relative flex items-center rounded-full border text-sm transition-colors min-h-[44px]',
                  collapsed ? 'w-11 h-11 mx-auto justify-center px-0' : 'gap-3 px-3.5 py-2.5 w-full',
                  active
                    ? 'text-hk-primaryText font-bold border-transparent'
                    : 'bg-hk-surface2/55 border-hk-border/50 text-hk-text hover:bg-hk-surface2 font-medium'
                )}
              >
                {active &&
                  (isAnimated ? (
                    <motion.span
                      layoutId="desktop-rail-active"
                      transition={MOTION_EASE.springSnappy}
                      className="absolute inset-0 rounded-full bg-hk-primary shadow-hk-sm -z-10"
                    />
                  ) : (
                    <span className="absolute inset-0 rounded-full bg-hk-primary shadow-hk-sm -z-10" />
                  ))}
                <Icon className="w-5 h-5 shrink-0" />
                {isExpanded && <span className="truncate">{label}</span>}
              </NavLink>
            )
          })}

          <div className="my-2 border-t border-hk-border/70" />

          {DESKTOP_DRILL_GROUPS.map((group) => {
            const GroupIcon = group.icon
            const groupLabel = lang === 'bn' ? group.labelBn : group.labelEn
            const hasActiveChild = group.items.some((i) => i.to === location.pathname)
            const isGroupOpen = activeGroup === group.id || hasActiveChild

            return (
              <div key={group.id} className="space-y-1">
                {isExpanded ? (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveGroup((prev) => (prev === group.id ? null : group.id))
                    }
                    aria-expanded={isGroupOpen}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 min-h-[42px] px-3 rounded-2xl text-xs font-bold tracking-wide border transition-colors',
                      isGroupOpen
                        ? 'bg-[#382719] text-[#FAF7EF] border-[#D9AD35]/70 dark:bg-[#2C2A22] dark:text-[#F5F2EB] dark:border-[#E6B84C]/70 shadow-hk-sm'
                        : 'bg-hk-text/[0.04] dark:bg-white/[0.05] border-hk-border/45 text-hk-muted hover:text-hk-text hover:bg-hk-text/[0.08]'
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <GroupIcon className={cn('w-4 h-4 shrink-0', isGroupOpen && 'text-[#E6B84C]')} />
                      <span className="truncate">{groupLabel}</span>
                    </span>
                    <ChevronRight
                      className={cn(
                        'w-3.5 h-3.5 shrink-0 transition-transform duration-200',
                        isGroupOpen && 'rotate-90 text-[#E6B84C]'
                      )}
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      updateCollapsed(false)
                      setActiveGroup(group.id)
                    }}
                    title={groupLabel}
                    aria-label={groupLabel}
                    className={cn(
                      'w-11 h-11 mx-auto rounded-2xl border flex items-center justify-center transition-colors',
                      hasActiveChild
                        ? 'bg-[#382719] text-[#E6B84C] border-[#D9AD35]/70 shadow-hk-sm'
                        : 'bg-hk-text/[0.04] border-hk-border/45 text-hk-muted hover:text-hk-text hover:bg-hk-text/[0.08]'
                    )}
                  >
                    <GroupIcon className="w-4 h-4" />
                  </button>
                )}

                {isExpanded && isGroupOpen && (
                  <div className="pl-2 space-y-1">
                    {group.items.map((sub) => {
                      const SubIcon = sub.icon
                      const subLabel = sub.getLabel(navDict, lang)
                      const active = location.pathname === sub.to
                      return (
                        <NavLink
                          key={sub.to}
                          to={sub.to}
                          className={cn(
                            'relative flex items-center gap-3 min-h-[40px] px-3 rounded-full text-[13px] border transition-colors',
                            active
                              ? 'text-hk-primaryText font-bold border-transparent'
                              : 'bg-hk-surface2/55 border-hk-border/45 text-hk-muted hover:text-hk-text hover:bg-hk-surface2 font-medium'
                          )}
                        >
                          {active &&
                            (isAnimated ? (
                              <motion.span
                                layoutId="desktop-rail-active"
                                transition={MOTION_EASE.springSnappy}
                                className="absolute inset-0 rounded-full bg-hk-primary shadow-hk-sm -z-10"
                              />
                            ) : (
                              <span className="absolute inset-0 rounded-full bg-hk-primary shadow-hk-sm -z-10" />
                            ))}
                          <SubIcon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{subLabel}</span>
                        </NavLink>
                      )
                    })}
                  </div>
                )}

                {collapsed && hasActiveChild && (
                  <div className="space-y-1">
                    {group.items
                      .filter((i) => i.to === location.pathname)
                      .map((sub) => {
                        const SubIcon = sub.icon
                        return (
                          <NavLink
                            key={sub.to}
                            to={sub.to}
                            title={sub.getLabel(navDict, lang)}
                            className="relative w-11 h-11 mx-auto rounded-full bg-hk-primary text-hk-primaryText flex items-center justify-center shadow-hk-sm"
                          >
                            <SubIcon className="w-4 h-4" />
                          </NavLink>
                        )
                      })}
                  </div>
                )}
              </div>
            )
          })}

          {/* Resume Smart Shop Starter only while New Shopkeeper onboarding is incomplete */}
          {shouldShowStarterResumeLink(user) && (
            <NavLink
              to="/onboarding/starter"
              className={cn(
                'flex items-center rounded-2xl font-bold transition-colors border border-emerald-400/60 bg-emerald-50/85 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/55 min-h-[44px]',
                collapsed ? 'w-11 h-11 mx-auto justify-center p-0' : 'gap-2.5 px-3 py-2.5 w-full text-xs'
              )}
              title={lang === 'bn' ? 'স্মার্ট শপ স্টার্টার' : 'Smart Shop Starter'}
            >
              <Sparkles className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              {isExpanded && (
                <span className="truncate">
                  {lang === 'bn' ? 'স্টার্টার সেটআপ সম্পূর্ণ করুন' : 'Resume Starter Setup'}
                </span>
              )}
            </NavLink>
          )}

          {/* Direct shortcut to Add Branch */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                setProfileModalTab('branches')
                setProfileModalOpen(true)
              }}
              title={lang === 'bn' ? 'নতুন শাখা যোগ করুন' : 'Add New Branch'}
              className={cn(
                'flex items-center rounded-full font-bold transition-colors border border-hk-border bg-hk-surface2/70 text-hk-text hover:bg-hk-primary hover:text-hk-primaryText hover:border-transparent min-h-[44px]',
                collapsed ? 'w-11 h-11 mx-auto justify-center p-0' : 'gap-2 px-3 py-2 w-full text-xs'
              )}
            >
              <Plus className="w-4 h-4 shrink-0" />
              {isExpanded && (
                <span className="truncate">
                  {lang === 'bn' ? '+ নতুন শাখা যোগ' : '+ Add Branch'}
                </span>
              )}
            </button>
          </div>
        </nav>

        {/* User Profile & Footer */}
        <div className="pt-2.5 mt-2 border-t border-hk-border/70 flex flex-col gap-2">
          {user &&
            (collapsed ? (
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setProfileModalTab('profile')
                    setProfileModalOpen(true)
                  }}
                  title={`${user.fullName || user.username} (@${user.username})`}
                  aria-label={lang === 'bn' ? 'মালিকের প্রোফাইল ও শাখা' : 'Owner Profile & Branches'}
                  className="w-11 h-11 rounded-full bg-hk-surface2 border border-hk-border text-hk-text flex items-center justify-center hover:border-hk-primary transition-colors"
                >
                  <User className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={logout}
                  title={t.auth.logout}
                  aria-label={t.auth.logout}
                  className="w-11 h-11 rounded-full flex items-center justify-center text-hk-danger hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 p-2 rounded-2xl bg-hk-surface2/75 border border-hk-border/80">
                <button
                  type="button"
                  onClick={() => {
                    setProfileModalTab('profile')
                    setProfileModalOpen(true)
                  }}
                  className="flex items-center gap-2.5 flex-1 min-w-0 text-left hover:opacity-85 transition-opacity min-h-[44px]"
                  title={lang === 'bn' ? 'প্রোফাইল ও শাখা পরিচালনা করুন' : 'Manage Profile & Branches'}
                >
                  <div className="w-8 h-8 rounded-full bg-hk-primary/25 text-hk-text flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-hk-text truncate leading-tight">
                      {user.fullName || user.username}
                    </p>
                    <p className="text-[10px] text-hk-primary truncate font-semibold">
                      {user.role || (lang === 'bn' ? 'দোকান মালিক' : 'Store Owner')}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={logout}
                  title={t.auth.logout}
                  aria-label={t.auth.logout}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-hk-danger hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ))}

          {isExpanded && (
            <div className="px-1.5 text-[11px] text-hk-muted flex items-center justify-between">
              <span>{lang === 'bn' ? 'হালখাতা' : 'Haalkhata'}</span>
              <span className="px-2 py-0.5 rounded-full bg-hk-surface2 border border-hk-border text-[9px] font-bold text-hk-primary">
                {lang === 'bn' ? 'স্মার্ট গ্রোসারি' : 'Smart Grocery'}
              </span>
            </div>
          )}
        </div>
      </aside>

      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        initialTab={profileModalTab}
      />
    </>
  )
}
