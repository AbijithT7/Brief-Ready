import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, CircleAlert, FolderKanban, Library, LoaderCircle, LogOut, Settings } from 'lucide-react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useMenuViewport } from '../hooks/useMenuViewport'
import '../styles/account.css'

export function AccountAvatar({ user }) {
  const source = (user?.email || '').split('@')[0].replace(/[^a-zA-Z0-9]+/g, ' ').trim()
  const parts = source.split(/\s+/)
  const initials = parts.length > 1 ? parts[0][0] + parts[1][0] : source.slice(0, 2)
  return <span className="account-avatar" aria-hidden="true">{initials.toUpperCase() || 'BR'}</span>
}

export default function AccountMenu({ className = '' }) {
  const { user, isDemo, logout } = useAuth()
  const { key } = useLocation()
  const navigate = useNavigate()
  const [menu, setMenu] = useState({ key, open: false })
  const open = menu.key === key && menu.open
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const dropdownRef = useRef(null)
  const focusEnd = useRef(false)
  const menuId = useId()
  useMenuViewport(open, buttonRef, dropdownRef)

  if (menu.key !== key) setMenu({ key, open: false })

  function setOpen(next) { setMenu({ key, open: next }) }

  useEffect(() => {
    if (!open) return
    const onPointerDown = event => {
      if (!rootRef.current?.contains(event.target)) setMenu({ key, open: false })
    }
    const items = rootRef.current?.querySelectorAll('[role="menuitem"]')
    if (items?.length) items[focusEnd.current ? items.length - 1 : 0].focus()
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [key, open])

  if (!user) return null

  function closeAndFocus() {
    setOpen(false)
    buttonRef.current?.focus()
  }

  function handleKeys(event) {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeAndFocus()
      return
    }
    if (event.key === 'Tab') {
      // Let the browser continue in the header's tab order from the trigger.
      closeAndFocus()
      return
    }
    if (event.target === buttonRef.current) return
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

  function openFromArrow(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    focusEnd.current = event.key === 'ArrowUp'
    if (!open) {
      setOpen(true)
      return
    }
    const items = rootRef.current.querySelectorAll('[role="menuitem"]')
    items[focusEnd.current ? items.length - 1 : 0]?.focus()
  }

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

  const label = isDemo ? 'Demo' : 'Personal'
  return (
    <div className={`account-menu ${className}`} ref={rootRef} onKeyDown={handleKeys}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}>
      <button ref={buttonRef} type="button" className="account-trigger"
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        aria-label={`Account menu (${label})`}
        onClick={() => { focusEnd.current = false; setOpen(!open) }}
        onKeyDown={openFromArrow}>
        <AccountAvatar user={user} />
        <ChevronDown size={14} className="account-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="account-dropdown" ref={dropdownRef}>
          <div className="account-summary">
            <AccountAvatar user={user} />
            <div>
              <span className="account-email">{user.email || `${label} account`}</span>
              <span className={`account-badge${isDemo ? ' demo' : ''}`}>{label} account</span>
            </div>
          </div>
          <div id={menuId} className="account-menu-items" role="menu" aria-label="Account menu">
            <NavLink role="menuitem" tabIndex={-1} className="account-item" to="/workspace" onClick={closeAndFocus}>
              <FolderKanban size={16} aria-hidden="true" />My Workspace
            </NavLink>
            <NavLink role="menuitem" tabIndex={-1} className="account-item" to="/library" onClick={closeAndFocus}>
              <Library size={16} aria-hidden="true" />My Projects
            </NavLink>
            <NavLink role="menuitem" tabIndex={-1} className="account-item" to="/account" onClick={closeAndFocus}>
              <Settings size={16} aria-hidden="true" />Account Settings
            </NavLink>
            <div className="account-separator" role="separator" />
            <button role="menuitem" tabIndex={-1} type="button" aria-disabled={busy} className="account-item account-signout" onClick={signOut}>
              {busy ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <LogOut size={16} aria-hidden="true" />}
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
          {error && <p className="account-error" role="alert"><CircleAlert size={16} aria-hidden="true" />{error}</p>}
        </div>
      )}
    </div>
  )
}
