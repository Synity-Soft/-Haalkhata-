import { describe, it, expect } from 'vitest'
import {
  DHAKA_PILOT_ZONES,
  BENCHMARK_AREA_TYPES,
  BUSINESS_SIZES,
} from '@/lib/locations'
import { getOnboardingRouteForUser } from '@/context/AuthContext'

describe('Phase 3 Step 1: Dhaka Pilot Zones & Two-Journey Routing', () => {
  it('defines all 8 Dhaka Pilot Zones cleanly', () => {
    expect(DHAKA_PILOT_ZONES).toHaveLength(8)
    expect(DHAKA_PILOT_ZONES.map((z) => z.zone_id)).toEqual([
      'DHA-01',
      'DHA-02',
      'DHA-03',
      'DHA-04',
      'DHA-05',
      'DHA-06',
      'DHA-07',
      'DHA-08',
    ])
  })

  it('keeps the 9 area_type options separate from geographic Dhaka zones', () => {
    expect(BENCHMARK_AREA_TYPES).toHaveLength(9)
    expect(BUSINESS_SIZES).toHaveLength(5)
    const zoneIds = new Set(DHAKA_PILOT_ZONES.map((z) => z.zone_id))
    for (const a of BENCHMARK_AREA_TYPES) {
      expect(zoneIds.has(a.value)).toBe(false)
    }
  })

  it('routes existing, new, and legacy users to the right onboarding target', () => {
    expect(
      getOnboardingRouteForUser({
        id: '1',
        username: 'u_new',
        shopkeeper_type: 'new',
        onboarding_status: 'pending_starter_kit',
        onboarding_completed: false,
      })
    ).toBe('/onboarding/starter')

    expect(
      getOnboardingRouteForUser({
        id: '2',
        username: 'u_exist',
        shopkeeper_type: 'existing',
        onboarding_status: 'pending_existing_stock',
        onboarding_completed: false,
      })
    ).toBe('/onboarding/existing')

    expect(
      getOnboardingRouteForUser({
        id: '3',
        username: 'owner',
        shopkeeper_type: 'existing',
        onboarding_status: 'completed',
        onboarding_completed: true,
      })
    ).toBe('/')
  })
})
