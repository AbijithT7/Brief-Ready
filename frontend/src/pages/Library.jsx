import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Highlighter,
  Layers3,
  ListChecks,
  LockKeyhole,
  MessagesSquare,
  Pencil,
  PenLine,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import BrieflyAvatar from '../components/BrieflyAvatar'
import PixelHeading from '../components/PixelHeading'
import { EmptyState, ErrorMessage, Loading } from '../components/States'
import { useBriefly } from '../context/BrieflyContext'
import { EXAMPLE_ID, EXAMPLE_NAME } from '../data/example'
import { useResource } from '../hooks/useResource'
import { deleteAnalysis, listAnalyses, mockMode, updateProject } from '../services/api'

const formatDate = value => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : null

function PublicLibrary() {
  return (
    <div className="page-stack">
      <header className="library-hero">
        <div className="library-hero-copy">
          <span className="page-eyebrow">Brief library</span>
          <h1>
            <PixelHeading>Brief Library</PixelHeading>
          </h1>
          <p>
            Explore curated example briefs with full{' '}
            <span className="editorial-accent">evidence trails</span>, clarifying questions, and ready-to-build deliverables before signing in.
          </p>
        </div>
        <div className="inline-actions">
          <Link to="/login?next=%2Fworkspace" className="button secondary">Sign in</Link>
          <Link to="/login?next=%2Fnew" className="button primary">
            Start a Brief <ArrowRight size={15} />
          </Link>
        </div>
      </header>

      <section className="showcase-grid" aria-label="Public examples">
        <article className="showcase-card tone-ice">
          <div className="showcase-card-top">
            <span className="showcase-tag ice">
              <Sparkles size={12} /> Public example
            </span>
            <span className="showcase-meta-label">No account needed</span>
          </div>
          <div>
            <h2><Link to={`/analyses/${EXAMPLE_ID}`}>{EXAMPLE_NAME}</Link></h2>
            <p>
              Walk through a complete traceable brief generated from an authored client message — from raw quote highlights to approved deliverables.
            </p>
          </div>
          <div className="showcase-features">
            <span><Layers3 size={14} /> Confirmed &amp; unclear items</span>
            <span><Highlighter size={14} /> Flagged vague wording</span>
            <span><MessagesSquare size={14} /> Prioritised questions</span>
            <span><ListChecks size={14} /> Editable deliverables</span>
          </div>
          <div className="showcase-card-footer">
            <span className="showcase-meta-label">Opens instantly in your browser</span>
            <Link className="button primary small" to={`/analyses/${EXAMPLE_ID}`}>
              View example brief <ArrowUpRight size={14} />
            </Link>
          </div>
        </article>

        <article className="showcase-card tone-violet">
          <div className="showcase-card-top">
            <span className="showcase-tag violet">
              <LockKeyhole size={12} /> Demo workspace
            </span>
            <span className="showcase-meta-label">Preloaded projects</span>
          </div>
          <div>
            <h2>NOIR e-commerce demo workspace</h2>
            <p>
              Step into a private judge session preloaded with NOIR e-commerce — test Scope Time Machine, ambiguity comparisons, PDF exports, and Briefly.
            </p>
          </div>
          <div className="showcase-features">
            <span><Layers3 size={14} /> Full requirement graph</span>
            <span><Highlighter size={14} /> Evidence-backed gaps</span>
            <span><MessagesSquare size={14} /> Clarifying Q&amp;A log</span>
            <span><ListChecks size={14} /> Printable PDF brief</span>
          </div>
          <div className="showcase-card-footer">
            <span className="showcase-meta-label">Private restored session</span>
            <Link className="button accent-violet small" to="/login?next=%2Fworkspace">
              <LockKeyhole size={13} /> Sign in for demo
            </Link>
          </div>
        </article>
      </section>

      <section className="library-cta-banner" aria-label="Save your own briefs">
        <div className="library-cta-lead">
          <BrieflyAvatar mood="welcome" size={58} glow decorative />
          <div>
            <h2>Your saved projects stay private to your account</h2>
            <p>
              Create a free account to analyse client emails, collaborate with Briefly, track scope revisions, and resume reviews anytime.
            </p>
          </div>
        </div>
        <div className="inline-actions">
          <Link to="/login?next=%2Fworkspace" className="button secondary">Sign in</Link>
          <Link to="/login?next=%2Fnew" className="button primary">
            Start a Brief <ArrowRight size={15} />
          </Link>
        </div>
      </section>
    </div>
  )
}

