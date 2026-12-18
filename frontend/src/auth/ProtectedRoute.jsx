import { Fragment } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ErrorMessage, Loading } from '../components/States'

export default function ProtectedRoute({ children }) {
  const { status, user, mockMode, refresh, expired } = useAuth()
  const location = useLocation()

  if (mockMode) return children

  if (status === 'loading') {
    return (
      <div className="panel"><Loading>Restoring your session…</Loading></div>
    )
  }
  if (status === 'unavailable') {
    return <ErrorMessage message="We couldn’t verify your session. Check your connection and try again." retry={refresh} />
  }

  if (status !== 'authenticated') {
    const next = location.pathname + location.search + location.hash
    return <Navigate to={`/login?next=${encodeURIComponent(next)}${expired ? '&expired=1' : ''}`} replace />
  }

  return <Fragment key={user.owner}>{children}</Fragment>
}

