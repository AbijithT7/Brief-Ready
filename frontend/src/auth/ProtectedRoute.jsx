import { Fragment } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import AuthSessionState from './AuthSessionState'

export default function ProtectedRoute({ children }) {
  const { status, user, mockMode, refresh, expired, signedOut } = useAuth()
  const location = useLocation()

  if (mockMode) return children

  if (status === 'loading' || status === 'unavailable') {
    return <AuthSessionState loading={status === 'loading'} retry={refresh} />
  }

  if (status !== 'authenticated') {
    if (signedOut) return <Navigate to="/login" replace state={{ signedOut: true }} />
    const next = location.pathname + location.search + location.hash
    return <Navigate to={`/login?next=${encodeURIComponent(next)}${expired ? '&expired=1' : ''}`} replace />
  }

  return <Fragment key={user.owner}>{children}</Fragment>
}

