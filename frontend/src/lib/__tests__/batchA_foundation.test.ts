import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  THEME_STORAGE_KEY,
  resolveEffectiveTheme,
  applyThemeToDocument,
  ThemeProvider,
  useTheme,
} from '@/providers/ThemeProvider'
import {
  MOTION_TIMING,
  MOTION_EASE,
  tileStaggerVariants,
  tileItemVariants,
  shouldAnimateMotion,
} from '@/lib/motionPresets'
import * as UI from '@/components/ui'
import * as Motion from '@/components/motion'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const frontendRoot = path.resolve(__dirname, '../../..')

function createMockRootElement() {
  const classes = new Set<string>()
  const attrs = new Map<string, string>()
  const styleObj: { colorScheme?: string } = {}
  return {
    classes,
    attrs,
    style: styleObj,
    classList: {
      toggle(token: string, force?: boolean) {
        if (force === undefined) {
          if (classes.has(token)) {
            classes.delete(token)
            return false
          }
          classes.add(token)
          return true
        }
        if (force) classes.add(token)
        else classes.delete(token)
        return force
      },
    },
    setAttribute(name: string, value: string) {
      attrs.set(name, value)
    },
  }
}

describe('Batch A Foundation — Theme Synchronization & Storage Preservation', () => {
  it('preserves hb-theme storage key and resolves light/dark/system modes accurately', () => {
    expect(THEME_STORAGE_KEY).toBe('hb-theme')
    expect(resolveEffectiveTheme('dark', false)).toBe('dark')
    expect(resolveEffectiveTheme('light', true)).toBe('light')
    expect(resolveEffectiveTheme('system', true)).toBe('dark')
    expect(resolveEffectiveTheme('system', false)).toBe('light')
    expect(typeof ThemeProvider).toBe('function')
    expect(typeof useTheme).toBe('function')
  })

  it('synchronizes .dark class, data-theme attribute, and colorScheme atomically', () => {
    const mockRoot = createMockRootElement()
    applyThemeToDocument('dark', mockRoot as unknown as HTMLElement)
    expect(mockRoot.classes.has('dark')).toBe(true)
    expect(mockRoot.attrs.get('data-theme')).toBe('dark')
    expect(mockRoot.style.colorScheme).toBe('dark')

    applyThemeToDocument('light', mockRoot as unknown as HTMLElement)
    expect(mockRoot.classes.has('dark')).toBe(false)
    expect(mockRoot.attrs.get('data-theme')).toBe('light')
    expect(mockRoot.style.colorScheme).toBe('light')
  })
})

describe('Batch A Foundation — Reduced Motion & Performance Tier Gating', () => {
  it('gates animation cleanly on low tier, disabled animation pref, or OS reduced motion', () => {
    expect(shouldAnimateMotion(true, 'high', false)).toBe(true)
    expect(shouldAnimateMotion(true, 'medium', false)).toBe(true)
    expect(shouldAnimateMotion(true, 'high', null)).toBe(true)
    expect(shouldAnimateMotion(true, 'low', false)).toBe(false)
    expect(shouldAnimateMotion(false, 'high', false)).toBe(false)
    expect(shouldAnimateMotion(true, 'high', true)).toBe(false)
  })

  it('exposes consistent motion presets and variants', () => {
    expect(MOTION_TIMING.micro).toBe(0.15)
    expect(MOTION_TIMING.standard).toBe(0.24)
    expect(MOTION_EASE.springGentle).toMatchObject({ type: 'spring' })
    expect(tileStaggerVariants).toHaveProperty('visible')
    expect(tileItemVariants).toHaveProperty('visible')
  })
})

