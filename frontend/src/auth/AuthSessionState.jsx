import { useEffect, useRef } from 'react'
import { CircleAlert, LoaderCircle, RotateCcw } from 'lucide-react'
import '../styles/auth.css'

export function AuthSkeleton({ demo = false, label }) {
  return (
    <div className={`auth-skeleton${demo ? ' auth-skeleton-demo' : ''}`} role="status">
      <p><LoaderCircle size={16} className="spin" aria-hidden="true" />{label}</p>
      <div className="auth-skeleton-fields" aria-hidden="true"><span /><span />{!demo && <span />}</div>
    </div>
  )
}

export default function AuthSessionState({
  loading = false,
  retry,
  message = 'We couldn’t verify your session. Check your connection and try again.',
}) {
  const heading = useRef(null)
  const wasLoading = useRef(loading)
  useEffect(() => {
    if (wasLoading.current && !loading) heading.current?.focus({ preventScroll: true })
    wasLoading.current = loading
  }, [loading])

  return (
    <section className="auth-session" aria-label="Session status" data-ui>
      {loading ? <AuthSkeleton label="Restoring your session…" /> : (
        <>
          <CircleAlert className="auth-session-icon" size={22} aria-hidden="true" />
          <h2 ref={heading} tabIndex={-1}>Session unavailable</h2>
          <p role="alert">{message}</p>
          <button type="button" className="button secondary" onClick={retry}>
            <RotateCcw size={16} aria-hidden="true" />Try again
          </button>
        </>
      )}
    </section>
  )
}
