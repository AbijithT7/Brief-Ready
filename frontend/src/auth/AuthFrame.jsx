import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrieflyAvatar from '../components/BrieflyAvatar'
import { EXAMPLE_ID } from '../data/example'
import '../styles/auth.css'

export default function AuthFrame({ children, aside }) {
  return (
    <div className="app-shell auth-shell">
      <div className="tiled-backdrop" aria-hidden="true" />
      <div className="auth-frame">
        <main id="main-content" className="auth-card" aria-labelledby="account-title" data-ui>
          <div className="auth-content">
            <Link to="/" className="back-link auth-home"><ArrowLeft size={15} aria-hidden="true" />Back to home</Link>
            {children}
          </div>
          <aside className="auth-aside">
            <div className="auth-mascot">
              <BrieflyAvatar mood="welcome" size={152} decorative />
            </div>
            {aside ?? (
              <div className="auth-preview">
                <h2>See what a clear brief looks like</h2>
                <p>Explore a sample project with requirements, client questions, and a deliverables checklist.</p>
                <Link className="button secondary" to={`/analyses/${EXAMPLE_ID}`}>
                  Open an example brief <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </div>
            )}
          </aside>
        </main>
      </div>
    </div>
  )
}
