// Root layout wrapper: responsive liquid shell, desktop rail, mobile dock & drawer
import { useEffect, useState } from 'react'
import { Outlet, NavLink, Link } from 'react-router-dom'
import { X, User, LogOut, Plus, Sparkles } from 'lucide-react'
import { Header } from './Header'
import { Sidebar } from './Sidebar'
import { BottomNav } from './BottomNav'
import { ProfileModal } from '@/components/profile/ProfileModal'
import { PageTransition, SaveToaster } from '@/components/motion'
import { AmbientBackground } from '@/components/ui'
import { QuickTour } from '@/components/onboarding/QuickTour'
import { cn } from '@/lib/utils'
import { useLang } from '@/i18n'
import { useAuth } from '@/context/AuthContext'
import { shouldShowStarterResumeLink } from '@/lib/starterUi'
import { PRIMARY_MODULE_NAV_ITEMS } from './navConfig'

export default function Layout() {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [profileModalTab, setProfileModalTab] = useState<'profile' | 'branches'>('profile')
  const { t, lang } = useLang()
  const { user, logout } = useAuth()

  const navDict = t.navigation as unknown as Record<string, string>

  useEffect(() => {
    if (!mobileDrawerOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileDrawerOpen])

  return (
    <div className="min-h-dvh flex bg-hk-bg text-hk-text font-sans relative overflow-x-clip">
      {/* Ambient Design Foundation Layer */}
      <AmbientBackground />

      <a href="#main-content" className="visually-hidden">
        {lang === 'bn' ? 'মূল অংশে যান' : 'Skip to main content'}
      </a>

      {/* Desktop Floating Liquid Rail */}
      <Sidebar />

      {/* Mobile Drawer Backdrop */}
      {mobileDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/55 backdrop-blur-sm transition-opacity"
          onClick={() => setMobileDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Drawer Menu */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={lang === 'bn' ? 'নেভিগেশন মেনু' : 'Navigation menu'}
        aria-hidden={!mobileDrawerOpen}
        className={cn(
          'lg:hidden fixed inset-y-0 left-0 z-50 w-72 bg-hk-surface text-hk-text shadow-hk-lg border-r border-hk-border transition-[transform,visibility] duration-200 ease-in-out flex flex-col',
          mobileDrawerOpen ? 'translate-x-0 visible' : '-translate-x-full invisible pointer-events-none'
        )}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-hk-border">
          <Link
            to="/"
            onClick={() => setMobileDrawerOpen(false)}
            className="flex items-center gap-3 hover:opacity-90 transition-opacity"
          >
            <div className="w-10 h-10 rounded-xl bg-hk-primary/20 border border-hk-primary/35 p-1 flex items-center justify-center shadow-hk-sm">
              <img src="/logo.png" alt="হালখাতা" className="w-8 h-8 object-contain" />
            </div>
            <span className="font-bold text-lg text-hk-text">
              {lang === 'bn' ? 'হালখাতা' : 'Haalkhata'}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            aria-label={t.common.close}
            className="min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center text-hk-text hover:bg-hk-surface2 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {PRIMARY_MODULE_NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const label = item.getLabel(navDict, lang)
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileDrawerOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-full font-medium transition-colors',
                    isActive
                      ? 'bg-hk-primary text-hk-primaryText font-bold shadow-hk-sm'
                      : 'text-hk-text hover:bg-hk-surface2'
                  )
                }
              >
                <Icon className="w-5 h-5 flex-shrink-0" />
                <span>{label}</span>
              </NavLink>
            )
          })}

          {shouldShowStarterResumeLink(user) && (
            <NavLink
              to="/onboarding/starter"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-2xl font-bold border border-emerald-400/60 bg-emerald-50/85 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200 mt-2"
            >
              <Sparkles className="w-5 h-5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {lang === 'bn' ? 'স্টার্টার সেটআপ সম্পূর্ণ করুন' : 'Resume Starter Setup'}
              </span>
            </NavLink>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileDrawerOpen(false)
              setProfileModalTab('branches')
              setProfileModalOpen(true)
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-full font-bold border border-hk-border bg-hk-surface2/70 text-hk-text hover:bg-hk-primary hover:text-hk-primaryText transition-colors mt-2"
          >
            <Plus className="w-5 h-5 flex-shrink-0" />
            <span>{lang === 'bn' ? '+ নতুন শাখা যোগ' : '+ Add Branch'}</span>
          </button>
        </nav>

        {/* Mobile User Card & Logout */}
        {user && (
          <div className="p-4 border-t border-hk-border flex items-center justify-between gap-3 bg-hk-surface2/60">
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false)
                setProfileModalTab('profile')
                setProfileModalOpen(true)
              }}
              className="flex items-center gap-2.5 min-w-0 min-h-[44px] text-left hover:opacity-85 transition-opacity"
            >
              <div className="w-9 h-9 rounded-full bg-hk-primary/25 text-hk-text flex items-center justify-center flex-shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-hk-text truncate">
                  {user.fullName || user.username}
                </p>
                <p className="text-[10px] text-hk-primary font-semibold">
                  {user.role || `@${user.username}`}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false)
                logout()
              }}
              title={t.auth.logout}
              aria-label={t.auth.logout}
              className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-hk-danger hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header onMenuClick={() => setMobileDrawerOpen(true)} />

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 px-3 sm:px-5 md:px-6 lg:px-8 pt-2 pb-28 lg:pb-8 max-w-7xl w-full mx-auto"
        >
          <PageTransition>
            <Outlet />
          </PageTransition>
        </main>

        <BottomNav
          onOpenBranches={() => {
            setProfileModalTab('branches')
            setProfileModalOpen(true)
          }}
        />
      </div>

      {/* Global Notifications Toaster & First-Time Visual Tour */}
      <SaveToaster />
      <QuickTour />

      {/* Profile Modal for Mobile Drawer & BottomNav More Sheet */}
      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        initialTab={profileModalTab}
      />
    </div>
  )
}
