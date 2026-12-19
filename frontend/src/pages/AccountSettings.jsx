import { useState } from 'react'
import { ArrowLeft, Check, CircleAlert, Library, LoaderCircle, LogOut, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { AccountAvatar } from '../components/AccountMenu'
import PixelHeading from '../components/PixelHeading'

export default function AccountSettings() {
  const { user, isDemo, logout } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function signOut() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (await logout()) navigate('/login', { replace: true, state: { signedOut: true } })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-stack account-settings">
      <Link to="/workspace" className="back-link"><ArrowLeft size={16} aria-hidden="true" />My workspace</Link>
      <div className="page-title-row">
        <div>
          <h1><PixelHeading>Account settings</PixelHeading></h1>
          <p>Your BriefReady account and session details.</p>
        </div>
      </div>
      <div className="account-settings-grid">
        <section className="panel account-settings-panel" aria-labelledby="profile-heading">
          <header className="account-settings-heading">
            <AccountAvatar user={user} />
            <h2 id="profile-heading">Profile</h2>
          </header>
          <dl className="account-details">
            <div><dt>Email</dt><dd>{user?.email || 'Unavailable'}</dd></div>
            <div>
              <dt>Account type</dt>
              <dd><span className={`account-badge${isDemo ? ' demo' : ''}`}>{isDemo ? 'Demo' : 'Personal'}</span></dd>
            </div>
          </dl>
          {isDemo && <p className="demo-notice">
            Demo accounts can explore sample projects. Sign out to create a personal account and analyse new messages.
          </p>}
          <Link to="/library" className="button secondary"><Library size={16} aria-hidden="true" />My Projects</Link>
        </section>
        <section className="panel account-settings-panel" aria-labelledby="session-heading">
          <header className="account-settings-heading">
            <div className="account-icon"><ShieldCheck size={21} aria-hidden="true" /></div>
            <h2 id="session-heading">Session</h2>
          </header>
          <div className="account-session-detail">
            <p className="account-success"><Check size={16} aria-hidden="true" />Signed in on this browser</p>
            <p>Signing out ends your current session.</p>
          </div>
          <button type="button" className="button secondary account-signout-button" onClick={signOut} disabled={busy}
            data-progress aria-busy={busy}>
            {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <LogOut size={16} aria-hidden="true" />}
            {busy ? 'Signing out…' : 'Sign out'}
          </button>
          {busy && <p className="sr-only" role="status">Signing out…</p>}
          {error && <p className="account-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{error}</p>}
        </section>
      </div>
    </div>
  )
}
