import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, Check, CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import AuthFrame from '../auth/AuthFrame'
import { AuthSkeleton } from '../auth/AuthSessionState'
import StateIcon from '../components/StateIcon'
import PixelHeading from '../components/PixelHeading'
import { request } from '../services/api'
import { safeDestination } from '../services/session'
import { magnetize, resetPointerMotion } from '../utils/motion'
import '../styles/account.css'

function authError(status, register) {
  if (status === 429) return 'Too many attempts. Wait a moment and try again.'
  if (register && status === 409) return 'This email is unavailable. Sign in or use a different email.'
  if (register && status === 422) return 'Enter a valid email and a password of at least 12 characters.'
  if (!register && (status === 401 || status === 422)) return 'Email or password is incorrect.'
  return register
    ? 'We couldn’t create your account. Please try again.'
    : 'We couldn’t sign you in. Please try again.'
}

function passwordChecks(password, email) {
  return [
    { label: 'At least 12 characters', met: password.trim().length >= 12, error: 'Choose a password with at least 12 characters.' },
    { label: 'No spaces at either end', met: password === password.trim(), error: 'Remove spaces from the start or end of your password.' },
    { label: 'Different from your email address', met: password.trim().toLowerCase() !== email.trim().toLowerCase(), error: 'Choose a password different from your email address.' },
  ]
}

