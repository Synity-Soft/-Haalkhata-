import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ALL_PRODUCTION_ROUTE_PATHS,
  DESKTOP_CORE_ITEMS,
  DESKTOP_DRILL_GROUPS,
  MOBILE_DOCK_ITEMS,
  MOBILE_MORE_TILES,
  PRIMARY_MODULE_NAV_ITEMS,
} from '@/components/layout/navConfig'
import { bn } from '@/i18n/bn'
import { en } from '@/i18n/en'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const frontendRoot = path.resolve(__dirname, '../../..')

const EXPECTED_MODULE_PATHS = [
  '/',
  '/inventory',
  '/purchase',
  '/expiry',
  '/discounts',
  '/network',
  '/credit',
  '/assistant',
  '/reports',
  '/festivals',
  '/settings',
]

describe('Batch B Navigation — Complete Route Parity & Localization', () => {
  it('covers all 11 production modules in PRIMARY_MODULE_NAV_ITEMS with BN and EN labels', () => {
    const paths = PRIMARY_MODULE_NAV_ITEMS.map((i) => i.to)
    expect(paths).toEqual(EXPECTED_MODULE_PATHS)

    const bnNav = bn.navigation as unknown as Record<string, string>
    const enNav = en.navigation as unknown as Record<string, string>
    for (const item of PRIMARY_MODULE_NAV_ITEMS) {
      expect(item.getLabel(bnNav, 'bn').trim().length).toBeGreaterThan(0)
      expect(item.getLabel(enNav, 'en').trim().length).toBeGreaterThan(0)
    }
  })

  it('covers all 11 modules without duplicates across desktop rail core + groups', () => {
    const desktopPaths = [
      ...DESKTOP_CORE_ITEMS.map((i) => i.to),
      ...DESKTOP_DRILL_GROUPS.flatMap((g) => g.items.map((i) => i.to)),
    ]
    expect(new Set(desktopPaths).size).toBe(EXPECTED_MODULE_PATHS.length)
    for (const p of EXPECTED_MODULE_PATHS) {
      expect(desktopPaths).toContain(p)
    }
  })

  it('covers all 11 modules without duplicates across mobile dock + More tile grid', () => {
    const mobilePaths = [
      ...MOBILE_DOCK_ITEMS.map((i) => i.to),
      ...MOBILE_MORE_TILES.map((i) => i.to),
    ]
    expect(new Set(mobilePaths).size).toBe(EXPECTED_MODULE_PATHS.length)
    for (const p of EXPECTED_MODULE_PATHS) {
      expect(mobilePaths).toContain(p)
    }
  })

  it('preserves all 14 required production route paths', () => {
    expect(ALL_PRODUCTION_ROUTE_PATHS).toEqual([
      '/login',
      '/',
      '/inventory',
      '/purchase',
      '/expiry',
      '/discounts',
      '/assistant',
      '/reports',
      '/festivals',
      '/settings',
      '/credit',
      '/network',
      '/onboarding/existing',
      '/onboarding/starter',
    ])
  })
})

describe('Batch B Architecture — Route Preservation, Lazy Loading & Guards', () => {
  const appSrc = fs.readFileSync(path.join(frontendRoot, 'src/App.tsx'), 'utf8')

  it('preserves exact provider tree, AuthPage eager import, ProtectedRoute, and all 14 routes', () => {
    expect(appSrc).toContain("import AuthPage from '@/pages/Auth'")
    expect(appSrc).toContain('<ThemeProvider>')
    expect(appSrc).toContain('<LanguageProvider>')
    expect(appSrc).toContain('<AuthProvider>')
    expect(appSrc).toContain('<ShopProvider>')
    expect(appSrc).toContain('<Route element={<ProtectedRoute />}>')
    expect(appSrc).toContain('<Route element={<Layout />}>')
    expect(appSrc).toContain('path="/login"')
    expect(appSrc).toContain('path="inventory"')
    expect(appSrc).toContain('path="purchase"')
    expect(appSrc).toContain('path="expiry"')
    expect(appSrc).toContain('path="discounts"')
    expect(appSrc).toContain('path="assistant"')
    expect(appSrc).toContain('path="reports"')
    expect(appSrc).toContain('path="festivals"')
    expect(appSrc).toContain('path="settings"')
    expect(appSrc).toContain('path="credit"')
    expect(appSrc).toContain('path="network"')
    expect(appSrc).toContain('path="onboarding/existing"')
    expect(appSrc).toContain('path="onboarding/starter"')
    expect(appSrc).toContain('<Route path="*" element={<Navigate to="/" replace />} />')
    expect(appSrc).toContain("sessionMode === 'online_verified' && api.getAuthToken()")
  })

  it('lazy-loads all 13 ERP/onboarding pages with ErrorBoundary wrapping Suspense', () => {
    const lazyTargets = [
      "@/pages/Dashboard",
      "@/pages/Inventory",
      "@/pages/Purchase",
      "@/pages/Expiry",
      "@/pages/Discounts",
      "@/pages/Assistant",
      "@/pages/Reports",
      "@/pages/Festivals",
      "@/pages/Settings",
      "@/pages/Credit",
      "@/pages/ShopNetwork",
      "@/pages/OnboardingExisting",
      "@/pages/OnboardingStarter",
    ]
    for (const target of lazyTargets) {
      expect(appSrc).toContain(`lazy(() => import('${target}'))`)
    }
    const errIdx = appSrc.indexOf('<ErrorBoundary fallbackTitle={fallbackTitle}>')
    const suspIdx = appSrc.indexOf('<Suspense fallback={<RouteFallback />}>')
    expect(errIdx).toBeGreaterThan(-1)
    expect(suspIdx).toBeGreaterThan(errIdx)
  })
})