describe('Batch A Foundation — Backward-Compatible UI & Motion Exports', () => {
  it('preserves all existing ui.tsx exports and adds new Batch A primitives', () => {
    const requiredLegacy = [
      'Badge',
      'Button',
      'Card',
      'DemoBadge',
      'EmptyState',
      'Modal',
      'ProductIcon',
      'SoftIcon',
    ]
    const requiredBatchA = [
      'Spinner',
      'TypingDots',
      'ProgressBar',
      'SkeletonBlock',
      'DashboardSkeleton',
      'AIShimmerCard',
      'MetricProgressRing',
      'PullToRefreshIndicator',
      'MorphingLoader',
      'BrandLogo',
      'AmbientBackground',
      'InputField',
      'ModalDialog',
      'SwipeableRow',
      'ToastNoticeContainer',
    ]

    for (const key of [...requiredLegacy, ...requiredBatchA]) {
      expect(UI).toHaveProperty(key)
    }
  })

  it('preserves all existing motion.tsx exports and adds CountUp/WordStreamText', () => {
    const requiredMotion = [
      'PageTransition',
      'AnimatedNumber',
      'ProgressRing',
      'StockBar',
      'StaggerContainer',
      'Stagger',
      'StaggerItem',
      'triggerHaptic',
      'notifySave',
      'showSaveToast',
      'SaveToaster',
      'Sparkline',
      'SpringTabs',
      'ShelfBackground',
      'TimeScene',
      'CrateAnimation',
      'SwipeRow',
      'TruckRoad',
      'CoinDrop',
      'CheckDraw',
      'HourglassBadge',
      'SyncIcon',
      'ThinkingDots',
      'CountUp',
      'WordStreamText',
      'MOTION_TIMING',
      'MOTION_EASE',
    ]

    for (const key of requiredMotion) {
      expect(Motion).toHaveProperty(key)
    }
  })
})

describe('Batch A Foundation — No Demo Leakage & Config Compatibility', () => {
  const auditedRelativePaths = [
    'index.html',
    'tailwind.config.js',
    'src/index.css',
    'src/providers/ThemeProvider.tsx',
    'src/lib/motionPresets.ts',
    'src/components/ui.tsx',
    'src/components/motion.tsx',
  ]

  it('contains zero imports or references to demo stores, mock services, or demo localStorage', () => {
    for (const rel of auditedRelativePaths) {
      const content = fs.readFileSync(path.join(frontendRoot, rel), 'utf8')
      expect(content).not.toContain('@/store/AppContext')
      expect(content).not.toContain('@/services/mockServices')
      expect(content).not.toContain('haalkhata_demo_')
      expect(content).not.toContain('haalkhata_theme')
      expect(content).not.toContain('leaflet/dist/leaflet.css')
    }
  })

  it('keeps production entrypoint, favicon, dual dark selectors, and legacy CSS tokens intact', () => {
    const html = fs.readFileSync(path.join(frontendRoot, 'index.html'), 'utf8')
    expect(html).toContain('/logo.png')
    expect(html).toContain('/src/main.tsx')
    expect(html).toContain("localStorage.getItem('hb-theme')")
    expect(html).toContain('Hind+Siliguri')
    expect(html).toContain('Plus+Jakarta+Sans')

    const tailwindCfg = fs.readFileSync(path.join(frontendRoot, 'tailwind.config.js'), 'utf8')
    expect(tailwindCfg).toContain("darkMode: ['class', '[data-theme=\"dark\"]']")
    expect(tailwindCfg).toContain("xs: '360px'")
    expect(tailwindCfg).toContain('hk:')

    const css = fs.readFileSync(path.join(frontendRoot, 'src/index.css'), 'utf8')
    expect(css).toContain("--color-background: #FAF6E9")
    expect(css).toContain(".dark,\n  [data-theme='dark']")
    expect(css).toContain('.liquid-glass')
    expect(css).toContain('.recharts-default-tooltip')
    expect(css).toContain('.card')
    expect(css).toContain('.btn-primary')
    expect(css).toContain('prefers-reduced-motion: reduce')
  })

  it('enforces instant reduced-motion Modal transitions and >=48px touch targets on interactive icon buttons', () => {
    const uiSrc = fs.readFileSync(path.join(frontendRoot, 'src/components/ui.tsx'), 'utf8')

    // Modal overlay and content disable opacity durations when !isAnimated
    expect(uiSrc).toContain("transition={isAnimated ? { duration: 0.2 } : { duration: 0 }}")
    expect(uiSrc).toContain(
      "transition={isAnimated ? { duration: 0.25, ease: [0.22, 1, 0.36, 1] } : { duration: 0 }}"
    )
    expect(uiSrc).toContain("initial={isAnimated ? 'hidden' : false}")

    // InputField password toggle, ModalDialog close, and ToastNoticeContainer dismiss use >=48px touch targets
    expect(uiSrc).not.toContain('min-w-[38px] min-h-[38px]')
    expect(uiSrc).not.toContain('min-w-[40px] min-h-[40px]')
    expect(uiSrc).toContain('aria-label={showPassword ? \'Hide password\' : \'Show password\'}\n              className="absolute right-0.5 min-w-[48px] min-h-[48px]')
    expect(uiSrc).toContain('aria-label="Close"\n            className="min-w-[48px] min-h-[48px]')
    expect(uiSrc).toContain('aria-label="Dismiss notification"\n              className="min-w-[48px] min-h-[48px]')
  })
})
