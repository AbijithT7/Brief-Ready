import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, FolderKanban, Library, LogOut, Settings, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

function initialsFor(user) {
  const source = (user?.email || '').split('@')[0].replace(/[^a-zA-Z0-9]+/g, ' ').trim()
  if (!source) return 'BR'
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

export default function AccountMenu({ className = '' }) {
  const { user, isDemo, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const focusEnd = useRef(false)
  const menuId = useId()
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    const onPointerDown = event => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
    }
    const items = rootRef.current?.querySelectorAll('[role="menuitem"]')
    items?.[focusEnd.current ? items.length - 1 : 0]?.focus()
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  if (!user) return null

  function handleKeys(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      buttonRef.current?.focus()
      return
    }
    const items = [...rootRef.current.querySelectorAll('[role="menuitem"]')]
    const current = items.indexOf(document.activeElement)
    const destinations = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current + items.length - 1) % items.length,
      Home: 0,
      End: items.length - 1,
    }
    if (destinations[event.key] === undefined) return
    event.preventDefault()
    items[destinations[event.key]]?.focus()
  }

  async function signOut() {
    if (busy) return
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

  const label = isDemo ? 'Demo' : 'Personal'

  return (
    <div className={'account-menu ' + className} ref={rootRef}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}>
      <button
        ref={buttonRef}
        type="button"
        className="account-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account menu (${label})`}
        onClick={() => { focusEnd.current = false; setOpen(value => !value) }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            focusEnd.current = event.key === 'ArrowUp'
            setOpen(true)
          }
        }}
      >
        <span className="account-avatar" aria-hidden="true">{initialsFor(user)}</span>
        <ChevronDown size={13} className="account-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div id={menuId} className="account-dropdown" role="menu" aria-label="Account menu" onKeyDown={handleKeys}>
          <div className="account-summary">
            <span className="account-email">{user.email || (isDemo ? 'Demo account' : 'Personal account')}</span>
            <span className={'account-badge' + (isDemo ? ' demo' : '')}>{label}</span>
          </div>
          <Link role="menuitem" tabIndex={-1} className="account-item" to="/workspace" onClick={() => setOpen(false)}>
            <FolderKanban size={15} />My Workspace
          </Link>
          <Link role="menuitem" tabIndex={-1} className="account-item" to="/library" onClick={() => setOpen(false)}>
            <Library size={15} />My Projects
          </Link>
          <Link role="menuitem" tabIndex={-1} className="account-item" to="/account" onClick={() => setOpen(false)}>
            <Settings size={15} />Account Settings
          </Link>
          <div className="account-type-row" role="note" aria-label={`Account type: ${label}`}>
            <UserRound size={15} /><span>Account type: <strong>{label}</strong></span>
          </div>
          <div className="account-separator" role="separator" />
          {error && <p className="account-error" role="alert">{error}</p>}
          <button role="menuitem" tabIndex={-1} type="button" aria-disabled={busy} className="account-item account-signout" onClick={signOut}>
            <LogOut size={15} />{busy ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  )
}
