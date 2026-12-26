import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import {
  BarChart3,
  Bell,
  BookOpenCheck,
  Bot,
  Boxes,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Globe,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Package,
  PhoneCall,
  Pin,
  PinOff,
  Receipt,
  RefreshCw,
  Settings,
  ShoppingCart,
  Sun,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { useTranslation } from '@/locales/i18n';
import { daysUntil, formatBDT, MOTION_EASE, tileItemVariants, tileStaggerVariants } from '@/lib/core';
import { AmbientBackground, BrandLogo, PullToRefreshIndicator, SwipeableRow } from '@/components/ui/UI';

/* ================= DESKTOP LIQUID RAIL ================= */
export const DesktopLiquidRail: React.FC = () => {
  const { t } = useTranslation();
  const { railPinned, setRailPinned } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const location = useLocation();
  const railRef = useRef<HTMLElement>(null);

  const isExpanded = railPinned || drawerOpen;

  const primaryItems = [
    { to: '/dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { to: '/pos', label: t.nav.pos, icon: ShoppingCart },
    { to: '/inventory', label: t.nav.inventory, icon: Boxes },
    { to: '/reports', label: t.nav.reports, icon: BarChart3 },
    { to: '/copilot', label: t.nav.copilot, icon: Bot },
  ];

  const drillGroups = [
    {
      id: 'operations',
      label: t.nav.groupOperations,
      icon: Package,
      items: [
        { to: '/products', label: t.nav.products, icon: Package },
        { to: '/purchases', label: t.nav.purchases, icon: Receipt },
        { to: '/expiry', label: t.nav.expiry, icon: CalendarClock },
        { to: '/distributors', label: t.nav.distributors, icon: Truck },
      ],
    },
    {
      id: 'intelligence',
      label: t.nav.groupIntelligence,
      icon: TrendingUp,
      items: [
        { to: '/forecasting', label: t.nav.forecasting, icon: TrendingUp },
        { to: '/khata', label: t.nav.khata, icon: BookOpenCheck },
      ],
    },
    {
      id: 'system',
      label: t.nav.groupSystem,
      icon: Building2,
      items: [
        { to: '/branches', label: t.nav.branches, icon: Building2 },
        { to: '/settings', label: t.nav.settings, icon: Settings },
      ],
    },
  ];

  useEffect(() => {
    const matching = drillGroups.find((g) => g.items.some((i) => i.to === location.pathname));
    if (matching) setActiveGroup(matching.id);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen || railPinned) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    const handlePointer = (e: MouseEvent) => {
      if (railRef.current && !railRef.current.contains(e.target as Node)) setDrawerOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handlePointer);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handlePointer);
    };
  }, [drawerOpen, railPinned]);

  const toggleExpand = () => {
    if (railPinned) {
      setRailPinned(false);
      setDrawerOpen(false);
    } else {
      setDrawerOpen((v) => !v);
    }
  };

  return (
    <motion.nav
      ref={railRef}
      aria-label="Primary desktop navigation"
      animate={{ width: isExpanded ? 254 : 74 }}
      transition={MOTION_EASE.springGentle}
      className="hidden md:flex flex-col fixed left-4 top-4 bottom-4 z-30 rounded-[30px] liquid-glass-strong py-3.5 px-2.5 overflow-hidden select-none"
    >
      <div className="flex items-center justify-between gap-1.5 px-1 mb-3.5 min-h-[44px]">
        <button
          type="button"
          onClick={toggleExpand}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? 'Collapse navigation' : 'Expand navigation'}
          className="flex items-center gap-2.5 min-h-[42px] rounded-full hover:bg-hk-surface2/70 px-1 transition-colors"
        >
          {isExpanded ? (
            <BrandLogo size="sm" showText={true} compact={false} />
          ) : (
            <div className="w-10 h-10 rounded-2xl bg-hk-primary text-hk-primaryText inline-flex items-center justify-center shadow-hk-sm">
              <Menu className="w-5 h-5" />
            </div>
          )}
        </button>

        {isExpanded && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setRailPinned(!railPinned)}
              aria-label={railPinned ? t.nav.unpinRail : t.nav.pinRail}
              title={railPinned ? t.nav.unpinRail : t.nav.pinRail}
              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-full text-hk-muted hover:text-hk-text hover:bg-hk-surface2 transition-colors"
            >
              {railPinned ? <PinOff className="w-4 h-4 text-hk-primary" /> : <Pin className="w-4 h-4" />}
            </button>
            {!railPinned && (
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation drawer"
                className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-full text-hk-muted hover:text-hk-text hover:bg-hk-surface2 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto overflow-x-hidden space-y-1.5 pr-0.5">
        {primaryItems.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              title={item.label}
              onClick={() => {
                if (!railPinned) setDrawerOpen(false);
              }}
              className={`relative flex items-center gap-3 min-h-[44px] px-3 rounded-full text-sm border transition-colors ${
                active
                  ? 'text-hk-primaryText font-bold border-transparent'
                  : 'bg-hk-surface2/55 border-hk-border/50 text-hk-text hover:bg-hk-surface2 font-medium'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="liquid-rail-active"
                  transition={MOTION_EASE.springSnappy}
                  className="absolute inset-0 rounded-full bg-hk-primary shadow-hk-sm -z-10"
                />
              )}
              <Icon className="w-5 h-5 shrink-0" />
              {isExpanded && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}

        <div className="my-2.5 border-t border-hk-border/70" />

        {drillGroups.map((group) => {
          const GroupIcon = group.icon;
          const hasActiveChild = group.items.some((i) => i.to === location.pathname);
          const isGroupActive = activeGroup === group.id || hasActiveChild;

          return (
            <div key={group.id} className="space-y-1">
              <button
                type="button"
                title={group.label}
                onClick={() => {
                  if (!isExpanded) setDrawerOpen(true);
                  setActiveGroup((prev) => (prev === group.id ? null : group.id));
                }}
                aria-expanded={isGroupActive}
                className={`w-full flex items-center justify-between gap-2 min-h-[42px] px-3 rounded-2xl text-xs font-bold tracking-wide border transition-all duration-200 ${
                  isGroupActive
                    ? 'bg-[#382719] text-[#FAF7EF] border-[#D9AD35]/70 dark:bg-[#2C2A22] dark:text-[#F5F2EB] dark:border-[#E6B84C]/70 shadow-hk-sm'
                    : 'bg-hk-text/[0.04] dark:bg-white/[0.05] border-hk-border/45 text-hk-muted hover:text-hk-text hover:bg-hk-text/[0.08]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <GroupIcon className={`w-4 h-4 shrink-0 ${isGroupActive ? 'text-[#E6B84C]' : ''}`} />
                  {isExpanded && <span className="truncate">{group.label}</span>}
                </span>
                {isExpanded && (
                  <ChevronRight className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${isGroupActive ? 'rotate-90 text-[#E6B84C]' : ''}`} />
                )}
              </button>

              {isExpanded && isGroupActive && (
                <div className="pl-2.5 space-y-1">
                  {group.items.map((sub) => {
                    const SubIcon = sub.icon;
                    const active = location.pathname === sub.to;
                    return (
                      <NavLink
                        key={sub.to}
                        to={sub.to}
                        onClick={() => {
                          if (!railPinned) setDrawerOpen(false);
                        }}
                        className={`relative flex items-center gap-3 min-h-[40px] px-3 rounded-full text-[13px] border transition-colors ${
                          active
                            ? 'text-hk-primaryText font-bold border-transparent'
                            : 'bg-hk-surface2/55 border-hk-border/45 text-hk-muted hover:text-hk-text hover:bg-hk-surface2 font-medium'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="liquid-rail-active"
                            transition={MOTION_EASE.springSnappy}
                            className="absolute inset-0 rounded-full bg-hk-primary shadow-hk-sm -z-10"
                          />
                        )}
                        <SubIcon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{sub.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </motion.nav>
  );
};

/* ================= MOBILE TILE-GRID NAVIGATION ================= */
export const MobileTileNav: React.FC = () => {
  const { t } = useTranslation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const dragControls = useDragControls();

  const dockItems = [
    { to: '/dashboard', label: t.nav.homeShort, icon: LayoutDashboard },
    { to: '/inventory', label: t.nav.stockShort, icon: Boxes },
    { to: '/pos', label: t.nav.salesShort, icon: ShoppingCart },
    { to: '/reports', label: t.nav.reportsShort, icon: BarChart3 },
  ];

  const tileItems = [
    { to: '/products', label: t.nav.products, icon: Package, banner: 'bg-[#D9AD35] text-[#1B1B1B] dark:bg-[#E6B84C] dark:text-[#1B1B1B]', tint: 'bg-[#FFF9EB] dark:bg-[#2A261D]' },
    { to: '/purchases', label: t.nav.purchases, icon: Receipt, banner: 'bg-[#39865A] text-[#FFFDF8] dark:bg-[#6AD091] dark:text-[#1B1B1B]', tint: 'bg-[#F2F8F4] dark:bg-[#1E2B23]' },
    { to: '/expiry', label: t.nav.expiry, icon: CalendarClock, banner: 'bg-[#B94A42] text-[#FFFDF8] dark:bg-[#F27B72] dark:text-[#1B1B1B]', tint: 'bg-[#FDF2F1] dark:bg-[#2D2020]' },
    { to: '/forecasting', label: t.nav.forecasting, icon: TrendingUp, banner: 'bg-[#4D7C8A] text-[#FFFDF8] dark:bg-[#69A7BA] dark:text-[#1B1B1B]', tint: 'bg-[#F1F6F8] dark:bg-[#1F292D]' },
    { to: '/copilot', label: t.nav.copilot, icon: Bot, banner: 'bg-[#382719] text-[#FAF7EF] dark:bg-[#333333] dark:text-[#E6B84C]', tint: 'bg-[#F7F1E8] dark:bg-[#252525]' },
    { to: '/khata', label: t.nav.khata, icon: BookOpenCheck, banner: 'bg-[#C58A28] text-[#FFFDF8] dark:bg-[#F0B24F] dark:text-[#1B1B1B]', tint: 'bg-[#FCF6EA] dark:bg-[#2B251C]' },
    { to: '/distributors', label: t.nav.distributors, icon: Truck, banner: 'bg-[#6F5B97] text-[#FFFDF8] dark:bg-[#9D88C9] dark:text-[#1B1B1B]', tint: 'bg-[#F5F2FA] dark:bg-[#26212E]' },
    { to: '/branches', label: t.nav.branches, icon: Building2, banner: 'bg-[#5E7C4D] text-[#FFFDF8] dark:bg-[#82AD6C] dark:text-[#1B1B1B]', tint: 'bg-[#F3F7F0] dark:bg-[#222A1E]' },
    { to: '/settings', label: t.nav.settings, icon: Settings, banner: 'bg-[#7D6652] text-[#FFFDF8] dark:bg-[#A69B8F] dark:text-[#1B1B1B]', tint: 'bg-[#F5F0EA] dark:bg-[#282624]' },
  ];

  const isSecondaryActive = tileItems.some((item) => item.to === location.pathname);

  useEffect(() => {
    setPendingPath(null);
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreOpen]);

  const handleTileTap = (to: string) => {
    setPendingPath(to);
    navigate(to);
    window.setTimeout(() => {
      setMoreOpen(false);
      setPendingPath(null);
    }, 120);
  };

  return (
    <>
      <nav
        aria-label="Mobile primary navigation"
        className="md:hidden fixed bottom-3 left-3 right-3 z-40 rounded-full liquid-glass-strong px-2 py-1.5 flex items-center justify-around"
      >
        {dockItems.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to && !moreOpen;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMoreOpen(false)}
              className={`relative min-w-[54px] min-h-[48px] px-2.5 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                active ? 'text-hk-primaryText font-bold' : 'text-hk-muted'
              }`}
            >
              {active && (
                <motion.span layoutId="mobile-dock-active" transition={MOTION_EASE.springSnappy} className="absolute inset-0 rounded-full bg-hk-primary -z-10" />
              )}
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          className={`min-w-[54px] min-h-[48px] px-2.5 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
            moreOpen || isSecondaryActive ? 'bg-hk-primary text-hk-primaryText font-bold' : 'text-hk-muted'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span>{t.nav.more}</span>
        </button>
      </nav>

      <AnimatePresence>
        {moreOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMoreOpen(false)} className="md:hidden fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={t.nav.more}
              initial={{ y: '100%', opacity: 0.75 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0.75 }}
              transition={MOTION_EASE.springGentle}
              drag="y"
              dragControls={dragControls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 180 }}
              dragElastic={0.18}
              onDragEnd={(_, info) => {
                if (info.offset.y > 70) setMoreOpen(false);
              }}
              className="md:hidden fixed inset-x-0 bottom-0 z-50 rounded-t-[28px] bg-hk-surface border-t border-hk-border shadow-hk-lg p-5 pb-8"
            >
              <div onPointerDown={(e) => dragControls.start(e)} className="py-2 -mt-2 mb-2 cursor-grab active:cursor-grabbing touch-none flex justify-center">
                <div className="w-11 h-1.5 rounded-full bg-hk-border" />
              </div>

              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-hk-text">{t.nav.more}</h2>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label={t.common.close}
                  className="min-w-[44px] min-h-[44px] rounded-full bg-hk-surface2 border border-hk-border inline-flex items-center justify-center text-hk-text active:scale-95 transition-transform"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <motion.div variants={tileStaggerVariants} initial="hidden" animate="visible" className="grid grid-cols-3 gap-2.5">
                {tileItems.map((tile) => {
                  const Icon = tile.icon;
                  const active = pendingPath === tile.to || (!pendingPath && location.pathname === tile.to);
                  return (
                    <motion.button
                      key={tile.to}
                      variants={tileItemVariants}
                      whileTap={{ scale: 0.95 }}
                      type="button"
                      onClick={() => handleTileTap(tile.to)}
                      className={`min-h-[90px] rounded-hk-lg border overflow-hidden flex flex-col items-stretch text-center transition-all duration-150 ${
                        active
                          ? 'bg-hk-primary text-hk-primaryText border-hk-primary font-bold shadow-hk-md ring-2 ring-hk-primary/35'
                          : `${tile.tint} border-hk-border text-hk-text active:bg-hk-primary/25 hover:border-hk-primary`
                      }`}
                    >
                      <span className={`w-full py-1 px-2 text-[10px] font-bold tracking-wide flex items-center justify-center ${active ? 'bg-[#382719] text-[#FAF7EF] dark:bg-[#1B1B1B] dark:text-[#E6B84C]' : tile.banner}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <span className="flex-1 px-2 py-2.5 flex items-center justify-center text-xs font-semibold leading-tight">
                        {tile.label}
                      </span>
                    </motion.button>
                  );
                })}
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};

/* ================= APP SHELL ================= */
export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, language, setLanguage } = useTranslation();
  const {
    owner,
    branches,
    activeBranch,
    activeBranchId,
    setActiveBranchId,
    resolvedTheme,
    setTheme,
    notifications,
    khata,
    markNotificationRead,
    removeNotification,
    restoreNotifications,
    railPinned,
    logout,
    pushToast,
  } = useApp();
  const navigate = useNavigate();

  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);

  const overdueKhata = useMemo(() => {
    return khata.filter((c) => {
      if (c.dueAmount <= 0) return false;
      const refDate = c.lastRemindedAt || c.creditDate || c.lastUpdated;
      return -daysUntil(refDate) >= 14;
    });
  }, [khata]);

  const unreadCount = notifications.filter((n) => !n.read).length + overdueKhata.length;

  const triggerElasticRefresh = async () => {
    setRefreshing(true);
    await new Promise((r) => setTimeout(r, 620));
    setRefreshing(false);
    setPullY(0);
    pushToast({
      tone: 'success',
      title: language === 'bn' ? 'তথ্য হালনাগাদ হয়েছে' : 'Dashboard data refreshed',
    });
  };

  return (
    <div className="min-h-dvh w-full relative overflow-x-hidden">
      <AmbientBackground />
      <a href="#main-content" className="skip-link visually-hidden">{t.common.skipToContent}</a>
      <DesktopLiquidRail />

      <div
        className={`transition-[padding] duration-300 ease-out min-h-dvh flex flex-col ${railPinned ? 'md:pl-[280px]' : 'md:pl-[104px]'} pb-24 md:pb-8`}
        onTouchStart={(e) => {
          if (window.scrollY <= 2) setTouchStartY(e.touches[0].clientY);
        }}
        onTouchMove={(e) => {
          if (touchStartY !== null && window.scrollY <= 2) {
            const delta = e.touches[0].clientY - touchStartY;
            if (delta > 0) setPullY(Math.min(72, delta * 0.45));
          }
        }}
        onTouchEnd={() => {
          if (pullY > 45) triggerElasticRefresh();
          else setPullY(0);
          setTouchStartY(null);
        }}
      >
        <AnimatePresence>
          {(pullY > 2 || refreshing) && (
            <PullToRefreshIndicator
              pullDistance={pullY}
              isRefreshing={refreshing}
              label={refreshing ? t.common.refreshing : pullY > 45 ? t.common.releaseToRefresh : t.common.pullToRefresh}
            />
          )}
        </AnimatePresence>

        <header className="sticky top-0 z-30 px-3 sm:px-6 lg:px-8 pt-3 pb-2">
          <div className="liquid-glass rounded-full px-2.5 sm:px-5 py-2 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
              <div className="hidden min-[440px]:block md:hidden shrink-0">
                <BrandLogo size="sm" showText={false} />
              </div>

              <div className="relative min-w-0 flex-1 sm:flex-initial">
                <button
                  type="button"
                  onClick={() => {
                    setBranchMenuOpen((v) => !v);
                    setNotifOpen(false);
                  }}
                  aria-expanded={branchMenuOpen}
                  className="w-full sm:w-auto max-w-full sm:max-w-[260px] min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-full bg-hk-surface2/80 border border-hk-border hover:border-hk-primary/50 text-xs sm:text-sm font-semibold text-hk-text inline-flex items-center gap-1.5"
                >
                  <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-hk-primary shrink-0" />
                  <span className="truncate">{activeBranch?.name}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-hk-muted shrink-0 ml-auto sm:ml-0" />
                </button>

                <AnimatePresence>
                  {branchMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      className="fixed sm:absolute left-3 sm:left-0 mt-2.5 w-64 rounded-hk-lg bg-hk-surface border border-hk-border shadow-hk-lg p-2 z-50"
                    >
                      <p className="text-[11px] font-bold uppercase tracking-wider text-hk-muted px-2.5 py-1">{t.common.switchBranch}</p>
                      <div className="space-y-1 mt-1">
                        {branches.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setActiveBranchId(b.id);
                              setBranchMenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 rounded-hk-sm text-xs flex flex-col transition-colors ${
                              b.id === activeBranchId ? 'bg-hk-primary text-hk-primaryText font-bold' : 'text-hk-text hover:bg-hk-surface2'
                            }`}
                          >
                            <span>{b.name}</span>
                            <span className="opacity-75 text-[11px]">{b.area}, {b.district}</span>
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={triggerElasticRefresh}
                aria-label={t.common.refresh}
                className="hidden sm:inline-flex shrink-0 min-w-[40px] min-h-[40px] items-center justify-center rounded-full bg-hk-surface2/60 border border-hk-border/60 hover:bg-hk-surface2 text-hk-muted hover:text-hk-text transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-hk-primary' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
                className="shrink-0 min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-full bg-hk-surface2/80 border border-hk-border text-xs font-semibold text-hk-text inline-flex items-center gap-1 hover:border-hk-primary/50 transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-hk-primary shrink-0" />
                <span>{language === 'bn' ? 'EN' : 'বাং'}</span>
              </button>

              <button
                type="button"
                onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                aria-label="Toggle theme"
                className="shrink-0 min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-full bg-hk-surface2/80 border border-hk-border text-hk-text hover:border-hk-primary/50 transition-colors"
              >
                {resolvedTheme === 'dark' ? <Sun className="w-4 h-4 text-hk-primary" /> : <Moon className="w-4 h-4" />}
              </button>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setBranchMenuOpen(false);
                  }}
                  aria-label="Notifications"
                  className="relative min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] px-2 inline-flex items-center justify-center gap-1 rounded-full bg-hk-surface2/80 border border-hk-border text-hk-text hover:border-hk-primary/50 transition-colors"
                >
                  <Bell className="w-4 h-4 shrink-0" />
                  {unreadCount > 0 && (
                    <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-hk-danger text-[#FFFDF8] text-[10px] font-bold inline-flex items-center justify-center font-latin leading-none">
                      {unreadCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {notifOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      className="absolute right-0 mt-2.5 w-80 sm:w-96 max-w-[92vw] rounded-hk-lg bg-hk-surface border border-hk-border shadow-hk-lg p-3.5 z-50 space-y-2.5"
                    >
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold text-hk-text">{language === 'bn' ? 'সতর্কতা ও বিজ্ঞপ্তি' : 'Alerts & Updates'}</span>
                        <span className="text-[11px] text-hk-muted">{language === 'bn' ? 'বামে স্লাইড করে মুছুন' : 'Swipe left to dismiss'}</span>
                      </div>

                      {overdueKhata.length > 0 && (
                        <div className="space-y-1.5">
                          {overdueKhata.map((c) => (
                            <div key={`due-${c.id}`} className="p-2.5 rounded-hk-sm bg-hk-danger-soft border border-hk-danger/40 text-xs space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-hk-danger flex items-center gap-1.5">
                                  <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                                  <span>{language === 'bn' ? `১৪+ দিন বাকি: ${c.name}` : `14+ Days Overdue: ${c.name}`}</span>
                                </span>
                                <span className="font-bold text-hk-text">{formatBDT(c.dueAmount, language, 0)}</span>
                              </div>
                              <p className="text-hk-text/90">
                                {language === 'bn' ? 'টাকা পরিশোধের কথা মনে করিয়ে দিতে ক্রেতাকে কল করুন।' : 'Please call the customer to remind them about payment.'}
                              </p>
                              <div className="flex items-center gap-2">
                                <a href={`tel:${c.phone}`} className="px-2.5 py-1 rounded-full bg-hk-danger text-[#FFFDF8] font-semibold inline-flex items-center gap-1">
                                  <PhoneCall className="w-3 h-3" />
                                  <span>{language === 'bn' ? 'কল করুন' : 'Call'}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNotifOpen(false);
                                    navigate('/khata');
                                  }}
                                  className="px-2.5 py-1 rounded-full bg-hk-surface border border-hk-border text-hk-text font-semibold"
                                >
                                  {t.nav.khata}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {notifications.length === 0 && overdueKhata.length === 0 ? (
                        <p className="text-xs text-hk-muted py-4 text-center">{t.common.noData}</p>
                      ) : (
                        <div className="space-y-1.5 max-h-72 overflow-y-auto">
                          {notifications.map((n) => (
                            <SwipeableRow
                              key={n.id}
                              deleteLabel={t.common.delete}
                              onDelete={() => {
                                const snapshot = [...notifications];
                                removeNotification(n.id);
                                pushToast({
                                  tone: 'info',
                                  title: language === 'bn' ? 'বিজ্ঞপ্তি সরানো হয়েছে' : 'Notification dismissed',
                                  undoLabel: t.common.undo,
                                  onUndo: () => restoreNotifications(snapshot),
                                });
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => markNotificationRead(n.id)}
                                className={`w-full text-left p-2.5 rounded-hk-sm border text-xs ${
                                  n.read ? 'bg-hk-surface2/35 border-hk-border/50 text-hk-muted' : 'bg-hk-primary-soft/50 border-hk-primary/35 text-hk-text'
                                }`}
                              >
                                <p className="font-bold">{language === 'bn' ? n.titleBn : n.titleEn}</p>
                                <p className="mt-0.5 opacity-85">{language === 'bn' ? n.bodyBn : n.bodyEn}</p>
                              </button>
                            </SwipeableRow>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {owner && (
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/auth', { replace: true });
                  }}
                  title={language === 'bn' ? 'লগআউট' : 'Logout'}
                  aria-label="Logout"
                  className="shrink-0 min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-full bg-hk-surface2/80 border border-hk-border text-hk-muted hover:text-hk-danger transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 sm:px-6 lg:px-8 pt-3">
          {children}
        </main>
      </div>

      <MobileTileNav />
    </div>
  );
};
