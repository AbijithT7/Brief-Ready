import { useState } from 'react'
import { ArrowLeft, FolderKanban, Library, LogOut } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import PixelHeading from '../components/PixelHeading'

export default function AccountSettings() {
  const { user, isDemo, logout } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function signOut() {
    setBusy(true)
    setError('')
    try {
      if (await logout()) navigate('/login', { replace: true })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-stack narrow-stack">
      <Link to="/workspace" className="back-link"><ArrowLeft size={15} />My workspace</Link>
      <div className="page-title-row">
        <div>
          <h1><PixelHeading>Account settings</PixelHeading></h1>
          <p>Your BriefReady account and session details.</p>
        </div>
      </div>
      <section className="panel account-settings-panel">
        <dl>
          <div><dt>Email</dt><dd>{user?.email || (isDemo ? 'Demo account' : 'Personal account')}</dd></div>
          <div><dt>Account type</dt><dd>{isDemo ? 'Demo' : 'Personal'}</dd></div>
          <div>
            <dt>Session</dt>
            <dd>Signed in securely in this browser. Signing out invalidates this session.</dd>
          </div>
        </dl>
        {isDemo && (
          <p className="demo-notice">
            Demo accounts can explore sample projects. Sign out to create a personal account and analyse new messages.
          </p>
        )}
        <div className="inline-actions account-settings-actions">
          <Link to="/workspace" className="button secondary"><FolderKanban size={15} />My Workspace</Link>
          <Link to="/library" className="button secondary"><Library size={15} />My Projects</Link>
          <button type="button" className="button primary" onClick={signOut} disabled={busy}><LogOut size={15} />{busy ? 'Signing out…' : 'Sign out'}</button>
        </div>
        {error && <p className="account-error" role="alert">{error}</p>}
      </section>
    </div>
  )
}
