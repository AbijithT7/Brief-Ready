import { ArrowRight, ArrowUpRight, BookOpen, FolderKanban, PenLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import PixelHeading from '../components/PixelHeading'
import { EmptyState, ErrorMessage, Loading } from '../components/States'
import { EXAMPLE_ID } from '../data/example'
import { useResource } from '../hooks/useResource'
import { listAnalyses } from '../services/api'

const formatDate = value => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Unknown date'

function displayName(user) {
  const local = (user?.email || '').split('@')[0]
  if (!local) return 'there'
  return local.replace(/[._-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
}

export default function WorkspaceHub() {
  const { user, isDemo } = useAuth()
  const { data, loading, error, retry } = useResource(listAnalyses)
  const briefs = [...(data || [])].sort((a, b) =>
    (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '')
  )
  const reviewedCount = briefs.filter(brief => {
    const items = brief.items || []
    return items.length > 0 && items.every(row => row.user_status !== 'pending')
  }).length

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div>
          <h1><PixelHeading>Workspace</PixelHeading></h1>
          <p>Start a new brief or continue reviewing your saved projects.</p>
        </div>
        <div className="inline-actions">
          <Link to="/library" className="button secondary"><BookOpen size={15} />Brief Library</Link>
          {isDemo
            ? <Link to="/library" className="button primary"><FolderKanban size={15} />Explore demo projects</Link>
            : <Link to="/new" className="button primary"><PenLine size={15} />Start a New Brief</Link>}
        </div>
      </div>

      <section className="panel dashboard-welcome" aria-label="Workspace overview">
        <div>
          <h2>Welcome back, {displayName(user)}</h2>
          <p>
            {isDemo
              ? 'You are signed in with a Demo account. Explore the sample projects below; sign out to create a personal account for new briefs.'
              : 'Your recent projects, saved reviews and open questions are ready. Pick up where you left off or start a new brief.'}
          </p>
        </div>
        <dl className="dashboard-stats">
          <div><dt>Saved projects</dt><dd>{briefs.length}</dd></div>
          <div><dt>Fully reviewed</dt><dd>{reviewedCount}</dd></div>
          <div><dt>Account type</dt><dd>{isDemo ? 'Demo' : 'Personal'}</dd></div>
        </dl>
        {isDemo && (
          <div className="dashboard-demo-note">
            <span className="account-badge demo">Demo account</span>
            <Link to={`/analyses/${EXAMPLE_ID}`} className="text-button">Explore the public example brief <ArrowUpRight size={14} /></Link>
          </div>
        )}
      </section>

      {error && <ErrorMessage message={error} retry={retry} />}

      <section className="panel" aria-labelledby="recent-projects-title">
        <div className="panel-heading">
          <div className="icon-heading">
            <span className="icon-tile"><FolderKanban size={18} /></span>
            <h2 id="recent-projects-title"><PixelHeading>Recent projects</PixelHeading></h2>
          </div>
          <span className="count">{briefs.length} saved</span>
        </div>
        <div className="dashboard-projects-body">
          {loading ? (
            <Loading>Loading saved workspaces…</Loading>
          ) : error ? null : briefs.length ? (
            <div className="workspace-list">
              {briefs.map((brief, idx) => {
                const items = brief.items || []
                const reviewed = items.filter(i => i.user_status !== 'pending').length
                const openQuestions = (brief.questions || []).filter(q => q.resolution !== 'resolved').length
                const deliverables = (brief.checklist || []).length
                const status = items.length === 0
                  ? (brief.demo_kind === 'draft' ? 'Draft' : 'No requirements')
                  : reviewed === items.length
                    ? 'Reviewed'
                    : reviewed > 0
                      ? 'In review'
                      : 'Awaiting review'
                return (
                  <article className="library-row" key={brief.analysis_id}>
                    <div className="flex-1 min-w-0">
                      <div className="workspace-row-head">
                        <h2><Link to={`/analyses/${brief.analysis_id}`} state={{ from: '/workspace' }}>{brief.project_name}</Link></h2>
                        {idx === 0 && <span className="count">Latest</span>}
                        <span className="project-status-badge">{status}</span>
                      </div>
                      <p>
                        Updated {formatDate(brief.updated_at || brief.created_at)} · {reviewed}/{items.length} requirements reviewed · {openQuestions} open question(s) · {deliverables} deliverable(s)
                      </p>
                    </div>
                    <div className="inline-actions">
                      <Link
                        className={idx === 0 ? 'button primary small' : 'button secondary small'}
                        to={`/analyses/${brief.analysis_id}`}
                        state={{ from: '/workspace' }}
                      >
                        {reviewed < items.length ? 'Resume project' : 'Open workspace'}<ArrowRight size={14} />
                      </Link>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <EmptyState
              icon={FolderKanban}
              title="No saved briefs in your workspace yet"
              action={
                <div className="inline-actions">
                  <Link to="/new" className="button primary"><PenLine size={15} />Start a Brief</Link>
                  <Link to="/library" className="button secondary"><BookOpen size={15} />Brief Library</Link>
                </div>
              }
            >
              Start with a client message to generate your first project brief, or inspect the interactive example.
            </EmptyState>
          )}
        </div>
      </section>

      <div className="dashboard-quick-links">
        <Link className="library-example" to="/library">
          <span>Brief Library — search, rename, delete or resume saved projects</span>
          <ArrowUpRight size={16} />
        </Link>
        <Link className="library-example" to={`/analyses/${EXAMPLE_ID}`}>
          <span>See an example brief (opens without creating a saved project)</span>
          <ArrowUpRight size={16} />
        </Link>
      </div>
    </div>
  )
}
