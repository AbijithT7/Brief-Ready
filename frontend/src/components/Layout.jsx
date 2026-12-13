import { useEffect } from 'react'
import { BookOpen, FlaskConical, PenLine } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { EXAMPLE_ID } from '../data/example'
import { mockMode } from '../services/api'

export default function Layout() {
  const { pathname } = useLocation()
  const demo = mockMode || pathname === `/analyses/${EXAMPLE_ID}`
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  if (pathname === '/') return <Outlet />
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <div className="shell topbar-inner">
          <Link to="/" className="brand" aria-label="BriefReady home">
            <img src="/favicon.svg" width="35" height="35" alt="" />
            <span>Brief<span className="brand-light">Ready</span></span>
          </Link>
          <nav className="main-nav" aria-label="Main navigation">
            <NavLink to="/" end><PenLine size={16} /> New brief</NavLink>
            <NavLink to="/library"><BookOpen size={16} /> Brief library</NavLink>
          </nav>
          <span className={'mode-indicator ' + (demo ? 'demo' : 'live')}>
            {demo ? <FlaskConical size={14} /> : <span className="live-dot" />}
            {demo ? 'Demo mode' : 'API mode'}
          </span>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="shell main-content"><Outlet /></main>
    </>
  )
}
