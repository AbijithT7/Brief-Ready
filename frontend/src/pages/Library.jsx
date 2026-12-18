import { useState } from 'react'
import { ArrowUpRight, BookOpen, LockKeyhole } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import PixelHeading from '../components/PixelHeading'
import { EmptyState, ErrorMessage, Loading } from '../components/States'
import { EXAMPLE_ID, EXAMPLE_NAME } from '../data/example'
import { useResource } from '../hooks/useResource'
import { deleteAnalysis, listAnalyses, mockMode, updateProject } from '../services/api'

const formatDate = value => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : null

function PublicLibrary() {
  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div>
          <h1><PixelHeading>Brief Library</PixelHeading></h1>
          <p>Public example briefs you can explore before signing in.</p>
        </div>
        <div className="inline-actions">
          <Link to="/login?next=%2Fworkspace" className="button secondary">Sign in</Link>
          <Link to="/login?next=%2Fnew" className="button primary">Start a Brief</Link>
        </div>
      </div>

      <section className="panel public-library-panel" aria-labelledby="public-examples-title">
        <div className="panel-heading">
          <div className="icon-heading">
            <span className="icon-tile"><BookOpen size={18} /></span>
            <h2 id="public-examples-title"><PixelHeading>Public examples</PixelHeading></h2>
          </div>
          <span className="count">1 example</span>
        </div>
        <div className="library-panel">
          <article className="library-row">
            <div className="flex-1 min-w-0">
              <h2><Link to={`/analyses/${EXAMPLE_ID}`}>{EXAMPLE_NAME}</Link></h2>
              <p>Example data · Full requirements, vague terms, questions and deliverables</p>
              <p>Explore a complete traceable brief built from an authored client message.</p>
            </div>
            <div className="inline-actions">
              <Link className="button primary small" to={`/analyses/${EXAMPLE_ID}`}>
                View example brief <ArrowUpRight size={14} />
              </Link>
            </div>
          </article>
          <article className="library-row public-demo-row">
            <div className="flex-1 min-w-0">
              <h2>NOIR e-commerce demo workspace</h2>
              <p>Demo account · Preloaded sample projects</p>
              <p>Sign in with the demo account to explore the saved demo workspace and sample projects.</p>
            </div>
            <div className="inline-actions">
              <Link className="button secondary small" to="/login?next=%2Fworkspace">
                <LockKeyhole size={14} />Sign in for demo
              </Link>
            </div>
          </article>
        </div>
      </section>

      <section className="panel public-library-cta" aria-label="Save your own briefs">
        <div>
          <h2>Your saved projects stay private to your account</h2>
          <p>Sign in or create a personal account to start a brief, save projects, rename or delete them, and resume reviews later.</p>
        </div>
        <div className="inline-actions">
          <Link to="/login?next=%2Fworkspace" className="button secondary">Sign in</Link>
          <Link to="/login?next=%2Fnew" className="button primary">Start a Brief</Link>
        </div>
      </section>
    </div>
  )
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

  const query = search.trim().toLowerCase()
  const rows = (data || [])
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
      <div className="page-title-row">
        <div>
          <h1><PixelHeading>Brief library</PixelHeading></h1>
          <p>Your saved projects, review progress, and archived analyses.</p>
        </div>
        {isDemo
          ? <Link to="/workspace" className="button secondary">My Workspace</Link>
          : <Link to="/new" className="button primary">New brief</Link>}
      </div>

      <div className="library-tools">
        <label className="field">
          <span>Search briefs</span>
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter by project name"
          />
        </label>
        <label className="field">
          <span>Sort by</span>
          <select aria-label="Sort by" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="updated">Last updated</option>
            <option value="created">Creation date</option>
            <option value="name">Project name</option>
          </select>
        </label>
      </div>

      {rows.length > 0 && <div className="library-bulk-tools">
        <label><input type="checkbox" checked={rows.every(row => selected.includes(row.analysis_id))} onChange={e => setSelected(e.target.checked ? rows.map(row => row.analysis_id) : [])} /> Select all shown</label>
        <span>{selected.length} selected</span>
        <button type="button" className="button secondary small" disabled={!selected.length || busy} onClick={() => setConfirmBulk(true)}>Delete selected</button>
        <button type="button" className="button secondary small" disabled={busy} onClick={() => { setSelected((data || []).map(row => row.analysis_id)); setConfirmBulk(true) }}>Delete all</button>
      </div>}
      {confirmBulk && <section className="panel delete-confirm" role="alertdialog" aria-label="Confirm permanent deletion">
        <p>Permanently delete {selected.length} selected brief{selected.length === 1 ? '' : 's'} and all saved review data? This cannot be undone.</p>
        <div className="inline-actions"><button type="button" className="button primary small" disabled={busy || !selected.length} onClick={() => deleteMany([...selected])}>Delete permanently</button><button type="button" className="button secondary small" disabled={busy} onClick={() => setConfirmBulk(false)}>Cancel</button></div>
      </section>}

      {(error || failure) && <ErrorMessage message={error || failure} retry={retry} />}

      <section className="panel library-panel">
        {loading ? (
          <Loading>Loading saved briefs…</Loading>
        ) : rows.length ? (
          rows.map(brief => {
            const items = brief.items || []
            const reviewed = items.filter(i => i.user_status !== 'pending').length
            const reviewLabel = items.length === 0
              ? (brief.demo_kind === 'draft' ? 'Draft' : 'No requirements')
              : reviewed === items.length
                ? 'Reviewed'
                : reviewed > 0
                  ? 'In review'
                  : 'Awaiting review'
            return (
              <article className="library-row" key={brief.analysis_id}>
                <div className="flex-1 min-w-0">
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
                    <h2>
                      <Link to={`/analyses/${brief.analysis_id}`}>{brief.project_name}</Link>
                    </h2>
                  )}
                  {(formatDate(brief.created_at) || formatDate(brief.updated_at)) && <p>{formatDate(brief.created_at) && <>Created {formatDate(brief.created_at)}</>}{formatDate(brief.created_at) && formatDate(brief.updated_at) && ' · '}{formatDate(brief.updated_at) && <>Updated {formatDate(brief.updated_at)}</>}</p>}
                  <p>{reviewLabel} · {reviewed}/{items.length} requirements</p>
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
                </div>
                <div className="inline-actions">
                  <Link className="button secondary small" to={`/analyses/${brief.analysis_id}`}>
                    {reviewed < items.length ? 'Resume' : 'Open'}
                  </Link>
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={busy}
                    onClick={() => { setDeleting(null); setEditing(brief.analysis_id); setName(brief.project_name) }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={busy}
                    onClick={() => { setEditing(null); setDeleting(brief.analysis_id) }}
                  >
                    Delete
                  </button>
                </div>
              </article>
            )
          })
        ) : (
          <EmptyState
            title={search.trim() ? 'No matching briefs' : 'Your library is empty'}
            action={!search.trim() ? <Link to="/new" className="button primary">Start with a message</Link> : null}
          >
            {search.trim() ? 'Try a different project name.' : 'Start with a client message to create your first brief.'}
          </EmptyState>
        )}
      </section>

      <Link className="library-example" to={`/analyses/${EXAMPLE_ID}`}>
        <span>See an example brief</span>
        <ArrowUpRight size={16} />
      </Link>
    </div>
  )
}

export default function Library() {
  const { status, isAuthenticated, user, refresh } = useAuth()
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
