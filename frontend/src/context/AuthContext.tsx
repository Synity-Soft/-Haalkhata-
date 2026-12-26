// Authentication context and provider for Haalkhata ERP
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import type { AuthBranch, AuthUser, SessionMode, Shop, ShopkeeperType } from '@/types'
import { db } from '@/db/schema'
import { api, ApiError, type StarterAssortmentApplyResponse } from '@/lib/api'
import { clearSyncedLocalCachesForLogout, setLastSyncAtForUser } from '@/lib/sync'
import {
  applyBackendProfileToUser,
  performApplyOnboardingSync,
  performManualOnboardingComplete,
  validateStarterApplyResponse,
} from '@/lib/starterUi'

export interface RegisterBranchInput {
  name: string
  country?: string
  district: string
  city?: string
  zone_id?: string
  area: string
  area_type?: string
  business_size?: string
  has_refrigeration?: boolean
  business_start_date?: string
}

export interface RegisterData {
  username: string
  password: string
  shopkeeper_type?: ShopkeeperType
  fullName?: string
  shopName?: string
  phone?: string
  address?: string
  country?: string
  district?: string
  city?: string
  zone_id?: string
  area?: string
  area_type?: string
  business_size?: string
  has_refrigeration?: boolean
  initial_budget_bdt?: number
  business_start_date?: string
  branches?: RegisterBranchInput[]
}

export interface UpdateProfileData {
  fullName?: string
  shopName?: string
  phone?: string
  address?: string
  district?: string
  area?: string
  password?: string
}

interface AuthContextValue {
  user: AuthUser | null
  sessionMode: SessionMode
  authNotice: string | null
  clearAuthNotice: () => void
  isAuthenticated: boolean
  isLoading: boolean
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string; user?: AuthUser }>
  register: (data: RegisterData) => Promise<{ success: boolean; error?: string; user?: AuthUser; onboardingRoute?: string }>
  updateProfile: (data: UpdateProfileData) => Promise<{ success: boolean; error?: string }>
  completeOnboarding: () => Promise<{ success: boolean; error?: string }>
  refreshProfile: () => Promise<AuthUser | null>
  syncOnboardingFromApply: (applyRes: StarterAssortmentApplyResponse) => Promise<void>
  invalidateSession: (reason?: string) => void
  logout: () => void
}

const AUTH_STORAGE_KEY = 'hb_current_user'
const CACHED_SESSIONS_KEY = 'hb_cached_sessions'

function getCachedSessions(): AuthUser[] {
  try {
    const raw = localStorage.getItem(CACHED_SESSIONS_KEY)
    return raw ? (JSON.parse(raw) as AuthUser[]) : []
  } catch {
    return []
  }
}

function upsertCachedSession(authUser: AuthUser): void {
  try {
    const existing = getCachedSessions().filter(
      (u) => u.username.toLowerCase() !== authUser.username.toLowerCase() && u.id !== authUser.id
    )
    localStorage.setItem(CACHED_SESSIONS_KEY, JSON.stringify([...existing, authUser]))
  } catch {
    // ignore
  }
}

const AuthContext = createContext<AuthContextValue | null>(null)

function mapBackendBranch(b: any): AuthBranch {
  return {
    id: b.outlet_id || b.id,
    name: b.outlet_name || b.name,
    outlet_id: b.outlet_id || b.id,
    outlet_name: b.outlet_name || b.name,
    outlet_type: b.outlet_type,
    country: b.country || 'Bangladesh',
    district: b.district || '',
    city: b.city || b.district || '',
    zone_id: b.zone_id || undefined,
    zone_name: b.zone_name || undefined,
    neighbourhood: b.neighbourhood || b.area || '',
    area: b.area || b.neighbourhood || '',
    area_type: b.area_type || undefined,
    business_size: b.business_size || undefined,
    has_refrigeration: !!b.has_refrigeration,
    initial_budget_bdt: b.initial_budget_bdt ?? null,
    business_start_date: b.business_start_date || null,
    role: b.role || 'owner',
    is_primary: !!b.is_primary,
  }
}

export function getOnboardingRouteForUser(user?: AuthUser | null): string {
  if (!user || user.onboarding_completed || user.onboarding_status === 'completed') {
    return '/'
  }
  if (user.shopkeeper_type === 'new' || user.onboarding_status === 'pending_starter_kit') {
    return '/onboarding/starter'
  }
  if (user.onboarding_status === 'pending_existing_stock') {
    return '/onboarding/existing'
  }
  return '/'
}

