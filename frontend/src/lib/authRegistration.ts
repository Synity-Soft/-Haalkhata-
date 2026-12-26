import { DHAKA_PILOT_ZONES } from '@/lib/locations'

export const BD_DISTRICTS = [
  'Dhaka',
  'Chattogram',
  'Rajshahi',
  'Khulna',
  'Sylhet',
  'Barishal',
  'Rangpur',
  'Mymensingh',
  'Cumilla',
  'Gazipur',
  'Narayanganj',
  'Bogura',
  'Dinajpur',
  'Jashore',
  "Cox's Bazar",
  'Tangail',
] as const

export interface GeoPoint {
  lat: number
  lng: number
}

export const DISTRICT_CENTROIDS: Record<string, GeoPoint> = {
  Dhaka: { lat: 23.8103, lng: 90.4125 },
  Chattogram: { lat: 22.3569, lng: 91.7832 },
  Rajshahi: { lat: 24.3745, lng: 88.6042 },
  Khulna: { lat: 22.8456, lng: 89.5403 },
  Sylhet: { lat: 24.8949, lng: 91.8687 },
  Barishal: { lat: 22.701, lng: 90.3535 },
  Rangpur: { lat: 25.7439, lng: 89.2752 },
  Mymensingh: { lat: 24.7471, lng: 90.4203 },
  Cumilla: { lat: 23.4607, lng: 91.1809 },
  Gazipur: { lat: 23.9999, lng: 90.4203 },
  Narayanganj: { lat: 23.6238, lng: 90.5 },
  Bogura: { lat: 24.8465, lng: 89.3773 },
  Dinajpur: { lat: 25.6279, lng: 88.6332 },
  Jashore: { lat: 23.1634, lng: 89.2182 },
  "Cox's Bazar": { lat: 21.4272, lng: 92.0058 },
  Tangail: { lat: 24.2513, lng: 89.9167 },
}

export const DHAKA_ZONE_CENTROIDS: Record<string, GeoPoint> = {
  'DHA-01': { lat: 23.7461, lng: 90.3742 }, // Central Dhaka (Dhanmondi / Kalabagan / New Market)
  'DHA-02': { lat: 23.8759, lng: 90.3795 }, // North Dhaka (Uttara / Airport / Khilkhet)
  'DHA-03': { lat: 23.7925, lng: 90.4078 }, // Gulshan Zone
  'DHA-04': { lat: 23.8069, lng: 90.3687 }, // Mirpur Zone
  'DHA-05': { lat: 23.7197, lng: 90.3976 }, // Old Dhaka
  'DHA-06': { lat: 23.7662, lng: 90.3589 }, // Mohammadpur Zone
  'DHA-07': { lat: 23.7778, lng: 90.4267 }, // East Dhaka
  'DHA-08': { lat: 23.7104, lng: 90.4349 }, // South-East Dhaka
}

function randomFourDigits(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1)
    crypto.getRandomValues(arr)
    return String(1000 + (arr[0] % 9000))
  }
  return String(1000 + (Date.now() % 9000))
}

/**
 * Generates an editable, backend-compatible User ID (`User.username`, min 3 chars, lowercase ASCII).
 * Falls back cleanly to a readable `shop_` / `hk_` prefix when names are written only in Bangla script.
 */
export function suggestUserId(fullName: string, shopName?: string): string {
  const combined = `${fullName || ''} ${shopName || ''}`.trim().toLowerCase()
  const asciiParts = combined
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .split('_')
    .filter(Boolean)

  const base = (asciiParts[0] || 'shop').slice(0, 10)
  const cleanBase = base.length >= 2 ? base : 'shop'
  return `${cleanBase}_${randomFourDigits()}`
}

export function sanitizeUserId(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_')
}

export interface PasswordRuleResult {
  key: 'minLength' | 'uppercase' | 'lowercase' | 'digit' | 'special'
  ok: boolean
  required: boolean
}

export interface PasswordStrengthResult {
  score: number
  maxScore: 5
  level: 'weak' | 'fair' | 'good' | 'strong'
  meetsMinimumPolicy: boolean
  rules: PasswordRuleResult[]
}

