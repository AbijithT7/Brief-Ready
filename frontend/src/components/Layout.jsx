import { useEffect, useRef, useState } from 'react'
import { BookOpen, Eye, FolderKanban, Menu as MenuIcon, PenLine, X } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { EXAMPLE_ID } from '../data/example'
import AccountMenu from './AccountMenu'
import BrandLogo from './BrandLogo'
import GuideMascot from './GuideMascot'

export default function Layout() {
  const { pathname, key } = useLocation()
  const { user, isAuthenticated, isDemo, isLoading } = useAuth()
  const [openFor, setOpenFor] = useState(null)
  const menuOpen = openFor === key
  const navRef = useRef(null)
  const toggleRef = useRef(null)

  useEffect(() => {
    if (pathname !== '/') window.scrollTo(0, 0)
  }, [pathname])

  useEffect(() => {
    if (!menuOpen) return
    const close = event => {
      if (!navRef.current?.contains(event.target) && !toggleRef.current?.contains(event.target)) setOpenFor(null)
    }
    const escape = event => {
      if (event.key === 'Escape') {
        setOpenFor(null)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [menuOpen])

  // The imported Mosaic landing page owns its full-bleed header and footer.
  if (pathname === '/') return <Outlet />

  const isExamplePath = pathname === `/analyses/${EXAMPLE_ID}` || pathname === '/example'
  const isWorkspacePath = pathname === '/workspace' || pathname === '/account'
    || (pathname.startsWith('/analyses/') && !isExamplePath)

  return (
    <div className="app-shell">
      <div className="tiled-backdrop" aria-hidden="true" />
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <div className="shell topbar-inner">
          <Link to="/" className="brand" aria-label="BriefReady home">
            <BrandLogo />
          </Link>
          <nav ref={navRef} id="primary-nav" className={'main-nav' + (menuOpen ? ' open' : '')} aria-label="Main navigation"
            onClick={event => { if (event.target.closest('a')) setOpenFor(null) }}>
            {!isDemo && <NavLink to="/new" className={({ isActive }) => (isActive ? 'active' : '')}>
              <PenLine size={15} />{isAuthenticated ? 'New brief' : 'Start a brief'}
            </NavLink>}
            <NavLink to="/workspace" className={() => (isWorkspacePath ? 'active' : '')}>
              <FolderKanban size={15} />Workspace
            </NavLink>
            <NavLink to={`/analyses/${EXAMPLE_ID}`} className={() => (isExamplePath ? 'active' : '')}>
              <Eye size={15} />Example brief
            </NavLink>
            <NavLink to="/library" className={({ isActive }) => (isActive ? 'active' : '')}>
              <BookOpen size={15} />Brief library
            </NavLink>
            {!isAuthenticated && !isLoading && <Link to="/login" className="nav-sign-in">Sign in</Link>}
          </nav>
          <div className="topbar-actions">
            {isAuthenticated && <AccountMenu />}
            <button
              ref={toggleRef}
              type="button"
              className="nav-toggle"
              aria-expanded={menuOpen}
              aria-controls="primary-nav"
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
              onClick={() => setOpenFor(menuOpen ? null : key)}
            >
              {menuOpen ? <X size={19} /> : <MenuIcon size={19} />}
            </button>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="shell main-content">
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="shell footer-inner">
          <div className="footer-brand">
            <BrandLogo compact />
            <span>Client messages in. Clear briefs out.</span>
          </div>
          <nav className="footer-links" aria-label="Footer navigation">
            <Link to="/new">Start with a message</Link>
            <Link to={`/analyses/${EXAMPLE_ID}`}>See an example brief</Link>
            <Link to="/workspace">Open the workspace</Link>
            <Link to="/library">Brief library</Link>
          </nav>
        </div>
      </footer>
      <GuideMascot key={pathname + ':' + (user?.owner || 'public')} />
    </div>
  )
}
