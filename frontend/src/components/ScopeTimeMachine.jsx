import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Clock3, History, Send, X } from 'lucide-react'
import {
  getLatestScope, getScopeSubmission, getScopeVersion, getScopeVersions, listScopeSubmissions,
  publishScopeBaseline, reviewScopeChange, savePdf, submitScopeMessage,
} from '../services/api'
import { ErrorMessage, Loading } from './States'

function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export default function ScopeTimeMachine({ analysisId, projectName, canSubmit = true, initialSubmissionId, onClose }) {
  const dialog = useRef(null)
  const [versions, setVersions] = useState([])
  const [latest, setLatest] = useState(null)
  const [historical, setHistorical] = useState(null)
  const [submissions, setSubmissions] = useState([])
  const [submission, setSubmission] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const node = dialog.current
    const trigger = document.activeElement
    node.showModal()
    return () => {
      node.close()
      trigger?.focus()
    }
  }, [])

  const load = useCallback(async signal => {
    setLoading(true)
    setError('')
    try {
      const [versionRows, submissionRows] = await Promise.all([
        getScopeVersions(analysisId, signal),
        listScopeSubmissions(analysisId, signal),
      ])
      if (signal?.aborted) return
      setVersions(versionRows)
      setSubmissions(submissionRows)
      if (versionRows.length) {
        const snapshot = await getLatestScope(analysisId, signal)
        if (signal?.aborted) return
        setLatest(snapshot)
        const chosen = initialSubmissionId || submissionRows[0]?.id
        if (chosen) {
          const recent = await getScopeSubmission(analysisId, chosen, signal)
          if (!signal?.aborted) setSubmission(recent)
        }
      } else {
        setLatest(null)
        setSubmission(null)
      }
    } catch (err) {
      if (!signal?.aborted) setError(err.message)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [analysisId, initialSubmissionId])

  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => { if (!controller.signal.aborted) load(controller.signal) })
    return () => controller.abort()
  }, [load])

  async function publishBaseline() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const created = await publishScopeBaseline(analysisId)
      setHistorical(null)
      setLatest(created)
      setVersions(current => [created, ...current.filter(row => row.version !== created.version)])
      setNotice(`Approved scope version ${created.version} published.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function analyseUpdate(event) {
    event.preventDefault()
    if (!message.trim()) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const created = await submitScopeMessage(analysisId, message.trim())
      setSubmission(created)
      setSubmissions(current => [created, ...current.filter(row => row.id !== created.id)])
      setMessage('')
      setNotice('Client message compared against the approved scope.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function review(change, decision) {
    if (!submission || !latest) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const updated = await reviewScopeChange(analysisId, submission.id, change.id, decision, latest.version)
      setSubmission(updated)
      setNotice(decision === 'approved' ? 'Change approved and a new scope version published.' : 'Change rejected.')
      const versionRows = await getScopeVersions(analysisId)
      setVersions(versionRows)
      if (versionRows.length) setLatest(await getLatestScope(analysisId))
      setHistorical(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function viewVersion(value) {
    setError('')
    if (Number(value) === latest.version) {
      setHistorical(null)
      return
    }
    setBusy(true)
    try {
      setHistorical(await getScopeVersion(analysisId, value))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const snapshot = historical || latest

  async function exportSnapshot() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await savePdf({ analysis_id: analysisId, project_name: projectName }, snapshot.version)
      setNotice(`Scope version ${snapshot.version} PDF downloaded.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="export-dialog scope-dialog"
      aria-labelledby="scope-title"
      onCancel={event => { event.preventDefault(); onClose() }}
    >
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><History size={18} /></span>
          <h2 id="scope-title">Scope Time Machine</h2>
        </div>
        <button type="button" className="square-button quiet" aria-label="Close Scope Time Machine" onClick={onClose}>
          <X size={19} />
        </button>
      </div>

      <div className="export-body scope-body">
        {loading ? <Loading>Loading approved scope…</Loading> : (
          <>
            {error && <ErrorMessage message={error} retry={!latest ? () => load() : null} />}
            {notice && <p className="small-text" role="status">{notice}</p>}
            {!latest ? (
              <section className="scope-empty">
                <h3>No approved scope yet</h3>
                <p>
                  Publish the accepted requirements from this saved brief as version 1 to start tracking
                  scope changes over time.
                </p>
                <button type="button" className="button primary" disabled={busy} onClick={publishBaseline}>
                  <Clock3 size={15} />{busy ? 'Publishing…' : 'Publish approved scope baseline'}
                </button>
              </section>
            ) : (
              <>
                <section className="scope-card">
                  <div className="scope-card-head">
                    <div>
                      <h3>Approved scope · version {snapshot.version}</h3>
                      <p className="small-text">Approved {formatDate(snapshot.approved_at)} · {snapshot.requirements.length} requirement(s)</p>
                    </div>
                    <span className="count">{versions.length} version(s)</span>
                  </div>
                  {versions.length > 1 && <label className="field">
                    <span>Scope version</span>
                    <select disabled={busy} value={snapshot.version} onChange={event => viewVersion(event.target.value)}>
                      {versions.map(row => (
                        <option value={row.version} key={row.version}>Version {row.version}{row.version === latest.version ? ' (current)' : ''}</option>
                      ))}
                    </select>
                  </label>}
                  <button type="button" className="button secondary small" disabled={busy} onClick={exportSnapshot}>
                    Download version {snapshot.version} PDF
                  </button>
                  <ul className="scope-requirements">
                    {snapshot.requirements.map(row => (
                      <li key={row.id}>
                        <span className="category-name">{row.category}</span>
                        <div>
                          <p>{row.description}</p>
                          {row.evidence_quote && <p className="small-text">“{row.evidence_quote}”</p>}
                          {row.clarification_answers?.map(answer => (
                            <p className="small-text" key={answer.question_id}><strong>{answer.question}</strong> {answer.answer}</p>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>

                {canSubmit ? (
                  <form className="scope-submit" onSubmit={analyseUpdate}>
                    <label className="field">
                      <span>New client message to compare with approved scope</span>
                      <textarea
                        rows={4}
                        maxLength={100000}
                        value={message}
                        onChange={event => setMessage(event.target.value)}
                        placeholder="Paste the client's update or new message…"
                        disabled={busy}
                      />
                    </label>
                    <button type="submit" className="button primary" disabled={busy || !message.trim()}>
                      <Send size={15} />{busy ? 'Analysing update…' : 'Analyse scope update'}
                    </button>
                  </form>
                ) : (
                  <p className="demo-notice">Demo accounts can review published scope versions. Create a personal account to analyse new messages.</p>
                )}

                {submission && (
                  <section className="scope-changes" aria-label="Proposed scope changes">
                    <h3>Proposed changes · {formatDate(submission.submitted_at)}</h3>
                    <p className="scope-source">“{submission.source_text}”</p>
                    {submission.changes.map(change => (
                      <article key={change.id} className="scope-change">
                        <div className="scope-change-head">
                          <span className="project-status-badge">{change.classification}</span>
                          <span className="project-status-badge">{change.status}</span>
                          {change.approved_version && <span className="count">Approved v{change.approved_version}</span>}
                        </div>
                        {change.previous_requirement && (
                          <p><strong>Previous:</strong> {change.previous_requirement.description}</p>
                        )}
                        {change.original_source_quote && <blockquote>“{change.original_source_quote}”</blockquote>}
                        {change.proposed_requirement && (
                          <p><strong>Proposed:</strong> {change.proposed_requirement.description}</p>
                        )}
                        {change.new_source_quote && <blockquote>“{change.new_source_quote}”</blockquote>}
                        <p className="small-text">{change.explanation}</p>
                        {!!change.clarification_questions?.length && (
                          <ul className="scope-questions">
                            {change.clarification_questions.map((question, index) => <li key={index}>{question}</li>)}
                          </ul>
                        )}
                        {change.status === 'pending' && canSubmit && (
                          <div className="inline-actions">
                            <button type="button" className="button primary small" disabled={busy || ['contradiction', 'uncertain'].includes(change.classification)} onClick={() => review(change, 'approved')}>
                              <Check size={14} />Approve
                            </button>
                            <button type="button" className="button secondary small" disabled={busy} onClick={() => review(change, 'rejected')}>
                              Reject
                            </button>
                          </div>
                        )}
                        {change.status === 'pending' && !canSubmit && change.classification !== 'contradiction' && (
                          <p className="small-text">Personal accounts can approve or reject pending scope changes.</p>
                        )}
                      </article>
                    ))}
                  </section>
                )}

                <section className="scope-history">
                  <h3>Submission history</h3>
                  {submissions.length ? (
                    <ul>
                      {submissions.map(row => (
                        <li key={row.id}>
                          <span>{formatDate(row.submitted_at)}</span>
                          <span>Base v{row.base_version} → review v{row.review_version}</span>
                          <button type="button" className="text-button" onClick={async () => {
                            try { setSubmission(await getScopeSubmission(analysisId, row.id)) } catch (err) { setError(err.message) }
                          }}>View changes</button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="small-text">No scope updates have been submitted yet.</p>}
                </section>
              </>
            )}
          </>
        )}
      </div>

      <div className="export-actions">
        <span className="small-text">Approved scope changes create immutable versions.</span>
        <button type="button" className="button secondary" onClick={onClose}>Done</button>
      </div>
    </dialog>
  )
}
