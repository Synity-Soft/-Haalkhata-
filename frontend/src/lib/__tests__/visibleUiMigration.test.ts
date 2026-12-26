import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const frontendRoot = path.resolve(__dirname, '../../..')

const readSrc = (relPath: string) =>
  fs.readFileSync(path.join(frontendRoot, relPath), 'utf8')

const MIGRATED_FILES = [
  'src/pages/Dashboard.tsx',
  'src/pages/Inventory.tsx',
  'src/components/sales/QuickSaleModal.tsx',
  'src/pages/Reports.tsx',
  'src/components/onboarding/QuickTour.tsx',
]

describe('Visible UI Migration — Production Integrity & Theme Guards', () => {
  it('never imports demo AppContext, mockServices, or demo localStorage keys in migrated screens', () => {
    for (const rel of MIGRATED_FILES) {
      const content = readSrc(rel)
      expect(content).not.toMatch(/from\s+['"][^'"]*AppContext['"]/)
      expect(content).not.toMatch(/from\s+['"][^'"]*mockServices['"]/)
      expect(content).not.toContain('haalkhata_demo_')
    }
  })

  it('preserves authoritative backend APIs, offline Dexie hooks, and 401 session invalidation', () => {
    const dashboard = readSrc('src/pages/Dashboard.tsx')
    expect(dashboard).toContain('api.dashboardSummary')
    expect(dashboard).toContain('api.salesTrend')
    expect(dashboard).toContain('api.outletInventory')
    expect(dashboard).toContain('api.reorderRecommendations')
    expect(dashboard).toContain('invalidateSession')
    expect(dashboard).toContain('useProducts')
    expect(dashboard).toContain('useSales')
    expect(dashboard).toContain('QuickSaleModal')
    expect(dashboard).toContain('VoiceBookkeepingModal')

    const inventory = readSrc('src/pages/Inventory.tsx')
    expect(inventory).toContain('api.outletInventory')
    expect(inventory).toContain('api.createProduct')
    expect(inventory).toContain('api.updateProduct')
    expect(inventory).toContain('api.createBatch')
    expect(inventory).toContain('invalidateSession')
    expect(inventory).toContain('haalkhata:data-updated')
    expect(inventory).toContain('addProduct')
    expect(inventory).toContain('addBatch')

    const pos = readSrc('src/components/sales/QuickSaleModal.tsx')
    expect(pos).toContain('api.createSale')
    expect(pos).toContain('invalidateSession')
    expect(pos).toContain('idempotencyKey')
    expect(pos).toContain('haalkhata:data-updated')
    expect(pos).toContain('addSale')
    expect(pos).toContain('matchMedia')
    expect(pos).toContain('w-12 h-12')

    const reports = readSrc('src/pages/Reports.tsx')
    expect(reports).toContain('api.salesTrend')
    expect(reports).toContain('api.outletInventory')
    expect(reports).toContain('api.expiryBatches')
    expect(reports).toContain('invalidateSession')
    expect(reports).toContain('calcExpiryStats')

    const purchase = readSrc('src/pages/Purchase.tsx')
    expect(purchase).toContain('invalidateSession')
  })

  it('eliminates bare hardcoded light surfaces and unreadable dark-mode yellow badge pairs', () => {
    const ui = readSrc('src/components/ui.tsx')
    expect(ui).toContain("default: 'bg-brand-yellow text-[#493522]'")

    const motion = readSrc('src/components/motion.tsx')
    expect(motion).not.toMatch(/bg-white\b/)

    const quickTour = readSrc('src/components/onboarding/QuickTour.tsx')
    expect(quickTour).not.toContain('#FFFDF5')
    expect(quickTour).toContain('bg-hk-surface')
    expect(quickTour).toContain('text-hk-text')

    const pos = readSrc('src/components/sales/QuickSaleModal.tsx')
    expect(pos).not.toMatch(/\bbg-white\b/)
    expect(pos).not.toContain('#FFFDF5')

    const dashboard = readSrc('src/pages/Dashboard.tsx')
    expect(dashboard).not.toMatch(/\bbg-white\b/)
    expect(dashboard).toContain('bg-hk-surface')
    expect(dashboard).toContain('var(--surface)')

    const settings = readSrc('src/pages/Settings.tsx')
    expect(settings).toContain('sm:col-span-2')
    expect(settings).toContain('hover:bg-hk-surface2')
    expect(settings).not.toContain('hover:bg-hk-surfaceElevated')
    expect(settings).not.toContain('bg-white border border-[#F0D080]/60 text-brand-brown')

    const assistant = readSrc('src/pages/Assistant.tsx')
    expect(assistant).toContain('100dvh')
    expect(assistant).toContain('bg-hk-primary text-hk-primaryText')

    const onboardingExisting = readSrc('src/pages/OnboardingExisting.tsx')
    expect(onboardingExisting).toContain('bg-hk-primary text-hk-primaryText')

    const purchase = readSrc('src/pages/Purchase.tsx')
    expect(purchase).toContain('bg-brand-yellow text-[#493522]')

    const credit = readSrc('src/pages/Credit.tsx')
    expect(credit).toContain('bg-brand-yellow text-[#493522]')
  })
})
