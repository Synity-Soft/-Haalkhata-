// Authentication context and provider for Haalkhata ERP
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import type { AuthBranch, AuthUser, Shop, ShopkeeperType } from '@/types'
import { db } from '@/db/schema'
import { api, type StarterAssortmentApplyResponse } from '@/lib/api'
import {
  applyBackendProfileToUser,
  applyCompletionFromStarterApplyResponse,
  performApplyOnboardingSync,
  performManualOnboardingComplete,
  validateStarterApplyResponse,
} from '@/lib/starterUi'

export interface StoredUser extends AuthUser {
  password: string
}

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
  isAuthenticated: boolean
  isLoading: boolean
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string; user?: AuthUser }>
  register: (data: RegisterData) => Promise<{ success: boolean; error?: string; user?: AuthUser; onboardingRoute?: string }>
  updateProfile: (data: UpdateProfileData) => Promise<{ success: boolean; error?: string }>
  completeOnboarding: () => Promise<{ success: boolean; error?: string }>
  refreshProfile: () => Promise<AuthUser | null>
  syncOnboardingFromApply: (applyRes: StarterAssortmentApplyResponse) => Promise<void>
  logout: () => void
}

const AUTH_STORAGE_KEY = 'hb_current_user'
const USERS_STORAGE_KEY = 'hb_registered_users'

const INITIAL_DEFAULT_USERS: StoredUser[] = [
  {
    id: 'user-owner',
    username: 'owner',
    password: 'password123',
    fullName: 'Shop Owner',
    shopName: 'হালখাতা জেনারেল স্টোর',
    role: 'Shop Owner',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'user-admin',
    username: 'admin',
    password: 'password123',
    fullName: 'Shop Owner',
    shopName: 'হালখাতা জেনারেল স্টোর',
    role: 'Shop Owner',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'user-admin-alt',
    username: 'admin',
    password: 'admin123',
    fullName: 'Shop Owner',
    shopName: 'হালখাতা জেনারেল স্টোর',
    role: 'Shop Owner',
    createdAt: new Date().toISOString(),
  },
]

function getStoredUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY)
    if (!raw) {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(INITIAL_DEFAULT_USERS))
      return INITIAL_DEFAULT_USERS
    }
    return JSON.parse(raw) as StoredUser[]
  } catch (err) {
    console.error('Failed to parse stored users:', err)
    return INITIAL_DEFAULT_USERS
  }
}

