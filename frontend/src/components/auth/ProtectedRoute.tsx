import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'

export function ProtectedRoute() {
  const { isAuthenticated, isLoading, sessionMode } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-light dark:bg-surface-dark">
        <div className="w-10 h-10 border-4 border-brand-yellow border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  const validOnline = sessionMode === 'online_verified' && Boolean(api.getAuthToken())
  const validOffline = sessionMode === 'offline_cached'

  if (!isAuthenticated || (!validOnline && !validOffline)) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}

export function PublicAuthRoute() {
  const { isAuthenticated, isLoading, sessionMode } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-light dark:bg-surface-dark">
        <div className="w-10 h-10 border-4 border-brand-yellow border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  const validOnline = sessionMode === 'online_verified' && Boolean(api.getAuthToken())
  const validOffline = sessionMode === 'offline_cached'

  if (isAuthenticated && (validOnline || validOffline)) {
    return <Navigate to="/" replace />
  }

  return null
}