function statusMeta(brief) {
  const items = brief.items || []
  const reviewed = items.filter(i => i.user_status !== 'pending').length
  if (items.length === 0) {
    return brief.demo_kind === 'draft'
      ? { label: 'Draft', cls: 'draft', reviewed, total: 0 }
      : { label: 'No requirements', cls: 'draft', reviewed, total: 0 }
  }
  if (reviewed === items.length) return { label: 'Reviewed', cls: 'reviewed', reviewed, total: items.length }
  if (reviewed > 0) return { label: 'In review', cls: 'in-review', reviewed, total: items.length }
  return { label: 'Awaiting review', cls: 'awaiting', reviewed, total: items.length }
}

function SavedLibrary() {
  const { isDemo } = useAuth()
  const { data, loading, error, retry } = useResource(listAnalyses)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('updated')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [selected, setSelected] = useState([])
  const [confirmBulk, setConfirmBulk] = useState(false)

  async function mutate(action) {
    setBusy(true)
    setFailure('')
    try {
      await action()
      setEditing(null)
      setDeleting(null)
      retry()
    } catch (e) {
      setFailure(e.message)
    } finally {
      setBusy(false)
    }
  }

  const allBriefs = data || []
  const totalItems = allBriefs.reduce((sum, b) => sum + (b.items?.length || 0), 0)
  const totalReviewed = allBriefs.reduce((sum, b) => sum + (b.items || []).filter(i => i.user_status !== 'pending').length, 0)
  const readyCount = allBriefs.filter(b => (b.items?.length || 0) > 0 && b.items.every(i => i.user_status !== 'pending')).length

  const query = search.trim().toLowerCase()
  const rows = [...allBriefs]
    .filter(b => b.project_name.toLowerCase().includes(query))
    .sort((a, b) => {
      if (sort === 'name') return a.project_name.localeCompare(b.project_name)
      const key = sort === 'created' ? 'created_at' : 'updated_at'
      return (b[key] || '').localeCompare(a[key] || '')
    })

  async function deleteMany(ids) {
    await mutate(async () => {
      for (const id of ids) await deleteAnalysis(id)
      setSelected([])
      setConfirmBulk(false)
    })
  }

  return (
    <div className="page-stack">
      <header className="library-hero">
        <div className="library-hero-copy">
          <span className="page-eyebrow">{isDemo ? 'Demo library' : 'Your archive'}</span>
          <h1><PixelHeading>Brief library</PixelHeading></h1>
          <p>
            Search, organise, and resume every saved project brief — with{' '}
            <span className="editorial-accent">evidence intact</span> across every review.
          </p>
        </div>
        <div className="inline-actions" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <dl className="library-summary-strip" aria-label="Library summary">
            <div><dt>Projects</dt><dd>{allBriefs.length}</dd></div>
            <div><dt>Reviewed</dt><dd>{totalReviewed}/{totalItems}</dd></div>
            <div><dt>Ready</dt><dd>{readyCount}</dd></div>
          </dl>
          {isDemo ? (
            <Link to="/workspace" className="button secondary">My Workspace</Link>
          ) : (
            <Link to="/new" className="button primary">
              <PenLine size={15} /> New brief
            </Link>
          )}
        </div>
      </header>

      <div className="library-toolbar">
        <div className="library-search-box">
          <Search size={16} aria-hidden="true" />
          <label className="sr-only" htmlFor="library-search-input">Search briefs</label>
          <input
            id="library-search-input"
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter briefs by project name…"
          />
        </div>
        <div className="library-toolbar-right">
          <label className="library-sort-select">
            <span>Sort by</span>
            <select aria-label="Sort by" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="updated">Last updated</option>
              <option value="created">Creation date</option>
              <option value="name">Project name</option>
            </select>
          </label>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="library-bulk-bar">
          <label>
            <input
              type="checkbox"
              checked={rows.every(row => selected.includes(row.analysis_id))}
              onChange={e => setSelected(e.target.checked ? rows.map(row => row.analysis_id) : [])}
            />
            Select all shown ({rows.length})
          </label>
          <div className="inline-actions" style={{ alignItems: 'center' }}>
            <span>{selected.length} selected</span>
            <button type="button" className="button secondary small" disabled={!selected.length || busy} onClick={() => setConfirmBulk(true)}>
              Delete selected
            </button>
            <button
              type="button"
              className="button secondary small"
              disabled={busy}
              onClick={() => { setSelected(allBriefs.map(row => row.analysis_id)); setConfirmBulk(true) }}
            >
              Delete all
            </button>
          </div>
        </div>
      )}

      {confirmBulk && (
        <section className="delete-confirm" role="alertdialog" aria-label="Confirm permanent deletion">
          <p>
            Permanently delete {selected.length} selected brief{selected.length === 1 ? '' : 's'} and all saved review data? This cannot be undone.
          </p>
          <div className="inline-actions">
            <button type="button" className="button primary small" disabled={busy || !selected.length} onClick={() => deleteMany([...selected])}>
              Delete permanently
            </button>
            <button type="button" className="button secondary small" disabled={busy} onClick={() => setConfirmBulk(false)}>
              Cancel
            </button>
          </div>
        </section>
      )}

      {(error || failure) && <ErrorMessage message={error || failure} retry={retry} />}

      {loading ? (
        <div className="panel"><Loading>Loading saved briefs…</Loading></div>
      ) : rows.length ? (
        <div className="brief-card-grid">
          {rows.map((brief, idx) => {
            const { label, cls, reviewed, total } = statusMeta(brief)
            const openQuestions = (brief.questions || []).filter(q => q.resolution !== 'resolved').length
            const deliverables = (brief.checklist || []).length
            const pct = total ? Math.round((reviewed / total) * 100) : 0
            const isChecked = selected.includes(brief.analysis_id)
            return (
              <article className={`brief-card${idx === 0 ? ' is-featured' : ''}`} key={brief.analysis_id}>
                <div className="brief-card-head">
                  <div className="brief-card-badges">
                    <span className={`status-pill ${cls}`}>{label}</span>
                    {idx === 0 && !query && <span className="status-pill latest">Latest</span>}
                  </div>
                  <input
                    type="checkbox"
                    aria-label={`Select ${brief.project_name}`}
                    checked={isChecked}
                    onChange={e =>
                      setSelected(current =>
                        e.target.checked
                          ? Array.from(new Set([...current, brief.analysis_id]))
                          : current.filter(id => id !== brief.analysis_id),
                      )
                    }
                  />
                </div>

                {editing === brief.analysis_id ? (
                  <form
                    className="library-rename-form"
                    onSubmit={e => {
                      e.preventDefault()
                      if (!name.trim()) return
                      mutate(() => updateProject(brief.analysis_id, { project_name: name.trim() }))
                    }}
                  >
                    <label className="field">
                      <span>Project name</span>
                      <input
                        autoFocus
                        value={name}
                        maxLength={200}
                        disabled={busy}
                        onChange={e => setName(e.target.value)}
                      />
                    </label>
                    <div className="inline-actions">
                      <button type="submit" className="button primary small" disabled={busy || !name.trim()}>
                        Save name
                      </button>
                      <button type="button" className="button secondary small" disabled={busy} onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <h2 className="brief-card-title">
                      <Link to={`/analyses/${brief.analysis_id}`}>{brief.project_name}</Link>
                    </h2>
                    {(formatDate(brief.updated_at) || formatDate(brief.created_at)) && (
                      <p className="brief-card-date">
                        {formatDate(brief.updated_at)
                          ? `Updated ${formatDate(brief.updated_at)}`
                          : `Created ${formatDate(brief.created_at)}`}
                      </p>
                    )}
                  </>
                )}

                <div className="brief-card-stats">
                  <div className="brief-mini-stat">
                    <span>Items</span>
                    <strong>{total}</strong>
                  </div>
                  <div className="brief-mini-stat">
                    <span>Open Qs</span>
                    <strong>{openQuestions}</strong>
                  </div>
                  <div className="brief-mini-stat">
                    <span>Tasks</span>
                    <strong>{deliverables}</strong>
                  </div>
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

                {deleting === brief.analysis_id && (
                  <div className="delete-confirm" role="alert">
                    <p>
                      Permanently delete “{brief.project_name}” and all its requirements, answers, and checklist items? This cannot be undone.
                    </p>
                    <div className="inline-actions">
                      <button
                        type="button"
                        className="button primary small"
                        disabled={busy}
                        onClick={() => mutate(() => deleteAnalysis(brief.analysis_id))}
                      >
                        Delete permanently
                      </button>
                      <button type="button" className="button secondary small" disabled={busy} onClick={() => setDeleting(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="brief-card-footer">
                  <Link className={idx === 0 ? 'button primary small' : 'button secondary small'} to={`/analyses/${brief.analysis_id}`}>
                    {reviewed < total ? 'Resume' : 'Open'} <ArrowRight size={13} />
                  </Link>
                  <div className="brief-card-actions">
                    <button
                      type="button"
                      className="brief-card-icon-btn"
                      aria-label={`Rename ${brief.project_name}`}
                      title="Rename"
                      disabled={busy}
                      onClick={() => { setDeleting(null); setEditing(brief.analysis_id); setName(brief.project_name) }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="brief-card-icon-btn danger"
                      aria-label={`Delete ${brief.project_name}`}
                      title="Delete"
                      disabled={busy}
                      onClick={() => { setEditing(null); setDeleting(brief.analysis_id) }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="panel">
          <EmptyState
            icon={BookOpen}
            title={search.trim() ? 'No matching briefs' : 'Your library is empty'}
            action={!search.trim() ? <Link to="/new" className="button primary">Start with a message <ArrowRight size={15} /></Link> : null}
          >
            {search.trim()
              ? 'Try a different project name or clear your search filter.'
              : 'Paste your first client message to generate a structured, evidence-backed project brief.'}
          </EmptyState>
        </div>
      )}

      <Link className="library-example" to={`/analyses/${EXAMPLE_ID}`}>
        <span>Explore the public example brief — see requirements, vague terms, and deliverables</span>
        <ArrowUpRight size={16} />
      </Link>
    </div>
  )
}

export default function Library() {
  const { status, isAuthenticated, user, refresh } = useAuth()
  const { setPageContext } = useBriefly()

  useEffect(() => {
    setPageContext({ page: 'library', activeSection: '', analysis: null, draft: null, jumpHandlers: null })
  }, [setPageContext])

  if (mockMode) return <SavedLibrary />
  if (status === 'loading') {
    return <div className="panel"><Loading>Restoring your session…</Loading></div>
  }
  if (status === 'unavailable') {
    return <>
      <ErrorMessage message="Your saved projects are unavailable until we can verify your session." retry={refresh} />
      <PublicLibrary />
    </>
  }
  if (!isAuthenticated) return <PublicLibrary />
  return <SavedLibrary key={user.owner} />
}
