// Root App component — sets up providers, lazy-loaded routes, and auth guards
import { Suspense, lazy, type ComponentType } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { ThemeProvider } from '@/providers/ThemeProvider'
import { LanguageProvider } from '@/i18n'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { ShopProvider } from '@/hooks/useShopContext'
import Layout from '@/components/layout/Layout'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { MorphingLoader } from '@/components/ui'
import { api } from '@/lib/api'

// Keep AuthPage eager so /login renders immediately even offline or on slow connections
import AuthPage from '@/pages/Auth'

// Lazy-load ERP & onboarding route bundles cleanly
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Inventory = lazy(() => import('@/pages/Inventory'))
const Purchase = lazy(() => import('@/pages/Purchase'))
const Expiry = lazy(() => import('@/pages/Expiry'))
const Discounts = lazy(() => import('@/pages/Discounts'))
const Assistant = lazy(() => import('@/pages/Assistant'))
const Reports = lazy(() => import('@/pages/Reports'))
const Festivals = lazy(() => import('@/pages/Festivals'))
const Settings = lazy(() => import('@/pages/Settings'))
const Credit = lazy(() => import('@/pages/Credit'))
const ShopNetwork = lazy(() => import('@/pages/ShopNetwork'))
const OnboardingExisting = lazy(() => import('@/pages/OnboardingExisting'))
const OnboardingStarter = lazy(() => import('@/pages/OnboardingStarter'))

function RouteFallback() {
  return (
    <div className="min-h-[45dvh] flex items-center justify-center py-12">
      <MorphingLoader label="লোড হচ্ছে..." />
    </div>
  )
}

function LazyRoute({
  Component,
  fallbackTitle,
}: {
  Component: ComponentType
  fallbackTitle: string
}) {
  return (
    <ErrorBoundary fallbackTitle={fallbackTitle}>
      <Suspense fallback={<RouteFallback />}>
        <Component />
      </Suspense>
    </ErrorBoundary>
  )
}

export function LoginGate() {
  const { isAuthenticated, isLoading, sessionMode } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-hk-bg">
        <MorphingLoader label="হালখাতা লোড হচ্ছে..." />
      </div>
    )
  }

  // Redirect only for verified online sessions (with JWT) or explicit cached offline sessions
  if (
    isAuthenticated &&
    ((sessionMode === 'online_verified' && api.getAuthToken()) ||
      sessionMode === 'offline_cached')
  ) {
    return <Navigate to="/" replace />
  }

  return <AuthPage />
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <ShopProvider>
            <BrowserRouter>
              <Routes>
                {/* Public login & registration route */}
                <Route
                  path="/login"
                  element={
                    <ErrorBoundary fallbackTitle="লগইন পেজ লোড হতে সমস্যা হয়েছে">
                      <LoginGate />
                    </ErrorBoundary>
                  }
                />

                {/* Protected ERP Application Routes */}
                <Route element={<ProtectedRoute />}>
                  <Route element={<Layout />}>
                    <Route
                      index
                      element={
                        <LazyRoute
                          Component={Dashboard}
                          fallbackTitle="ড্যাশবোর্ড লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="inventory"
                      element={
                        <LazyRoute
                          Component={Inventory}
                          fallbackTitle="ইনভেন্টরি পাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="purchase"
                      element={
                        <LazyRoute
                          Component={Purchase}
                          fallbackTitle="ক্রয় সুপারিশ লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="expiry"
                      element={
                        <LazyRoute
                          Component={Expiry}
                          fallbackTitle="মেয়াদ পর্যবেক্ষণ পাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="discounts"
                      element={
                        <LazyRoute
                          Component={Discounts}
                          fallbackTitle="ছাড় সুপারিশ পাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="assistant"
                      element={
                        <LazyRoute
                          Component={Assistant}
                          fallbackTitle="এআই সহকারী লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="reports"
                      element={
                        <LazyRoute
                          Component={Reports}
                          fallbackTitle="রিপোর্ট পাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="festivals"
                      element={
                        <LazyRoute
                          Component={Festivals}
                          fallbackTitle="উৎসব ও চাহিদার পূর্বাভাস লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="settings"
                      element={
                        <LazyRoute
                          Component={Settings}
                          fallbackTitle="সেটিংস পাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="credit"
                      element={
                        <LazyRoute
                          Component={Credit}
                          fallbackTitle="বাকির খাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="network"
                      element={
                        <LazyRoute
                          Component={ShopNetwork}
                          fallbackTitle="দোকান নেটওয়ার্ক পাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="onboarding/existing"
                      element={
                        <LazyRoute
                          Component={OnboardingExisting}
                          fallbackTitle="অনবোর্ডিং পাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                    <Route
                      path="onboarding/starter"
                      element={
                        <LazyRoute
                          Component={OnboardingStarter}
                          fallbackTitle="স্মার্ট শপ স্টার্টার পাতা লোড হতে সমস্যা হয়েছে"
                        />
                      }
                    />
                  </Route>
                </Route>

                {/* Fallback to root (which redirects to /login if unauthenticated) */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </ShopProvider>
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  )
}
