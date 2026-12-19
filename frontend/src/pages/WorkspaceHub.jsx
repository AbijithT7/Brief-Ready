import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight, ArrowUpRight, BookOpen, CheckCircle2, Clock3,
  FolderKanban, PenLine, Search, X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import BrieflyCallout from '../components/BrieflyCallout'
import ReviewProgress from '../components/ReviewProgress'
import PixelHeading from '../components/PixelHeading'
import { EmptyState, ErrorMessage, ProjectListSkeleton } from '../components/States'
import { EXAMPLE_ID } from '../data/example'
import { useResource } from '../hooks/useResource'
import { listAnalyses } from '../services/api'
import { magnetize, resetPointerMotion } from '../utils/motion'

const formatDate = value => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Unknown date'

function displayName(user) {
  const local = (user?.email || '').split('@')[0]
  if (!local) return 'there'
  return local.replace(/[._-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
}

function summarizeBrief(brief) {
  const items = brief.items || []
  const reviewed = items.filter(i => i.user_status !== 'pending').length
  const openQuestions = (brief.questions || []).filter(q => q.resolution !== 'resolved').length
  const deliverables = (brief.checklist || []).length
  const pct = items.length > 0 ? Math.round((reviewed / items.length) * 100) : 0

  let stateKey = 'needs-review'
  let status = 'Awaiting review'
  let tone = 'pending'
  if (items.length === 0) {
    stateKey = 'draft'
    status = brief.demo_kind === 'draft' ? 'Draft' : 'No requirements'
    tone = 'muted'
  } else if (reviewed === items.length) {
    stateKey = 'reviewed'
    status = 'Reviewed'
    tone = 'done'
  } else if (reviewed > 0) {
    stateKey = 'needs-review'
    status = 'In review'
    tone = 'active'
  }

  return { items, reviewed, openQuestions, deliverables, pct, stateKey, status, tone }
}

export default function WorkspaceHub() {
  const { user, isDemo } = useAuth()
  const { data, loading, error, retry } = useResource(listAnalyses)
  const [search, setSearch] = useState('')
  const searchInput = useRef(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [sort, setSort] = useState('updated')

  const briefs = useMemo(() => {
    const list = [...(data || [])]
    return list.sort((a, b) => {
      if (sort === 'name') return (a.project_name || '').localeCompare(b.project_name || '')
      const field = sort === 'created' ? 'created_at' : 'updated_at'
      return (b[field] || b.created_at || '').localeCompare(a[field] || a.created_at || '')
    })
  }, [data, sort])

  const counts = useMemo(() => {
    let needsReview = 0
    let reviewed = 0
    let drafts = 0
    let totalItems = 0
    let reviewedItems = 0
    let openQuestions = 0

    for (const brief of briefs) {
      const meta = summarizeBrief(brief)
      totalItems += meta.items.length
      reviewedItems += meta.reviewed
      openQuestions += meta.openQuestions
      if (meta.stateKey === 'reviewed') reviewed += 1
      else if (meta.stateKey === 'draft') drafts += 1
      else needsReview += 1
    }

    const overallPct = totalItems > 0 ? Math.round((reviewedItems / totalItems) * 100) : 0
    return {
      all: briefs.length,
      needsReview,
      reviewed,
      drafts,
      totalItems,
      reviewedItems,
      openQuestions,
      overallPct,
    }
  }, [briefs])

  const visibleBriefs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return briefs.filter(brief => {
      if (q && !(brief.project_name || '').toLowerCase().includes(q)) return false
      if (statusFilter === 'all') return true
      const meta = summarizeBrief(brief)
      return meta.stateKey === statusFilter
    })
  }, [briefs, search, statusFilter])

  const hasActiveFilters = Boolean(search.trim()) || statusFilter !== 'all'

  return (
    <div className="page-stack dashboard-page">
      <section className="panel dashboard-hero" aria-label="Workspace overview">
        <div className="dashboard-hero-main">
          <div className="dashboard-kicker-row">
            <span className="dashboard-kicker">
              <i aria-hidden="true" />
              {isDemo ? 'Demo workspace' : 'Active workspace'}
            </span>
            {isDemo && <span className="account-badge demo">Demo account</span>}
          </div>

          <div className="dashboard-heading-group">
            <h1><PixelHeading>Workspace</PixelHeading></h1>
            <h2 className="dashboard-subhead">Welcome back, {displayName(user)}</h2>
            <p className="dashboard-greeting">
              {isDemo
                ? 'Explore preloaded client briefs below, or inspect how requirements trace back to source messages.'
                : counts.needsReview > 0
                  ? `${counts.needsReview} project${counts.needsReview === 1 ? ' needs' : 's need'} requirement review before handoff.`
                  : briefs.length > 0
                    ? 'All saved briefs are up to date. Start a new client analysis anytime.'
                    : 'Paste a client email, chat log, or call notes to turn messy scope into a clear brief.'}
            </p>
          </div>

          <div className="dashboard-actions">
            {isDemo ? (
              <>
                <Link to="/library" className="button primary dashboard-cta">
                  <FolderKanban size={16} />Explore demo projects
                </Link>
                <Link to={`/analyses/${EXAMPLE_ID}`} className="button secondary">
                  See example brief <ArrowUpRight size={15} />
                </Link>
              </>
            ) : (
              <>
                <Link to="/new" className="button primary dashboard-cta" onPointerMove={magnetize}
                  onPointerLeave={resetPointerMotion} onPointerCancel={resetPointerMotion}>
                  <span className="magnetic-label"><PenLine size={16} />Start a New Brief</span>
                </Link>
                <Link to="/library" className="button secondary">
                  <BookOpen size={15} />My Projects
                </Link>
                <Link to={`/analyses/${EXAMPLE_ID}`} className="button ghost">
                  Example brief <ArrowUpRight size={14} />
                </Link>
              </>
            )}
          </div>
        </div>

        <aside className="dashboard-telemetry" aria-label="Project progress summary">
          <div className="dashboard-telemetry-head">
            <span>Review progress</span>
            <span className="dashboard-telemetry-pct">{counts.overallPct}%</span>
          </div>
          <div className="dashboard-progress-track" aria-hidden="true">
            <span className="dashboard-progress-fill" style={{ width: `${counts.overallPct}%` }} />
          </div>
          <dl className="dashboard-stats">
            <div>
              <dt>Saved projects</dt>
              <dd>{counts.all}</dd>
            </div>
            <div>
              <dt>Fully reviewed</dt>
              <dd>{counts.reviewed}</dd>
            </div>
            <div>
              <dt>Open questions</dt>
              <dd>{counts.openQuestions}</dd>
            </div>
          </dl>
        </aside>
      </section>

      {error && <ErrorMessage message={error} retry={retry} />}
      {!loading && !error && (isDemo || briefs.length === 0) && (
        <BrieflyCallout compact mood="speaking" title="Get started with Abira"
          body={isDemo ? 'Open a sample brief, then ask what needs a closer look.' : 'Learn what to include before you start a brief.'} />
      )}

      <section className="panel dashboard-projects-panel" aria-labelledby="recent-projects-title">
        <div className="panel-heading dashboard-projects-head">
          <div className="icon-heading">
            <span className="icon-tile"><FolderKanban size={18} /></span>
            <div>
              <h2 id="recent-projects-title"><PixelHeading>Recent projects</PixelHeading></h2>
            </div>
          </div>
          <div className="dashboard-projects-meta">
            <span className="count">{briefs.length} saved</span>
            <Link to="/library" className="text-button dashboard-library-link">
              Manage all in Brief Library <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>

        {briefs.length > 0 && (
          <div className="dashboard-controls">
            <div className="dashboard-search-wrap" data-filled={Boolean(search)}>
              <div className="dashboard-search-field">
                <Search size={15} className="dashboard-search-icon" aria-hidden="true" />
                <label htmlFor="dashboard-search" className="sr-only">Search projects</label>
                <input
                  id="dashboard-search"
                  ref={searchInput}
                  type="search"
                  className="dashboard-search-input"
                  placeholder="Search saved projects…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="dashboard-search-clear"
                    aria-label="Clear project search"
                    onClick={() => { setSearch(''); searchInput.current?.focus() }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            <div className="dashboard-filters" role="group" aria-label="Filter projects by status">
              {[
                ['all', 'All', counts.all],
                ['needs-review', 'Needs review', counts.needsReview],
                ['reviewed', 'Reviewed', counts.reviewed],
                ['draft', 'Drafts', counts.drafts],
              ].map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  className="dashboard-filter-pill"
                  aria-pressed={statusFilter === key}
                  onClick={() => setStatusFilter(key)}
                >
                  <span>{label}</span>
                  <span className="dashboard-pill-count">{count}</span>
                </button>
              ))}
            </div>

            <label className="dashboard-sort">
              <span className="sr-only">Sort projects</span>
              <select aria-label="Sort projects" value={sort} onChange={e => setSort(e.target.value)}>
                <option value="updated">Last updated</option>
                <option value="created">Creation date</option>
                <option value="name">Project name</option>
              </select>
            </label>
          </div>
        )}

        <div className="dashboard-projects-body motion-handoff" data-loading={loading}>
          {loading ? (
            <ProjectListSkeleton label="Loading saved workspaces…" />
          ) : error ? null : visibleBriefs.length ? (
            <div className="workspace-list">
              {visibleBriefs.map((brief, idx) => {
                const { items, reviewed, openQuestions, status, tone } = summarizeBrief(brief)
                const isSpotlight = idx === 0 && !hasActiveFilters && sort === 'updated'
                const needsWork = reviewed < items.length
                return (
                  <article
                    className="library-row dashboard-row"
                    data-featured={isSpotlight ? 'true' : undefined}
                    data-tone={tone}
                    key={brief.analysis_id}
                  >
                    <div className="dashboard-row-main">
                      <div className="workspace-row-head">
                        <h3>
                          <Link to={`/analyses/${brief.analysis_id}`} state={{ from: '/workspace' }}>
                            {brief.project_name}
                          </Link>
                        </h3>
                        <span className="project-status-badge" data-tone={tone}>
                          {tone === 'done'
                            ? <CheckCircle2 size={12} aria-hidden="true" />
                            : <Clock3 size={12} aria-hidden="true" />}
                          {status}
                        </span>
                      </div>

                      <div className="dashboard-row-metrics">
                        <ReviewProgress reviewed={reviewed} total={items.length} />
                        {openQuestions > 0 && <span>{openQuestions} open question{openQuestions === 1 ? '' : 's'}</span>}
                        <span>Updated {formatDate(brief.updated_at || brief.created_at)}</span>
                      </div>
                    </div>

                    <div className="dashboard-row-actions">
                      <Link
                        className={isSpotlight ? 'button primary small dashboard-resume-btn' : 'button secondary small dashboard-resume-btn'}
                        to={`/analyses/${brief.analysis_id}`}
                        state={{ from: '/workspace' }}
                      >
                        {needsWork ? 'Resume project' : 'Open workspace'}
                        <ArrowRight size={14} className="dashboard-resume-arrow" />
                      </Link>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : briefs.length > 0 ? (
            <EmptyState
              icon={Search}
              title="No matching projects"
              action={
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => { setSearch(''); setStatusFilter('all') }}
                >
                  Clear filters
                </button>
              }
            >
              Try a different project name or switch status filter.
            </EmptyState>
          ) : (
            <EmptyState
              icon={FolderKanban}
              title="No saved briefs in your workspace yet"
              action={
                <div className="inline-actions">
                  {!isDemo && (
                    <Link to="/new" className="button primary dashboard-cta">
                      <PenLine size={15} />Start a New Brief
                    </Link>
                  )}
                  <Link to={`/analyses/${EXAMPLE_ID}`} className="button secondary">
                    See an example brief <ArrowUpRight size={14} />
                  </Link>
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
          <span><strong>My Projects &amp; Brief Library</strong> — search, filter, rename or clean up saved briefs</span>
          <ArrowUpRight size={16} />
        </Link>
        <Link className="library-example" to={`/analyses/${EXAMPLE_ID}`}>
          <span><strong>Interactive example brief</strong> — explore confirmed items, questions and deliverables</span>
          <ArrowUpRight size={16} />
        </Link>
      </div>
    </div>
  )
}
