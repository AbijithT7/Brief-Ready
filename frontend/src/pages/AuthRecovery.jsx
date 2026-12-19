import { useEffect, useRef } from 'react'
import { ArrowLeft, CircleAlert } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthFrame from '../auth/AuthFrame'
import PixelHeading from '../components/PixelHeading'
import { safeDestination } from '../services/session'

export default function AuthRecovery({ reset = false }) {
  const [searchParams] = useSearchParams()
  const heading = useRef(null)
  const returnTo = new URLSearchParams()
  const destination = safeDestination(searchParams.get('next'))
  if (destination) returnTo.set('next', destination)
  if (searchParams.has('expired')) returnTo.set('expired', '1')

  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [reset])

  return (
    <AuthFrame>
      <div className="auth-mode">
        <header className="account-heading">
          <h1 id="account-title" tabIndex={-1} ref={heading}>
            <PixelHeading>{reset ? 'Reset password' : 'Forgot password?'}</PixelHeading>
          </h1>
          <p>Check your browser or password manager for your saved BriefReady password.</p>
        </header>
        <div className="account-notice auth-recovery-notice" role="note">
          <CircleAlert size={17} aria-hidden="true" />
          <div>
            <strong>Password reset is unavailable</strong>
            <p>BriefReady doesn’t currently send password-reset emails.</p>
          </div>
        </div>
        <Link className="button primary auth-return" to={{ pathname: '/login', search: returnTo.toString() }}>
          <ArrowLeft size={16} aria-hidden="true" />Back to sign in
        </Link>
      </div>
    </AuthFrame>
  )
}