function saveStoredUsers(users: StoredUser[]): void {
  try {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users))
  } catch (err) {
    console.error('Failed to save stored users:', err)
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // Initialize session from localStorage
  useEffect(() => {
    try {
      // Ensure initial demo accounts exist
      getStoredUsers()

      const savedUser = localStorage.getItem(AUTH_STORAGE_KEY)
      const existingToken = api.getAuthToken()

      if (savedUser) {
        const parsed = JSON.parse(savedUser) as AuthUser
        setUser(parsed)

        // Ensure selected branch is authorized against user's branches
        if (parsed.branches && parsed.branches.length > 0) {
          const authorizedIds = parsed.branches.map((b) => b.outlet_id || b.id)
          const currentSelected = localStorage.getItem('hb-selected-shop-id')
          if (!currentSelected || !authorizedIds.includes(currentSelected)) {
            const primary = parsed.branches.find((b) => b.is_primary) || parsed.branches[0]
            if (primary) {
              localStorage.setItem('hb-selected-shop-id', primary.outlet_id || primary.id)
            }
          }
        }

        // If local user exists but backend JWT token is missing, attempt auto-refresh from stored credentials
        if (!existingToken) {
          const storedUsers = getStoredUsers()
          const matched = storedUsers.find(
            (u) => u.username.toLowerCase() === parsed.username.toLowerCase()
          )
          if (matched && matched.password) {
            api.authLogin({ username: matched.username, password: matched.password })
              .then((res) => {
                if (res && res.success && res.access_token) {
                  api.setAuthToken(res.access_token)
                  console.info('Acquired backend JWT session on initialization for:', parsed.username)
                  if (res.user?.branches && res.user.branches.length > 0) {
                    const primary = res.user.branches.find((b: any) => b.is_primary) || res.user.branches[0]
                    if (primary) {
                      localStorage.setItem('hb-selected-shop-id', primary.outlet_id || primary.id)
                    }
                  }
                }
              })
              .catch((err) => {
                console.warn('Could not auto-acquire backend token on init:', err)
              })
          }
        } else {
          // If valid token exists, refresh authoritative user profile + branches from backend
          api.authProfile()
            .then((profile) => {
              if (profile && profile.id) {
                setUser((prev) =>
                  applyBackendProfileToUser(
                    prev,
                    profile,
                    mapBackendBranch,
                    localStorage,
                    AUTH_STORAGE_KEY
                  )
                )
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
                }
              }
            })
            .catch((err) => {
              console.warn('Could not refresh profile on init:', err)
            })
        }
      }
    } catch (err) {
      console.error('Failed to restore auth session:', err)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const login = async (username: string, password: string): Promise<{ success: boolean; error?: string; user?: AuthUser }> => {
    const cleanUsername = username.trim().toLowerCase()
    const cleanPassword = password.trim()

    if (!cleanUsername || !cleanPassword) {
      return { success: false, error: 'Please enter both username and password.' }
    }

    // 1. Try centralized backend authentication (enables login across any PC, phone, or browser)
    try {
      const res = await api.authLogin({ username: cleanUsername, password: cleanPassword })
      if (res && res.success && res.user) {
        // Store backend JWT access token for authenticated API requests
        if (res.access_token) {
          api.setAuthToken(res.access_token)
        }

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
          onboarding_completed: res.user.onboarding_completed !== undefined ? !!res.user.onboarding_completed : true,
          branches: res.user.branches?.map(mapBackendBranch),
          createdAt: res.user.createdAt || res.user.created_at,
        }

        // Cache non-sensitive profile locally for display without storing plaintext password
        const currentUsers = getStoredUsers()
        if (!currentUsers.some((u) => u.username.toLowerCase() === cleanUsername)) {
          saveStoredUsers([...currentUsers, { ...authUser, password: '' }])
        }

        // Select the primary authorized branch from the backend
        if (authUser.branches && authUser.branches.length > 0) {
          const primaryBranch = authUser.branches.find((b: any) => b.is_primary) || authUser.branches[0]
          if (primaryBranch) {
            localStorage.setItem('hb-selected-shop-id', primaryBranch.outlet_id || primaryBranch.id)
          }
        }

        setUser(authUser)
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authUser))
        return { success: true, user: authUser }
      } else if (res && res.error) {
        // Backend returned explicit failure. Check local demo accounts before failing
        const localUsers = getStoredUsers()
        const localFound = localUsers.find(
          (u) => u.username.toLowerCase() === cleanUsername && u.password === cleanPassword
        )
        if (!localFound) {
          return { success: false, error: res.error || 'Invalid username or password. Please try again.' }
        }
      }
    } catch (apiErr: any) {
      console.warn('Backend login connection unavailable, attempting local offline login:', apiErr)
      // Surface critical server configuration errors (e.g. 500 missing JWT_SECRET_KEY)
      if (apiErr?.status >= 500) {
        return {
          success: false,
          error: `সার্ভার কনফিগারেশন ত্রুটি (HTTP ${apiErr.status}): ${apiErr.detail || 'সার্ভার অভ্যন্তরীণ ত্রুটি। JWT_SECRET_KEY কনফিগার করা আছে কিনা পরীক্ষা করুন।'}`
        }
      }
    }

    // 2. Fallback to offline local storage accounts (clear token so offline accounts are not treated as authenticated backend users)
    api.clearAuthToken()
    const users = getStoredUsers()
    const found = users.find(
      (u) => u.username.toLowerCase() === cleanUsername && u.password === cleanPassword
    )

    if (!found) {
      return { success: false, error: 'Invalid username or password. Please try again.' }
    }

    const authUser: AuthUser = {
      id: found.id,
      username: found.username,
      fullName: found.fullName || found.username,
      shopName: found.shopName || 'হালখাতা স্টোর',
      role: found.role || 'Shop Owner',
      phone: found.phone || '',
      address: found.address || '',
      createdAt: found.createdAt,
    }

    setUser(authUser)
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authUser))
    return { success: true }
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

    // 1. Sync with centralized backend (makes account available across all devices and browsers)
    let backendUserId: string | undefined
    let backendUserPayload: any
    let backendBranches: AuthBranch[] | undefined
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
        branches: data.branches?.map((b) => ({
          name: b.name || `${b.area || ''}, ${b.district || ''}`.trim() || 'Branch',
          country: b.country || data.country || 'Bangladesh',
          district: b.district || data.district || 'Dhaka',
          city: b.city || data.city || 'Dhaka',
          zone_id: b.zone_id || data.zone_id,
          area: b.area || data.area || '',
          area_type: b.area_type || data.area_type,
          business_size: b.business_size || data.business_size,
          has_refrigeration: b.has_refrigeration ?? !!data.has_refrigeration,
        })),
      })
      if (res && !res.success && res.error) {
        return { success: false, error: res.error }
      }
      if (res && res.success) {
        if (res.access_token) {
          api.setAuthToken(res.access_token)
        }
        if (res.user?.id) {
          backendUserId = res.user.id
          backendUserPayload = res.user
        }
        if (Array.isArray(res.user?.branches) && res.user.branches.length > 0) {
          backendBranches = res.user.branches.map(mapBackendBranch)
        }
      }
    } catch (apiErr: any) {
      console.warn('Backend registration failed:', apiErr)
      if (apiErr?.status >= 400 && apiErr?.status < 500) {
        return {
          success: false,
          error: apiErr.detail || apiErr.message || 'Invalid registration data.',
        }
      }
      if (apiErr?.status >= 500) {
        return {
          success: false,
          error: `সার্ভার কনফিগারেশন ত্রুটি (HTTP ${apiErr.status}): ${apiErr.detail || 'সার্ভার অভ্যন্তরীণ ত্রুটি। JWT_SECRET_KEY কনফিগার করা আছে কিনা পরীক্ষা করুন।'}`
        }
      }
    }

    const users = getStoredUsers()
    const exists = users.some((u) => u.username.toLowerCase() === cleanUsername)
    if (exists && !backendUserId) {
      return { success: false, error: 'Username already taken. Please choose another username.' }
    }

    const onboardingStatus =
      backendUserPayload?.onboarding_status ||
      (shopkeeperType === 'new' ? 'pending_starter_kit' : 'pending_existing_stock')
    const onboardingCompleted =
      backendUserPayload?.onboarding_completed !== undefined
        ? !!backendUserPayload.onboarding_completed
        : false

    const newUser: StoredUser = {
      id: backendUserId || `user-${Date.now()}`,
      username: data.username.trim(),
      password: backendUserId ? '' : cleanPassword,
      fullName: backendUserPayload?.fullName || data.fullName?.trim() || data.username.trim(),
      shopName: backendUserPayload?.shopName || data.shopName?.trim() || 'Smart Grocery',
      role: 'Shop Owner',
      phone: data.phone?.trim() || '',
      address: data.address?.trim() || (data.area && data.district ? `${data.area}, ${data.district}` : ''),
      district: backendUserPayload?.district || data.district || 'Dhaka',
      area: backendUserPayload?.area || data.area || '',
      shopkeeper_type: backendUserPayload?.shopkeeper_type || shopkeeperType,
      onboarding_status: onboardingStatus,
      onboarding_completed: onboardingCompleted,
      branches: backendBranches,
      createdAt: backendUserPayload?.createdAt || new Date().toISOString(),
    }

    // Seed authorized backend branches (or offline fallback branches) into Dexie DB
    if (backendBranches && backendBranches.length > 0) {
      try {
        const branchRecords: Shop[] = backendBranches.map((b: any) => ({
          id: b.outlet_id || b.id,
          name: b.outlet_name || b.name,
          nameEn: b.outlet_name || b.name,
          address: [b.area, b.district].filter(Boolean).join(', '),
          location: [b.area, b.district].filter(Boolean).join(', '),
          phone: data.phone?.trim() || '',
          areaType: 'mixed',
          area: b.area || '',
          ownerName: newUser.fullName,
          updatedAt: new Date().toISOString(),
          deleted: 0,
        }))

        await Promise.all(branchRecords.map((rec) => db.shops.put(rec)))

        const primaryBranch = backendBranches.find((b: any) => b.is_primary) || backendBranches[0]
        if (primaryBranch) {
          localStorage.setItem('hb-selected-shop-id', primaryBranch.outlet_id || primaryBranch.id)
        }
      } catch (err) {
        console.warn('Could not cache backend branches to IndexedDB:', err)
      }
    } else if (data.branches && data.branches.length > 0) {
      try {
        const branchRecords: Shop[] = data.branches.map((b, idx) => ({
          id: `shop-${Date.now()}-${idx}`,
          name: b.name || `${b.area}, ${b.district}`,
          nameEn: `${b.area}, ${b.district}`,
          address: `${b.area}, ${b.district}`,
          location: `${b.area}, ${b.district}`,
          phone: data.phone?.trim() || '',
          areaType: 'mixed',
          area: b.area,
          ownerName: newUser.fullName,
          updatedAt: new Date().toISOString(),
          deleted: 0,
        }))

        await db.shops.bulkAdd(branchRecords)

        // Select the first branch as current
        if (branchRecords[0]) {
          localStorage.setItem('hb-selected-shop-id', branchRecords[0].id)
          newUser.branches = branchRecords.map(b => ({
            id: b.id,
            name: b.name,
            district: b.address.split(',')[1]?.trim() || '',
            area: b.area || b.address.split(',')[0]?.trim() || '',
          }))
        }
      } catch (err) {
        console.warn('Could not seed branches to IndexedDB:', err)
      }
    }

    const updatedUsers = exists
      ? users.map((u) => (u.username.toLowerCase() === cleanUsername ? newUser : u))
      : [...users, newUser]
    saveStoredUsers(updatedUsers)

    const authUser: AuthUser = {
      id: newUser.id,
      username: newUser.username,
      fullName: newUser.fullName,
      shopName: newUser.shopName,
      role: newUser.role,
      phone: newUser.phone,
      address: newUser.address,
      district: newUser.district,
      area: newUser.area,
      shopkeeper_type: newUser.shopkeeper_type,
      onboarding_status: newUser.onboarding_status,
      onboarding_completed: newUser.onboarding_completed,
      branches: newUser.branches,
      createdAt: newUser.createdAt,
    }

    setUser(authUser)
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authUser))
    return {
      success: true,
      user: authUser,
      onboardingRoute: getOnboardingRouteForUser(authUser),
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
      return nextUser
    } catch (err) {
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
      refreshProfileFn: refreshProfile,
      storage: localStorage,
      authStorageKey: AUTH_STORAGE_KEY,
    })
    if (syncOutcome.user) {
      setUser(syncOutcome.user)
    } else if (!syncOutcome.synchronized) {
      setUser((prev) =>
        applyCompletionFromStarterApplyResponse(prev, applyRes, localStorage, AUTH_STORAGE_KEY)
      )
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
    }
    return { success: res.success, error: res.error }
  }

  const updateProfile = async (data: UpdateProfileData): Promise<{ success: boolean; error?: string }> => {
    if (!user) return { success: false, error: 'No user is logged in' }

    try {
      const users = getStoredUsers()
      const idx = users.findIndex((u) => u.id === user.id || u.username.toLowerCase() === user.username.toLowerCase())

      const updatedAuthUser: AuthUser = {
        ...user,
        fullName: data.fullName !== undefined ? data.fullName.trim() : user.fullName,
        shopName: data.shopName !== undefined ? data.shopName.trim() : user.shopName,
        phone: data.phone !== undefined ? data.phone.trim() : user.phone,
        address: data.address !== undefined ? data.address.trim() : user.address,
      }

      if (idx !== -1) {
        users[idx] = {
          ...users[idx],
          fullName: updatedAuthUser.fullName,
          shopName: updatedAuthUser.shopName,
          phone: updatedAuthUser.phone,
          address: updatedAuthUser.address,
          password: data.password && data.password.trim().length >= 4 ? data.password.trim() : users[idx].password,
        }
        saveStoredUsers(users)
      }

      setUser(updatedAuthUser)
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updatedAuthUser))
      return { success: true }
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update profile' }
    }
  }

  const logout = () => {
    setUser(null)
    api.clearAuthToken()
    localStorage.removeItem(AUTH_STORAGE_KEY)
    localStorage.removeItem('hb-selected-shop-id')
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        register,
        updateProfile,
        completeOnboarding,
        refreshProfile,
        syncOnboardingFromApply,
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
