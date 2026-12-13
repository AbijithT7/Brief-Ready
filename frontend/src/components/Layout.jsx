import { useEffect } from 'react'
import { BookOpen, Eye, FolderKanban, PenLine } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { EXAMPLE_ID } from '../data/example'
import BrandLogo from './BrandLogo'
import GuideMascot from './GuideMascot'

export default function Layout() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // The imported Mosaic landing page owns its full-bleed header and footer.
  if (pathname === '/') return <Outlet />

  const isExamplePath = pathname === `/analyses/${EXAMPLE_ID}` || pathname === '/example'
  const isNewBriefPath = pathname === '/new'
  const isWorkspacePath = pathname === '/workspace' || (pathname.startsWith('/analyses/') && !isExamplePath)

  return (
    <div className="app-shell">
      <div className="tiled-backdrop" aria-hidden="true" />
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <div className="shell topbar-inner">
          <Link to="/" className="brand" aria-label="BriefReady home">
            <BrandLogo />
          </Link>
          <nav className="main-nav" aria-label="Main navigation">
            <NavLink to="/" end className={() => (isNewBriefPath ? 'active' : '')}>
              <PenLine size={15} />New brief
            </NavLink>
            <NavLink to="/workspace" className={() => (isWorkspacePath ? 'active' : '')}>
              <FolderKanban size={15} />Workspace
            </NavLink>
            <NavLink to={`/analyses/${EXAMPLE_ID}`} className={() => (isExamplePath ? 'active' : '')}>
              <Eye size={15} />Example brief
            </NavLink>
            <NavLink to="/library">
              <BookOpen size={15} />Brief library
            </NavLink>
          </nav>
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
      <GuideMascot />
    </div>
  )
}