export default function Login({ initialRegister = false }) {
  const [searchParams] = useSearchParams()
  const { state, search } = useLocation()
  const navigate = useNavigate()
  const { status, login } = useAuth()
  const [register, setRegister] = useState(initialRegister)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [demo, setDemo] = useState(null)
  const [demoLoading, setDemoLoading] = useState(true)
  const [demoAttempt, setDemoAttempt] = useState(0)
  const [demoFilled, setDemoFilled] = useState(false)
  const [action, setAction] = useState(null)
  const [demoError, setDemoError] = useState('')
  const busy = Boolean(action)
  const signingInToDemo = action === 'demo'
  const signingInWithCredentials = action === 'credentials'
  const submitLabel = register
    ? (signingInWithCredentials ? 'Creating account…' : 'Create account')
    : (signingInWithCredentials ? 'Signing in…' : 'Sign in')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const emailId = useId()
  const passwordId = useId()
  const setupHintId = useId()
  const submitRef = useRef(null)
  const headingRef = useRef(null)
  const focusHeading = useRef(false)
  const submitting = useRef(false)

  const destination = safeDestination(searchParams.get('next')) || '/workspace'
  const checks = register ? passwordChecks(password, email) : []
  const notice = !register && (searchParams.has('expired')
    ? 'Your session expired. Sign in to continue.'
    : status === 'unavailable' ? 'We couldn’t restore your previous session. Sign in to continue.'
      : searchParams.get('next') && 'Sign in to continue to your requested page.')

  useEffect(() => {
    if (status === 'loading' || status === 'authenticated') return
    const controller = new AbortController()
    request('/api/auth/demo', { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return
        setDemo(typeof data?.email === 'string' && data.email && typeof data?.password === 'string' && data.password ? data : null)
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setDemoLoading(false)
      })
    return () => controller.abort()
  }, [status, demoAttempt])

  useEffect(() => {
    if (!focusHeading.current) return
    focusHeading.current = false
    headingRef.current?.focus({ preventScroll: true })
  }, [register])

  if (status === 'authenticated' && !busy) return <Navigate to={destination} replace />

  function updateField(name, value) {
    if (name === 'email') setEmail(value)
    else setPassword(value)
    setError('')
    setDemoFilled(false)
    setFieldErrors(current => ({
      ...current,
      [name]: undefined,
      ...(name === 'email' && register && { password: undefined }),
    }))
  }

  async function submit(event) {
    event.preventDefault()
    if (submitting.current || status === 'loading') return
    const form = event.currentTarget
    const trimmedEmail = email.trim()
    const fields = {}
    if (!trimmedEmail) fields.email = 'Enter your email address.'
    else if (form.elements.email.validity.typeMismatch) fields.email = 'Enter a valid email address.'
    else if (register && demo?.email.toLowerCase() === trimmedEmail.toLowerCase()) {
      fields.email = 'This email is reserved for demo access. Sign in or use another email.'
    }
    if (!password) fields.password = 'Enter your password.'
    else if (register) fields.password = checks.find(check => !check.met)?.error

    setError('')
    setFieldErrors(fields)
    if (fields.email || fields.password) {
      form.elements[fields.email ? 'email' : 'password'].focus()
      return
    }

    submitting.current = true
    setAction('credentials')
    try {
      const data = await request(register ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST', body: { email: trimmedEmail, password },
      })
      login(data)
      navigate(destination, { replace: true })
    } catch (failure) {
      submitting.current = false
      setError(authError(failure.status, register))
      setAction(null)
    }
  }

  function switchMode() {
    focusHeading.current = true
    setRegister(!register)
    setPassword('')
    setShowPassword(false)
    setDemoFilled(false)
    setFieldErrors({})
    setError('')
    setDemoError('')
  }

  function fillDemoCredentials() {
    setEmail(demo.email)
    setPassword(demo.password)
    setShowPassword(false)
    setFieldErrors({})
    setError('')
    setDemoError('')
    setDemoFilled(true)
    submitRef.current?.focus()
  }

  async function startDemo() {
    if (submitting.current || status === 'loading') return
    submitting.current = true
    setAction('demo')
    setError('')
    setDemoError('')
    try {
      const data = await request('/api/auth/demo', { method: 'POST' })
      login(data)
      navigate(destination, { replace: true })
    } catch (failure) {
      setDemoError(failure.status === 503
        ? 'Demo access is unavailable on this server. You can still explore the public example.'
        : authError(failure.status, false))
      setAction(null)
      submitting.current = false
    }
  }

  const demoPanel = !register ? (
    <section className="account-demo" aria-labelledby="demo-title">
      <div>
        <h2 id="demo-title">Demo Credentials</h2>
        <p>Explore sample projects with the demo account.</p>
      </div>
      {demo ? (
        <dl>
          <div><dt>Demo email</dt><dd>{demo.email}</dd></div>
          <div><dt>Demo password</dt><dd>{demo.password}</dd></div>
        </dl>
      ) : demoLoading ? <AuthSkeleton demo label="Loading demo credentials…" /> : (
        <div className="auth-demo-retry">
          <p role="status">Demo credentials are currently unavailable.</p>
          <button type="button" className="auth-text-link" disabled={busy} onClick={() => {
            setDemoLoading(true)
            setDemoAttempt(attempt => attempt + 1)
          }}>Reload credentials</button>
        </div>
      )}
      {demo && <button type="button" className="button secondary" disabled={busy} onClick={fillDemoCredentials}>
        {demoFilled && <Check size={16} aria-hidden="true" />}Fill Demo Credentials
      </button>}
      <button type="button" className="button secondary" disabled={busy} data-progress
        aria-busy={signingInToDemo} onClick={startDemo}>
        {signingInToDemo ? 'Opening demo…' : 'Explore demo'}
        {signingInToDemo ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
      </button>
      {demoError && <p className="account-error" role="alert"><CircleAlert size={16} aria-hidden="true" />{demoError}</p>}
      {demo && <p className={demoFilled ? 'account-success' : 'sr-only'} role="status">
        {demoFilled ? 'Fields filled. Select Sign in to continue.' : ''}
      </p>}
    </section>
  ) : undefined

  return (
    <AuthFrame aside={demoPanel}>
        <div className="auth-mode" key={register ? 'register' : 'login'}>
          <header className="account-heading">
            <h1 id="account-title" tabIndex={-1} ref={headingRef}>
              <PixelHeading>{register ? 'Create your account' : 'Sign in to BriefReady'}</PixelHeading>
            </h1>
            <p>{register ? 'Create a personal workspace for your client briefs.' : 'Pick up where you left off with your client briefs.'}</p>
          </header>
          {status === 'loading' ? <AuthSkeleton label="Restoring your session…" /> : <>
            {notice && <p className="account-notice"><CircleAlert size={17} aria-hidden="true" />{notice}</p>}
            {!register && state?.signedOut && (
              <p className="account-notice account-success" role="status"><Check size={17} aria-hidden="true" />You’re signed out.</p>
            )}
            <form className="account-form" onSubmit={submit} noValidate aria-busy={busy}>
              <div className="account-field">
                <label htmlFor={emailId}>Email</label>
                <input id={emailId} type="email" name="email" autoComplete="username" required maxLength={254}
                  autoCapitalize="none" spellCheck={false} readOnly={busy} value={email}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? `${emailId}-error` : undefined}
                  onChange={event => updateField('email', event.target.value)} />
                {fieldErrors.email && <p id={`${emailId}-error`} className="account-field-error" role="alert">{fieldErrors.email}</p>}
              </div>
              <div className="account-field">
                <div className="auth-password-label">
                  <label htmlFor={passwordId}>Password</label>
                  {!register && (
                    busy ? <span className="auth-text-link" aria-disabled="true">Forgot password?</span>
                      : <Link className="auth-text-link" to={{ pathname: '/forgot-password', search }}>Forgot password?</Link>
                  )}
                </div>
                <div className="password-field">
                  <input id={passwordId} type={showPassword ? 'text' : 'password'} name="password"
                    autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 12 : 1} maxLength={256}
                    autoCapitalize="none" spellCheck={false} readOnly={busy} value={password}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={[fieldErrors.password && `${passwordId}-error`, register && setupHintId].filter(Boolean).join(' ') || undefined}
                    onChange={event => updateField('password', event.target.value)} />
                  <button type="button" className="password-toggle tap-squash" aria-controls={passwordId}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    disabled={busy} onClick={() => setShowPassword(value => !value)}>
                    <StateIcon active={showPassword} inactive={Eye} selected={EyeOff} size={18} />
                  </button>
                </div>
                {fieldErrors.password && <p id={`${passwordId}-error`} className="account-field-error" role="alert">{fieldErrors.password}</p>}
                {register && (
                  <ul id={setupHintId} className="password-rules">
                    {checks.map(({ label, met }) => (
                      <li key={label} data-met={Boolean(password && met)}>
                        {password && met
                          ? <Check size={15} aria-hidden="true" />
                          : <span className="password-rule-dot" aria-hidden="true" />}
                        <span className="sr-only">{password && met ? 'Met: ' : ''}</span>{label}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {error && <p className="account-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{error}</p>}
              <button ref={submitRef} type="submit" className="button primary account-submit" disabled={busy}
                data-progress aria-busy={signingInWithCredentials} onPointerMove={magnetize}
                onPointerLeave={resetPointerMotion} onPointerCancel={resetPointerMotion}>
                <span className="magnetic-label">
                  {submitLabel}
                  {signingInWithCredentials ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
                </span>
              </button>
            </form>
            <p className="sr-only" aria-live="polite">{signingInToDemo ? 'Opening demo…' : signingInWithCredentials ? submitLabel : ''}</p>
            <div className="account-switch-row">
              <span>{register ? 'Already registered?' : 'New to BriefReady?'}</span>
              <button type="button" className="account-switch" disabled={busy} onClick={switchMode}>
                {register ? 'Use an existing account' : 'Register with your email'}
              </button>
            </div>
          </>}
        </div>
    </AuthFrame>
  )
}