/**
 * Evaluates password strength for new account registration only.
 * Existing user login intentionally stays permissive for backward compatibility.
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const minLength = password.length >= 8
  const uppercase = /[A-Z]/.test(password)
  const lowercase = /[a-z]/.test(password)
  const digit = /[0-9]/.test(password)
  const special = /[^A-Za-z0-9\s]/.test(password)

  const rules: PasswordRuleResult[] = [
    { key: 'minLength', ok: minLength, required: true },
    { key: 'uppercase', ok: uppercase, required: true },
    { key: 'lowercase', ok: lowercase, required: true },
    { key: 'digit', ok: digit, required: true },
    { key: 'special', ok: special, required: false },
  ]

  const score = rules.filter((r) => r.ok).length
  const meetsMinimumPolicy = minLength && uppercase && lowercase && digit

  let level: PasswordStrengthResult['level'] = 'weak'
  if (score >= 5 && meetsMinimumPolicy) {
    level = 'strong'
  } else if (score >= 4 && meetsMinimumPolicy) {
    level = 'good'
  } else if (score >= 2) {
    level = 'fair'
  }

  return {
    score,
    maxScore: 5,
    level,
    meetsMinimumPolicy,
    rules,
  }
}

export function isDuplicateUsernameError(message?: string | null): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  return (
    lower.includes('already taken') ||
    lower.includes('already exists') ||
    lower.includes('duplicate') ||
    lower.includes('ইতিমধ্যে')
  )
}

function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng
  return 6371 * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)))
}

export interface InferredLocation {
  district: string
  zoneId: string
  area: string
  isDhakaMetro: boolean
}

/**
 * Infers nearest Bangladesh district and canonical Dhaka Pilot Zone + Area
 * from geographic coordinates without external geocoding network dependencies.
 */
export function inferLocationFromCoordinates(lat: number, lng: number): InferredLocation {
  const point: GeoPoint = { lat, lng }

  // Find nearest Dhaka zone first
  let bestZoneId = DHAKA_PILOT_ZONES[0].zone_id
  let bestZoneDist = Infinity
  for (const z of DHAKA_PILOT_ZONES) {
    const centroid = DHAKA_ZONE_CENTROIDS[z.zone_id]
    if (!centroid) continue
    const dist = haversineKm(point, centroid)
    if (dist < bestZoneDist) {
      bestZoneDist = dist
      bestZoneId = z.zone_id
    }
  }

  // Within ~18 km of a Dhaka pilot zone centroid -> match Dhaka Metro + Pilot Zone
  if (bestZoneDist <= 18) {
    const zone = DHAKA_PILOT_ZONES.find((z) => z.zone_id === bestZoneId) || DHAKA_PILOT_ZONES[0]
    return {
      district: 'Dhaka',
      zoneId: zone.zone_id,
      area: zone.included_areas[0],
      isDhakaMetro: true,
    }
  }

  // Otherwise choose nearest Bangladesh district centroid
  let bestDistrict = 'Dhaka'
  let bestDistrictDist = Infinity
  for (const [district, centroid] of Object.entries(DISTRICT_CENTROIDS)) {
    const dist = haversineKm(point, centroid)
    if (dist < bestDistrictDist) {
      bestDistrictDist = dist
      bestDistrict = district
    }
  }

  const fallbackZone = DHAKA_PILOT_ZONES.find((z) => z.zone_id === bestZoneId) || DHAKA_PILOT_ZONES[0]
  return {
    district: bestDistrict,
    zoneId: fallbackZone.zone_id,
    area: bestDistrict === 'Dhaka' ? fallbackZone.included_areas[0] : bestDistrict,
    isDhakaMetro: bestDistrict === 'Dhaka',
  }
}

export function composeAddressLine(
  roadOrMarket: string,
  area: string,
  district: string
): string {
  const parts = [roadOrMarket.trim(), area.trim(), district.trim()].filter(Boolean)
  const deduped: string[] = []
  for (const p of parts) {
    if (!deduped.some((existing) => existing.toLowerCase() === p.toLowerCase())) {
      deduped.push(p)
    }
  }
  return deduped.join(', ')
}