describe('Batch B Shell — Demo Isolation, Sticky Safety, A11y & Perf Gating', () => {
  const shellFiles = [
    'src/App.tsx',
    'src/components/layout/navConfig.ts',
    'src/components/layout/Layout.tsx',
    'src/components/layout/Sidebar.tsx',
    'src/components/layout/Header.tsx',
    'src/components/layout/BottomNav.tsx',
  ]

  it('contains zero imports of demo contexts, mock services, demo routes, or fake refreshes', () => {
    for (const rel of shellFiles) {
      const src = fs.readFileSync(path.join(frontendRoot, rel), 'utf8')
      expect(src).not.toContain('@/store/AppContext')
      expect(src).not.toContain('@/services/mockServices')
      expect(src).not.toContain('@/locales/i18n')
      expect(src).not.toContain('@/lib/core')
      expect(src).not.toContain('haalkhata_demo_')
      expect(src).not.toContain('triggerElasticRefresh')
      expect(src).not.toContain("to=\"/copilot\"")
      expect(src).not.toContain("to=\"/khata\"")
      expect(src).not.toContain("to=\"/pos\"")
    }
  })

  it('preserves Layout features, Starter resume link, user/shop-scoped Header, and distinct motion layoutIds', () => {
    const layoutSrc = fs.readFileSync(path.join(frontendRoot, 'src/components/layout/Layout.tsx'), 'utf8')
    expect(layoutSrc).toContain('overflow-x-clip')
    expect(layoutSrc).not.toContain('overflow-x-hidden')
    expect(layoutSrc).toContain('<AmbientBackground />')
    expect(layoutSrc).toContain('<SaveToaster />')
    expect(layoutSrc).toContain('<QuickTour />')
    expect(layoutSrc).toContain('<ProfileModal')
    expect(layoutSrc).toContain('id="main-content"')
    expect(layoutSrc).toContain('shouldShowStarterResumeLink(user)')
    expect(layoutSrc).not.toContain('Haat-Bazaar')

    const sidebarSrc = fs.readFileSync(path.join(frontendRoot, 'src/components/layout/Sidebar.tsx'), 'utf8')
    expect(sidebarSrc).toContain('shouldAnimateMotion(canAnimate, tier, reducedMotion)')
    expect(sidebarSrc).toContain('layoutId="desktop-rail-active"')
    expect(sidebarSrc).toContain('shouldShowStarterResumeLink(user)')

    const bottomNavSrc = fs.readFileSync(path.join(frontendRoot, 'src/components/layout/BottomNav.tsx'), 'utf8')
    expect(bottomNavSrc).toContain('shouldAnimateMotion(canAnimate, tier, reducedMotion)')
    expect(bottomNavSrc).toContain('layoutId="mobile-dock-active"')
    expect(bottomNavSrc).toContain('shouldShowStarterResumeLink(user)')
    expect(bottomNavSrc).toContain('window.clearTimeout(tapTimerRef.current)')

    expect(layoutSrc).toContain('-translate-x-full invisible pointer-events-none')

    const headerSrc = fs.readFileSync(path.join(frontendRoot, 'src/components/layout/Header.tsx'), 'utf8')
    expect(headerSrc).toContain("useBatches(currentShop?.id || '', user?.id)")
    expect(headerSrc).toContain("useProducts(currentShop?.id || '', user?.id)")
    expect(headerSrc).toContain("useCredits(currentShop?.id || '', user?.id)")
    expect(headerSrc).toContain("value: 'system'")
    expect(headerSrc).toContain('useShopContext()')
    expect(headerSrc).toContain('useOnlineStatus()')
    expect(headerSrc).toContain('min-w-[48px] min-h-[48px]')
  })
})
