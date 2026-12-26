import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  composeAddressLine,
  evaluatePasswordStrength,
  inferLocationFromCoordinates,
  isDuplicateUsernameError,
  sanitizeUserId,
  suggestUserId,
} from '@/lib/authRegistration'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const frontendRoot = path.resolve(__dirname, '../../..')

const readSrc = (relPath: string) =>
  fs.readFileSync(path.join(frontendRoot, relPath), 'utf8')

describe('Phase 2 Auth, Smart User ID, Location & Password Strength', () => {
  it('generates readable, backend-compatible User IDs (>= 3 chars lowercase ASCII) even from Bangla input', () => {
    const englishId = suggestUserId('Rahim Ahmed', 'Haalkhata Mart')
    expect(englishId).toMatch(/^[a-z0-9_]+$/)
    expect(englishId.length).toBeGreaterThanOrEqual(7)
    expect(englishId.startsWith('rahim_')).toBe(true)

    const banglaOnlyId = suggestUserId('রহিম আহমেদ', 'হালখাতা স্টোর')
    expect(banglaOnlyId).toMatch(/^shop_\d{4}$/)
    expect(banglaOnlyId.length).toBeGreaterThanOrEqual(3)

    expect(sanitizeUserId('  Rahim Shop 01 ')).toBe('rahim_shop_01')
  })

  it('evaluates password guidance rules and enforces strong registration policy without affecting login', () => {
    const weak = evaluatePasswordStrength('abc')
    expect(weak.meetsMinimumPolicy).toBe(false)
    expect(weak.level).toBe('weak')

    const missingDigitAndUpper = evaluatePasswordStrength('abcdefgh')
    expect(missingDigitAndUpper.meetsMinimumPolicy).toBe(false)

    const good = evaluatePasswordStrength('Haalkhata1')
    expect(good.meetsMinimumPolicy).toBe(true)
    expect(good.level).toBe('good')

    const strong = evaluatePasswordStrength('Haalkhata@2026')
    expect(strong.meetsMinimumPolicy).toBe(true)
    expect(strong.score).toBe(5)
    expect(strong.level).toBe('strong')
  })

  it('detects backend duplicate username collisions accurately', () => {
    expect(isDuplicateUsernameError('Username already taken. Please choose another username.')).toBe(true)
    expect(isDuplicateUsernameError('User already exists')).toBe(true)
    expect(isDuplicateUsernameError('Invalid request')).toBe(false)
  })

  it('infers canonical Dhaka Pilot Zones (DHA-01..DHA-08) and outside-Dhaka districts from coordinates', () => {
    // Dhanmondi -> DHA-01
    const dhanmondi = inferLocationFromCoordinates(23.7461, 90.3742)
    expect(dhanmondi.isDhakaMetro).toBe(true)
    expect(dhanmondi.district).toBe('Dhaka')
    expect(dhanmondi.zoneId).toBe('DHA-01')
    expect(dhanmondi.area).toBe('Dhanmondi')

    // Uttara -> DHA-02
    const uttara = inferLocationFromCoordinates(23.8759, 90.3795)
    expect(uttara.isDhakaMetro).toBe(true)
    expect(uttara.zoneId).toBe('DHA-02')

    // Chattogram -> Outside Dhaka
    const chattogram = inferLocationFromCoordinates(22.3569, 91.7832)
    expect(chattogram.isDhakaMetro).toBe(false)
    expect(chattogram.district).toBe('Chattogram')

    expect(composeAddressLine('Road 9/A', 'Dhanmondi', 'Dhaka')).toBe('Road 9/A, Dhanmondi, Dhaka')
    expect(composeAddressLine('', 'Dhanmondi', 'Dhaka')).toBe('Dhanmondi, Dhaka')
  })

  it('preserves Auth production contracts, zero demo leaks, permissive login, and real Leaflet/GPS integration', () => {
    const auth = readSrc('src/pages/Auth.tsx')
    expect(auth).not.toMatch(/from\s+['"][^'"]*AppContext['"]/)
    expect(auth).not.toMatch(/from\s+['"][^'"]*mockServices['"]/)
    expect(auth).not.toContain('haalkhata_demo_')
    // Login stays permissive for legacy passwords (`owner` / `password123`)
    expect(auth).toContain('handleLogin')
    expect(auth).toContain('login(userId, password)')
    // Register preserves backend fields including initial_budget_bdt and Dhaka zone handling
    expect(auth).toContain('initial_budget_bdt')
    expect(auth).toContain('ShopLocationPicker')
    expect(auth).toContain('evaluatePasswordStrength')
    expect(auth).toContain('suggestUserId')
    expect(auth).toContain('isDuplicateUsernameError')
    expect(auth).toContain('min-h-[44px]')

    const authCtx = readSrc('src/context/AuthContext.tsx')
    expect(authCtx).toContain('isDhakaBranch')
    expect(authCtx).toContain("isDhakaBranch ? (b.zone_id ?? data.zone_id) : ''")

    const picker = readSrc('src/components/auth/ShopLocationPicker.tsx')
    expect(picker).toContain('navigator.geolocation')
    expect(picker).toContain('PERMISSION_DENIED')
    expect(picker).toContain("import('leaflet')")
    expect(picker).toContain('leaflet/dist/leaflet.css')
    expect(picker).not.toContain('mockServices')
  })
})
