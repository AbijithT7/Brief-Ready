import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Menu as MenuIcon, PenLine, X } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { EXAMPLE_ID } from '../data/example'
import AccountMenu from './AccountMenu'
import BrandLogo from './BrandLogo'
import './GlobalHeader.css'

export default function GlobalHeader() {
  const { pathname, hash, key } = useLocation()
  const { isAuthenticated, isDemo, isLoading } = useAuth()
  const [menu, setMenu] = useState({ key, open: false })
  const navRef = useRef(null)
  const toggleRef = useRef(null)
  const exploreRef = useRef(null)
  const menuOpen = menu.key === key && menu.open
  const isExamplePath = pathname === `/analyses/${EXAMPLE_ID}` || pathname === '/example'
  const isWorkspacePath = pathname === '/workspace' || pathname === '/account'
    || (pathname.startsWith('/analyses/') && !isExamplePath)
  const startPath = isDemo ? '/workspace' : '/new'
  const startLabel = isDemo ? 'Explore demo' : 'Start a Brief'

  if (menu.key !== key) setMenu({ key, open: false })

  function setOpen(open) {
    setMenu({ key, open })
  }

  useEffect(() => {
    if (!menuOpen) return
    navRef.current?.querySelector('a')?.focus()
    const close = event => {
      if (!navRef.current?.contains(event.target) && !toggleRef.current?.contains(event.target)) setMenu({ key, open: false })
    }
    const escape = event => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        setMenu({ key, open: false })
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [menuOpen, key])

  useEffect(() => {
    function closeExplore(event) {
      const explore = exploreRef.current
      if (explore?.open && !explore.contains(event.target)) explore.open = false
    }
    document.addEventListener('pointerdown', closeExplore)
    return () => document.removeEventListener('pointerdown', closeExplore)
  }, [])

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="global-header">
        <div className="global-header-inner">
          <Link to="/" className="global-header-brand" aria-label="BriefReady home">
            <BrandLogo />
          </Link>
          <div
            ref={navRef}
            id="primary-nav"
            className={`global-header-panel${menuOpen ? ' open' : ''}`}
            onClick={event => {
              if (!event.target.closest('a')) return
              if (exploreRef.current) exploreRef.current.open = false
              setOpen(false)
            }}
          >
            <nav className="global-header-nav" aria-label="Main navigation">
              <NavLink to="/workspace" className={() => (isWorkspacePath ? 'active' : '')}
                aria-current={isWorkspacePath ? 'page' : undefined}>Workspace</NavLink>
              <NavLink to="/library">Brief Library</NavLink>
            </nav>
            <details className="global-header-explore" ref={exploreRef} key={key} onKeyDown={event => {
              if (event.key !== 'Escape' || !event.currentTarget.open) return
              event.preventDefault()
              event.currentTarget.open = false
              event.currentTarget.querySelector('summary')?.focus()
            }}>
              <summary>Explore <ChevronDown size={14} aria-hidden="true" /></summary>
              <nav className="global-header-explore-links" aria-label="Explore BriefReady">
                <Link to="/#how-it-works" className={pathname === '/' && hash === '#how-it-works' ? 'active' : ''}
                  aria-current={pathname === '/' && hash === '#how-it-works' ? 'location' : undefined}>How it works</Link>
                <NavLink to={`/analyses/${EXAMPLE_ID}`} className={isExamplePath ? 'active' : ''}
                  aria-current={isExamplePath ? 'page' : undefined}>
                  Example brief
                </NavLink>
              </nav>
            </details>
            <div className={`global-header-actions${isLoading ? ' is-loading' : ''}`} aria-busy={isLoading}>
              {isAuthenticated ? (
                <>
                  <Link to={startPath} className="button primary global-header-start">
                    <PenLine size={15} aria-hidden="true" />{startLabel}
                  </Link>
                  <AccountMenu />
                </>
              ) : (
                <>
                  <Link to="/login" className="button global-header-sign-in">Sign in</Link>
                  <Link to="/register" className="button secondary">Sign up</Link>
                </>
              )}
            </div>
          </div>
          <button
            ref={toggleRef}
            type="button"
            className="global-header-toggle"
            aria-expanded={menuOpen}
            aria-controls="primary-nav"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setOpen(!menuOpen)}
          >
            {menuOpen ? <X size={19} /> : <MenuIcon size={19} />}
          </button>
        </div>
      </header>
    </>
  )
}
