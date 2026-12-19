import { useEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { EXAMPLE_ID } from '../data/example'
import BrandLogo from './BrandLogo'
import BrieflyChat from './BrieflyChat'

export default function Layout() {
  const { pathname } = useLocation()

  useEffect(() => {
    if (pathname !== '/') window.scrollTo(0, 0)
  }, [pathname])

  if (pathname === '/') return <Outlet />

  return (
    <div className="app-shell">
      <div className="tiled-backdrop" aria-hidden="true" />
      <main id="main-content" tabIndex={-1} className="shell main-content">
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="shell footer-inner">
          <Link to="/" className="footer-brand"><BrandLogo compact /></Link>
          <nav className="footer-links" aria-label="Footer navigation">
            <Link to={`/analyses/${EXAMPLE_ID}`}>Example brief</Link>
            <Link to="/#how-it-works">How it works</Link>
          </nav>
        </div>
      </footer>
      <BrieflyChat />
    </div>
  )
}