async function cacheBranchesToDexie(branches: AuthBranch[], phone: string, ownerName?: string) {
  if (!branches.length) return
  try {
    const branchRecords: Shop[] = branches.map((b) => ({
      id: b.outlet_id || b.id,
      name: b.outlet_name || b.name,
      nameEn: b.outlet_name || b.name,
      address: [b.area, b.district].filter(Boolean).join(', '),
      location: [b.area, b.district].filter(Boolean).join(', '),
      phone,
      areaType: 'mixed',
      area: b.area || '',
      ownerName: ownerName || 'Shop Owner',
      updatedAt: new Date().toISOString(),
      deleted: 0,
    }))
    await db.shops.clear()
    await db.shops.bulkPut(branchRecords)
  } catch (err) {
    console.warn('Could not cache branches to IndexedDB:', err)
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [sessionMode, setSessionMode] = useState<SessionMode>('unauthenticated')
  const [authNotice, setAuthNotice] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const clearAuthNotice = () => setAuthNotice(null)

  const invalidateSession = (reason?: string) => {
    api.clearAuthToken()
    localStorage.removeItem(AUTH_STORAGE_KEY)
    localStorage.removeItem('hb-selected-shop-id')
    setUser(null)
    setSessionMode('reauth_required')
    if (reason) {
      setAuthNotice(reason)
    }
  }

  // Initialize session strictly from verified JWT or explicit offline cache
  useEffect(() => {
    let cancelled = false

    async function restoreSession() {
      try {
        // Remove legacy un-scoped keys from older builds
        localStorage.removeItem('hb_registered_users')

        const savedUserRaw = localStorage.getItem(AUTH_STORAGE_KEY)
        const existingToken = api.getAuthToken()

        if (!savedUserRaw && !existingToken) {
          if (!cancelled) {
            setUser(null)
            setSessionMode('unauthenticated')
          }
          return
        }

        const parsedUser = savedUserRaw ? (JSON.parse(savedUserRaw) as AuthUser) : null
        const isBrowserOnline = typeof navigator === 'undefined' ? true : navigator.onLine

        if (!existingToken) {
          if (!isBrowserOnline && parsedUser) {
            // Legitimate offline cached access for a previously verified session
            if (!cancelled) {
              setUser(parsedUser)
              setSessionMode('offline_cached')
            }
          } else {
            // Never run tokenless online sessions
            localStorage.removeItem(AUTH_STORAGE_KEY)
            localStorage.removeItem('hb-selected-shop-id')
            if (!cancelled) {
              setUser(null)
              setSessionMode(parsedUser ? 'reauth_required' : 'unauthenticated')
              if (parsedUser) {
                setAuthNotice('সেশন নিশ্চিত করতে অনুগ্রহ করে পুনরায় লগইন করুন। (Please sign in online to verify your session.)')
              }
            }
          }
          return
        }

        if (parsedUser && !cancelled) {
          setUser(parsedUser)
          setSessionMode(isBrowserOnline ? 'online_verified' : 'offline_cached')
        }

        if (!isBrowserOnline) {
          return
        }

        // Verify JWT and fetch authoritative profile from backend
        try {
          const profile = await api.authProfile()
          if (cancelled) return
          if (profile && profile.id) {
            setUser((prev) =>
              applyBackendProfileToUser(
                prev || parsedUser,
                profile,
                mapBackendBranch,
                localStorage,
                AUTH_STORAGE_KEY
              )
            )
            setSessionMode('online_verified')
            setLastSyncAtForUser(profile.id, new Date())
            const updatedBranches = Array.isArray(profile.branches)
              ? profile.branches.map(mapBackendBranch)
              : []
            if (updatedBranches.length > 0) {
              const validIds = updatedBranches.map((b: AuthBranch) => b.id)
              const currentSelected = localStorage.getItem('hb-selected-shop-id')
              if (!currentSelected || !validIds.includes(currentSelected)) {
                const primary =
                  updatedBranches.find((b: AuthBranch) => b.is_primary) || updatedBranches[0]
                if (primary) {
                  localStorage.setItem('hb-selected-shop-id', primary.id)
                }
              }
              await cacheBranchesToDexie(updatedBranches, profile.phone || '', profile.fullName)
            }
          }
        } catch (err: any) {
          if (cancelled) return
          if (err instanceof ApiError && err.status === 401) {
            invalidateSession('আপনার লগইন সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন। (Session expired. Please sign in again.)')
          } else if (parsedUser) {
            // Backend temporarily unreachable while browser reports online -> explicit offline cached state
            setSessionMode('offline_cached')
            setAuthNotice('সার্ভারে সংযোগ করা যাচ্ছে না — পূর্বে সিঙ্ক করা অফলাইন ক্যাশ দেখানো হচ্ছে।')
          } else {
            invalidateSession('অ্যাকাউন্ট প্রোফাইল যাচাই করা যায়নি। পুনরায় লগইন করুন।')
          }
        }
      } catch (err) {
        console.error('Failed to restore auth session:', err)
        if (!cancelled) {
          setUser(null)
          setSessionMode('unauthenticated')
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    restoreSession()
    return () => {
      cancelled = true
    }
  }, [])

  const login = async (
    username: string,
    password: string
  ): Promise<{ success: boolean; error?: string; user?: AuthUser }> => {
    const cleanUsername = username.trim().toLowerCase()
    const cleanPassword = password.trim()

    if (!cleanUsername || !cleanPassword) {
      return { success: false, error: 'Please enter both username and password.' }
    }

    setAuthNotice(null)

    try {
      const res = await api.authLogin({ username: cleanUsername, password: cleanPassword })
      if (res && res.success && res.user && res.access_token) {
        api.setAuthToken(res.access_token)

        const authUser: AuthUser = {
          id: res.user.id,
          username: res.user.username,
          fullName: res.user.fullName || res.user.full_name || res.user.username,
          shopName: res.user.shopName || res.user.shop_name || 'হালখাতা স্টোর',
          role: res.user.role || 'Shop Owner',
          phone: res.user.phone || '',
          address: res.user.address || '',
          district: res.user.district || '',
          area: res.user.area || '',
          shopkeeper_type: res.user.shopkeeper_type || 'existing',
          onboarding_status: res.user.onboarding_status || 'completed',
          onboarding_completed:
            res.user.onboarding_completed !== undefined ? !!res.user.onboarding_completed : true,
          branches: res.user.branches?.map(mapBackendBranch),
          createdAt: res.user.createdAt || res.user.created_at,
        }

        // Isolate synced caches when switching accounts
        await clearSyncedLocalCachesForLogout()
        upsertCachedSession(authUser)

        if (authUser.branches && authUser.branches.length > 0) {
          const primaryBranch = authUser.branches.find((b) => b.is_primary) || authUser.branches[0]
          if (primaryBranch) {
            localStorage.setItem('hb-selected-shop-id', primaryBranch.outlet_id || primaryBranch.id)
          }
          await cacheBranchesToDexie(authUser.branches, authUser.phone || '', authUser.fullName)
        } else {
          localStorage.removeItem('hb-selected-shop-id')
        }

        setLastSyncAtForUser(authUser.id, new Date())
        setUser(authUser)
        setSessionMode('online_verified')
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authUser))
        return { success: true, user: authUser }
      }

      return {
        success: false,
        error: res?.error || 'Invalid username or password. Please try again.',
      }
    } catch (apiErr: any) {
      if (apiErr instanceof ApiError && apiErr.status >= 500) {
        return {
          success: false,
          error: `সার্ভার কনফিগারেশন ত্রুটি (HTTP ${apiErr.status}): ${apiErr.detail || 'সার্ভার অভ্যন্তরীণ ত্রুটি।'}`,
        }
      }
      if (apiErr instanceof ApiError && apiErr.status >= 400) {
        return {
          success: false,
          error: apiErr.detail || apiErr.message || 'Authentication failed.',
        }
      }

      // Network unreachable (status === 0): only allow explicit offline resume for a previously verified account on this device
      const cached = getCachedSessions().find(
        (u) => u.username.toLowerCase() === cleanUsername
      )
      if (cached && typeof navigator !== 'undefined' && !navigator.onLine) {
        api.clearAuthToken()
        if (cached.branches && cached.branches.length > 0) {
          const primary = cached.branches.find((b) => b.is_primary) || cached.branches[0]
          if (primary) {
            localStorage.setItem('hb-selected-shop-id', primary.outlet_id || primary.id)
          }
        }
        setUser(cached)
        setSessionMode('offline_cached')
        setAuthNotice('অফলাইন মোড: পূর্বে সিঙ্ক করা স্থানীয় ডাটা প্রদর্শিত হচ্ছে।')
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(cached))
        return { success: true, user: cached }
      }

      return {
        success: false,
        error:
          'সার্ভারের সাথে সংযোগ করা যায়নি। অনলাইন লগইন বা প্রথমবার সেশন যাচাইয়ের জন্য সার্ভার সচল থাকা আবশ্যক।',
      }
    }
  }

  const register = async (
    data: RegisterData
  ): Promise<{ success: boolean; error?: string; user?: AuthUser; onboardingRoute?: string }> => {
    const cleanUsername = data.username.trim().toLowerCase()
    const cleanPassword = data.password.trim()
    const shopkeeperType: ShopkeeperType = data.shopkeeper_type === 'new' ? 'new' : 'existing'

    if (!cleanUsername || !cleanPassword) {
      return { success: false, error: 'Please enter both username and password.' }
    }
    if (cleanUsername.length < 3) {
      return { success: false, error: 'Username must be at least 3 characters long.' }
    }
    if (cleanPassword.length < 4) {
      return { success: false, error: 'Password must be at least 4 characters long.' }
    }
    if (shopkeeperType === 'new' && data.initial_budget_bdt !== undefined && data.initial_budget_bdt <= 0) {
      return { success: false, error: 'Initial budget must be greater than 0 BDT.' }
    }

    setAuthNotice(null)

    try {
      const res = await api.authRegister({
        username: cleanUsername,
        password: cleanPassword,
        shopkeeper_type: shopkeeperType,
        fullName: data.fullName?.trim() || data.username.trim(),
        shopName: data.shopName?.trim() || 'হালখাতা স্টোর',
        phone: data.phone?.trim() || '',
        address: data.address?.trim() || '',
        country: data.country || 'Bangladesh',
        district: data.district || 'Dhaka',
        city: data.city || 'Dhaka',
        zone_id: data.zone_id,
        area: data.area || '',
        area_type: data.area_type,
        business_size: data.business_size,
        has_refrigeration: !!data.has_refrigeration,
        initial_budget_bdt: shopkeeperType === 'new' ? data.initial_budget_bdt : undefined,
        business_start_date: data.business_start_date,
        branches: data.branches?.map((b) => {
          const branchDistrict = (b.district || data.district || 'Dhaka').trim()
          const isDhakaBranch = branchDistrict.toLowerCase() === 'dhaka'
          return {
            name: b.name || `${b.area || ''}, ${b.district || ''}`.trim() || 'Branch',
            country: b.country || data.country || 'Bangladesh',
            district: b.district || data.district || 'Dhaka',
            city: b.city || (isDhakaBranch ? 'Dhaka' : branchDistrict),
            zone_id: isDhakaBranch ? (b.zone_id ?? data.zone_id) : '',
            area: b.area || data.area || '',
            area_type: b.area_type || data.area_type,
            business_size: b.business_size || data.business_size,
            has_refrigeration: b.has_refrigeration ?? !!data.has_refrigeration,
            business_start_date: b.business_start_date || data.business_start_date,
          }
        }),
      })

      if (!res || !res.success || !res.user?.id || !res.access_token) {
        return {
          success: false,
          error: res?.error || 'Registration failed on server. Please try again.',
        }
      }

      api.setAuthToken(res.access_token)

      const backendBranches: AuthBranch[] = Array.isArray(res.user.branches)
        ? res.user.branches.map(mapBackendBranch)
        : []

      const authUser: AuthUser = {
        id: res.user.id,
        username: res.user.username,
        fullName: res.user.fullName || data.fullName?.trim() || data.username.trim(),
        shopName: res.user.shopName || data.shopName?.trim() || 'হালখাতা স্টোর',
        role: res.user.role || 'Shop Owner',
        phone: res.user.phone || data.phone?.trim() || '',
        address: res.user.address || data.address?.trim() || '',
        district: res.user.district || data.district || 'Dhaka',
        area: res.user.area || data.area || '',
        shopkeeper_type: res.user.shopkeeper_type || shopkeeperType,
        onboarding_status:
          res.user.onboarding_status ||
          (shopkeeperType === 'new' ? 'pending_starter_kit' : 'pending_existing_stock'),
        onboarding_completed: Boolean(res.user.onboarding_completed),
        branches: backendBranches,
        createdAt: res.user.createdAt || new Date().toISOString(),
      }

      // Isolate from any previous user's synced browser cache
      await clearSyncedLocalCachesForLogout()
      upsertCachedSession(authUser)

      if (backendBranches.length > 0) {
        const primaryBranch = backendBranches.find((b) => b.is_primary) || backendBranches[0]
        if (primaryBranch) {
          localStorage.setItem('hb-selected-shop-id', primaryBranch.outlet_id || primaryBranch.id)
        }
        await cacheBranchesToDexie(backendBranches, authUser.phone || '', authUser.fullName)
      } else {
        localStorage.removeItem('hb-selected-shop-id')
      }

      setLastSyncAtForUser(authUser.id, new Date())
      setUser(authUser)
      setSessionMode('online_verified')
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authUser))

      return {
        success: true,
        user: authUser,
        onboardingRoute: getOnboardingRouteForUser(authUser),
      }
    } catch (apiErr: any) {
      if (apiErr instanceof ApiError && apiErr.status >= 400 && apiErr.status < 500) {
        return {
          success: false,
          error: apiErr.detail || apiErr.message || 'Invalid registration data.',
        }
      }
      if (apiErr instanceof ApiError && apiErr.status >= 500) {
        return {
          success: false,
          error: `সার্ভার কনফিগারেশন ত্রুটি (HTTP ${apiErr.status}): ${apiErr.detail || 'সার্ভার অভ্যন্তরীণ ত্রুটি।'}`,
        }
      }
      return {
        success: false,
        error:
          'সার্ভারে সংযোগ করা যায়নি। নতুন অ্যাকাউন্ট তৈরি করতে সক্রিয় সার্ভার সংযোগ প্রয়োজন। (Cannot reach server to register account.)',
      }
    }
  }

  const refreshProfile = async (): Promise<AuthUser | null> => {
    if (!api.getAuthToken()) return null
    try {
      const profile = await api.authProfile()
      if (!profile || !profile.id) return null
      const nextUser = applyBackendProfileToUser(
        user,
        profile,
        mapBackendBranch,
        localStorage,
        AUTH_STORAGE_KEY
      )
      setUser(nextUser)
      setSessionMode('online_verified')
      upsertCachedSession(nextUser)
      if (nextUser.branches && nextUser.branches.length > 0) {
        await cacheBranchesToDexie(nextUser.branches, nextUser.phone || '', nextUser.fullName)
      }
      return nextUser
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        invalidateSession('আপনার লগইন সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।')
      }
      console.warn('Could not refresh backend user profile:', err)
      return null
    }
  }

  const syncOnboardingFromApply = async (applyRes: StarterAssortmentApplyResponse) => {
    const applyCheck = validateStarterApplyResponse(applyRes)
    if (!applyCheck.valid) {
      throw new Error(applyCheck.error || 'Invalid starter assortment response.')
    }
    const syncOutcome = await performApplyOnboardingSync({
      applyRes,
      currentUser: user,
      hasAuthToken: Boolean(api.getAuthToken()),
      fetchProfileApi: () => api.authProfile(),
      mapBranchFn: mapBackendBranch,
      storage: localStorage,
      authStorageKey: AUTH_STORAGE_KEY,
    })
    if (syncOutcome.synchronized && syncOutcome.user) {
      setUser(syncOutcome.user)
      upsertCachedSession(syncOutcome.user)
    }
    if (!syncOutcome.synchronized) {
      throw new Error(
        syncOutcome.warning ||
          'Starter assortment was saved on the server, but session profile synchronization could not complete.'
      )
    }
  }

  const completeOnboarding = async (): Promise<{ success: boolean; error?: string }> => {
    const res = await performManualOnboardingComplete({
      currentUser: user,
      hasAuthToken: Boolean(api.getAuthToken()),
      completeOnboardingApi: () => api.completeOnboarding(),
      mapBranchFn: mapBackendBranch,
      storage: localStorage,
      authStorageKey: AUTH_STORAGE_KEY,
    })
    if (res.success && res.user) {
      setUser(res.user)
      upsertCachedSession(res.user)
    }
    return { success: res.success, error: res.error }
  }

  const updateProfile = async (data: UpdateProfileData): Promise<{ success: boolean; error?: string }> => {
    if (!user) return { success: false, error: 'No user is logged in' }

    const updatedAuthUser: AuthUser = {
      ...user,
      fullName: data.fullName !== undefined ? data.fullName.trim() : user.fullName,
      shopName: data.shopName !== undefined ? data.shopName.trim() : user.shopName,
      phone: data.phone !== undefined ? data.phone.trim() : user.phone,
      address: data.address !== undefined ? data.address.trim() : user.address,
    }
    setUser(updatedAuthUser)
    upsertCachedSession(updatedAuthUser)
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updatedAuthUser))
    return { success: true }
  }

  const logout = () => {
    setUser(null)
    setSessionMode('unauthenticated')
    setAuthNotice(null)
    api.clearAuthToken()
    localStorage.removeItem(AUTH_STORAGE_KEY)
    localStorage.removeItem('hb-selected-shop-id')
    localStorage.removeItem('hb-last-sync')
    void clearSyncedLocalCachesForLogout()
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionMode,
        authNotice,
        clearAuthNotice,
        isAuthenticated: !!user && (sessionMode === 'online_verified' || sessionMode === 'offline_cached'),
        isLoading,
        login,
        register,
        updateProfile,
        completeOnboarding,
        refreshProfile,
        syncOnboardingFromApply,
        invalidateSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
