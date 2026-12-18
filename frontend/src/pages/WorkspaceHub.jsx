import { useEffect } from 'react'
import { ArrowRight, ArrowUpRight, BookOpen, FolderKanban, PenLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import BrieflyCallout from '../components/BrieflyCallout'
import PixelHeading from '../components/PixelHeading'
import { EmptyState, ErrorMessage, Loading } from '../components/States'
import { useBriefly } from '../context/BrieflyContext'
import { EXAMPLE_ID } from '../data/example'
import { useResource } from '../hooks/useResource'
import { listAnalyses } from '../services/api'

const formatDate = value => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Unknown date'

function displayName(user) {
  const local = (user?.email || '').split('@')[0]
  if (!local) return 'there'
  return local.replace(/[._-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
}

function statusInfo(brief) {
  const items = brief.items || []
  const reviewed = items.filter(i => i.user_status !== 'pending').length
  if (items.length === 0) {
    return { label: brief.demo_kind === 'draft' ? 'Draft' : 'No requirements', cls: 'draft', reviewed, total: 0 }
  }
  if (reviewed === items.length) return { label: 'Reviewed', cls: 'reviewed', reviewed, total: items.length }
  if (reviewed > 0) return { label: 'In review', cls: 'in-review', reviewed, total: items.length }
  return { label: 'Awaiting review', cls: 'awaiting', reviewed, total: items.length }
}

export default function WorkspaceHub() {
  const { user, isDemo } = useAuth()
  const { setPageContext } = useBriefly()
  const { data, loading, error, retry } = useResource(listAnalyses)

  useEffect(() => {
    setPageContext({ page: 'workspace', activeSection: '', analysis: null, draft: null, jumpHandlers: null })
  }, [setPageContext])

  const briefs = [...(data || [])].sort((a, b) =>
    (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || ''),
  )
  const reviewedCount = briefs.filter(brief => {
    const items = brief.items || []
    return items.length > 0 && items.every(row => row.user_status !== 'pending')
  }).length

  return (
    <div className="page-stack">
      <header className="library-hero">
        <div className="library-hero-copy">
          <span className="page-eyebrow">{isDemo ? 'Demo workspace' : 'Personal workspace'}</span>
          <h1><PixelHeading>Workspace</PixelHeading></h1>
          <p>
            Welcome back, <span className="editorial-accent">{displayName(user)}</span>.{' '}
            {isDemo
              ? 'Explore preloaded sample projects below, or create a personal account to analyse new client messages.'
              : 'Pick up where you left off across your saved briefs, open questions, and deliverables.'}
          </p>
        </div>
        <div className="inline-actions" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <dl className="library-summary-strip" aria-label="Workspace overview">
            <div><dt>Projects</dt><dd>{briefs.length}</dd></div>
            <div><dt>Reviewed</dt><dd>{reviewedCount}</dd></div>
            <div><dt>Account</dt><dd>{isDemo ? 'Demo' : 'Personal'}</dd></div>
          </dl>
          {isDemo ? (
            <Link to="/library" className="button primary"><FolderKanban size={15} />Explore demo projects</Link>
          ) : (
            <Link to="/new" className="button primary"><PenLine size={15} />Start a New Brief</Link>
          )}
        </div>
      </header>

      <BrieflyCallout
        mood={error ? 'confused' : 'welcome'}
        title={`Hey ${displayName(user)} — Briefly is right here`}
        body={
          briefs.length
            ? `I can summarize your ${briefs.length} saved brief${briefs.length === 1 ? '' : 's'}, point out what still needs clarification, or help tighten a new client message.`
            : 'Paste your first client message and I’ll guide you through extracting requirements, spotting vague terms, and clarifying scope.'
        }
        actionLabel="Ask Briefly"
        compact
      />

      {error && <ErrorMessage message={error} retry={retry} />}

      <section className="panel" aria-labelledby="recent-projects-title">
        <div className="panel-heading">
          <div className="icon-heading">
            <span className="icon-tile"><FolderKanban size={18} /></span>
            <h2 id="recent-projects-title">Recent projects</h2>
          </div>
          <span className="count">{briefs.length} saved</span>
        </div>
        <div className="dashboard-projects-body">
          {loading ? (
            <Loading>Loading saved workspaces…</Loading>
          ) : error ? null : briefs.length ? (
            <div className="brief-card-grid">
              {briefs.map((brief, idx) => {
                const { label, cls, reviewed, total } = statusInfo(brief)
                const openQuestions = (brief.questions || []).filter(q => q.resolution !== 'resolved').length
                const deliverables = (brief.checklist || []).length
                const pct = total ? Math.round((reviewed / total) * 100) : 0
                return (
                  <article className={`brief-card${idx === 0 ? ' is-featured' : ''}`} key={brief.analysis_id}>
                    <div className="brief-card-head">
                      <div className="brief-card-badges">
                        <span className={`status-pill ${cls}`}>{label}</span>
                        {idx === 0 && <span className="status-pill latest">Latest</span>}
                      </div>
                    </div>
                    <h3 className="brief-card-title">
                      <Link to={`/analyses/${brief.analysis_id}`} state={{ from: '/workspace' }}>
                        {brief.project_name}
                      </Link>
                    </h3>
                    <p className="brief-card-date">Updated {formatDate(brief.updated_at || brief.created_at)}</p>
                    <div className="brief-card-stats">
                      <div className="brief-mini-stat"><span>Items</span><strong>{total}</strong></div>
                      <div className="brief-mini-stat"><span>Open Qs</span><strong>{openQuestions}</strong></div>
                      <div className="brief-mini-stat"><span>Tasks</span><strong>{deliverables}</strong></div>
                    </div>
                    <div className="brief-progress-wrap">
                      <div className="brief-progress-meta">
                        <span>Review progress</span>
                        <strong>{total ? `${reviewed}/${total} (${pct}%)` : 'Draft'}</strong>
                      </div>
                      <div className="segmented-bar" aria-hidden="true">
                        <span className="seg-reviewed" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="brief-card-footer">
                      <Link
                        className={idx === 0 ? 'button primary small' : 'button secondary small'}
                        to={`/analyses/${brief.analysis_id}`}
                        state={{ from: '/workspace' }}
                      >
                        {reviewed < total ? 'Resume project' : 'Open workspace'} <ArrowRight size={14} />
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
