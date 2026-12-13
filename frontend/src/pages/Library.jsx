import { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import PixelHeading from '../components/PixelHeading'
import { EmptyState, ErrorMessage, Loading } from '../components/States'
import { EXAMPLE_ID } from '../data/example'
import { useResource } from '../hooks/useResource'
import { deleteAnalysis, listAnalyses, updateProject } from '../services/api'

const formatDate = value => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : null

export default function Library() {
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
        <Link to="/" className="button primary">New brief</Link>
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
                  <Link className="button secondary small" to={`/analyses/${brief.analysis_id}`}>Open</Link>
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
