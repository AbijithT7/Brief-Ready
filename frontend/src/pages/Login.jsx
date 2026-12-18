import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import BrandLogo from '../components/BrandLogo'
import { Loading } from '../components/States'
import { request } from '../services/api'
import { safeDestination } from '../services/session'

function authError(status, register) {
  if (status === 429) return 'Too many attempts. Wait a moment and try again.'
  if (register && status === 409) return 'This email is unavailable. Sign in or use a different email.'
  if (register && status === 422) return 'Enter a valid email and a password of at least 12 characters.'
  if (!register && (status === 401 || status === 422)) return 'Email or password is incorrect.'
  return register
    ? 'We couldn’t create your account. Please try again.'
    : 'We couldn’t sign you in. Please try again.'
}

export default function Login({ initialRegister = false }) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { status, login } = useAuth()
  const [register, setRegister] = useState(initialRegister)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [demo, setDemo] = useState(null)
  const [demoLoading, setDemoLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const destination = safeDestination(searchParams.get('next')) || '/workspace'

  useEffect(() => {
    const controller = new AbortController()
    if (status === 'loading' || status === 'authenticated') return
    request('/api/auth/demo', { signal: controller.signal })
      .then(data => {
        if (data?.email && data?.password) setDemo(data)
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setDemoLoading(false)
      })
    return () => controller.abort()
  }, [status])

  if (status === 'authenticated' && !busy) {
    return <Navigate to={destination} replace />
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || status === 'loading') return
    setBusy(true)
    setError('')
    try {
      const data = await request(register ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST', body: { email, password },
      })
      login(data)
      navigate(destination, { replace: true })
    } catch (failure) {
      setError(authError(failure.status, register))
      setBusy(false)
    }
  }

  function switchMode() {
    setRegister(!register)
    setPassword('')
    setError('')
  }

  function fillDemoCredentials() {
    setEmail(demo.email)
    setPassword(demo.password)
    setError('')
  }

  return (
    <div className="app-shell account-shell">
      <div className="tiled-backdrop" aria-hidden="true" />
      <main className="panel account-panel" aria-labelledby="account-title">
        <header className="account-heading">
          <Link to="/" className="brand" aria-label="BriefReady home"><BrandLogo compact /></Link>
          <h1 id="account-title">{register ? 'Create your account' : 'Sign in to BriefReady'}</h1>
          {!register && searchParams.has('expired') && <p>Your session expired. Sign in to continue.</p>}
          {!register && searchParams.get('next') && (
            <p>Sign in to continue to your requested page.</p>
          )}
        </header>
        {status === 'loading' ? <Loading>Restoring your session…</Loading> : <>
        <form className="account-form" onSubmit={submit}>
          <label>
            Email
            <input type="email" name="email" autoComplete="username" required maxLength={254}
              value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          <label>
            Password
            <input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'}
              required minLength={register ? 12 : 1} maxLength={256}
              placeholder={register ? 'At least 12 characters' : undefined}
              value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          {error && <p className="account-error" role="alert">{error}</p>}
          <button type="submit" className="button primary" disabled={busy}>
            {register ? (busy ? 'Creating account…' : 'Create account') : (busy ? 'Signing in…' : 'Sign in')}
          </button>
        </form>
        {!register && (
          <section className="account-demo" aria-labelledby="demo-title">
            <h2 id="demo-title">Demo Credentials</h2>
            {demo ? (
              <dl>
                <div><dt>Demo email:</dt><dd>{demo.email}</dd></div>
                <div><dt>Demo password:</dt><dd>{demo.password}</dd></div>
              </dl>
            ) : <p role="status">{demoLoading ? 'Loading demo credentials…' : 'Demo credentials are currently unavailable.'}</p>}
            <button type="button" className="button secondary" disabled={busy || !demo} onClick={fillDemoCredentials}>
              Fill Demo Credentials
            </button>
          </section>
        )}
        <button type="button" className="button account-switch" disabled={busy} onClick={switchMode}>
          {register ? 'Use an existing account' : 'Register with your email'}
        </button>
        </>}
      </main>
    </div>
  )
}
