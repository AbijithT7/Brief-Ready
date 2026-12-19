import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Clock3, History, Layers3, Send, X } from 'lucide-react'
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

const impactLabels = {
  deliverable: 'Deliverable', requirement: 'Requirement', dependency: 'Dependency',
  acceptance_criterion: 'Acceptance criterion', project_decision: 'Project decision',
}

export default function ScopeTimeMachine({ analysisId, projectName, canSubmit = true, initialSubmissionId, onClose, onOpenVerification }) {
  const dialog = useRef(null)
  const proposalHeading = useRef(null)
  const updateField = useRef(null)
  const [versions, setVersions] = useState([])
  const [latest, setLatest] = useState(null)
  const [historical, setHistorical] = useState(null)
  const [submissions, setSubmissions] = useState([])
  const [submission, setSubmission] = useState(null)
  const [loading, setLoading] = useState(true)
  const [action, setAction] = useState(null)
  const busy = action !== null
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [affectedChecks, setAffectedChecks] = useState(0)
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
    setAction('publish')
    setError('')
    setNotice('')
    try {
      const created = await publishScopeBaseline(analysisId)
      setHistorical(null)
      setLatest(created)
      setVersions(current => [created, ...current.filter(row => row.version !== created.version)])
      setNotice(`Approved scope version ${created.version} published.`)
      requestAnimationFrame(() => updateField.current?.focus())
    } catch (err) {
      setError(err.message)
    } finally {
      setAction(null)
    }
  }

  async function analyseUpdate(event) {
    event.preventDefault()
    if (!message.trim()) return
    setAction('analyse')
    setError('')
    setNotice('')
    try {
      const created = await submitScopeMessage(analysisId, message.trim())
      setSubmission(created)
      setSubmissions(current => [created, ...current.filter(row => row.id !== created.id)])
      setMessage('')
      setNotice('Client message compared against the approved scope.')
      requestAnimationFrame(goToProposal)
    } catch (err) {
      setError(err.message)
    } finally {
      setAction(null)
    }
  }

  async function review(change, decision) {
    if (!submission || !latest) return
    setAction('review')
    setError('')
    setNotice('')
    setAffectedChecks(0)
    try {
      const updated = await reviewScopeChange(analysisId, submission.id, change.id, decision, latest.version)
      setSubmission(updated)
      const savedChange = updated.changes.find(row => row.id === change.id)
      if (decision === 'approved') {
        setAffectedChecks(savedChange?.impacts.filter(impact => impact.id.startsWith('criterion:')).length ?? 0)
      }
      setNotice(decision === 'approved' ? 'Change approved and a new scope version published.' : 'Change rejected.')
      const versionRows = await getScopeVersions(analysisId)
      setVersions(versionRows)
      if (versionRows.length) setLatest(await getLatestScope(analysisId))
      setHistorical(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setAction(null)
    }
  }

  async function viewVersion(value) {
    setError('')
    if (Number(value) === latest.version) {
      setHistorical(null)
      return
    }
    setAction('version')
    try {
      setHistorical(await getScopeVersion(analysisId, value))
    } catch (err) {
      setError(err.message)
    } finally {
      setAction(null)
    }
  }

  const snapshot = historical || latest
  const pendingChanges = submission?.changes.filter(change => change.status === 'pending').length ?? 0

  function goToProposal() {
    proposalHeading.current?.focus({ preventScroll: true })
    proposalHeading.current?.scrollIntoView({ block: 'start' })
  }

  async function exportSnapshot() {
    setAction('export')
    setError('')
    setNotice('')
    try {
      await savePdf({ analysis_id: analysisId, project_name: projectName }, snapshot.version)
      setNotice(`Scope version ${snapshot.version} PDF downloaded.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setAction(null)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="export-dialog scope-dialog review-dialog"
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
            {notice && <p className="small-text" role="status"><span className="motion-confirm confirmation-text" key={notice}>{notice}</span></p>}
            {affectedChecks > 0 && onOpenVerification && <div className="inline-actions">
              <p className="small-text">{affectedChecks} {affectedChecks === 1 ? 'criterion needs' : 'criteria need'} re-verification.</p>
              <button type="button" className="button secondary small" onClick={onOpenVerification}>Open Definition of Done</button>
            </div>}
            {!latest ? (
              <section className="scope-empty">
                <h3>No approved scope yet</h3>
                <p>
                  Publish the accepted requirements from this saved brief as version 1 to start tracking
                  scope changes over time.
                </p>
                <button type="button" className="button primary" disabled={busy} onClick={publishBaseline}
                  data-progress aria-busy={action === 'publish'}>
                  <Clock3 size={15} />{action === 'publish' ? 'Publishing…' : 'Publish approved scope baseline'}
                </button>
              </section>
            ) : (
              <div className="scope-layout">
                <section className="scope-card">
                  <div className="scope-card-head">
                    <div>
                      <h3>Approved scope · version {snapshot.version}</h3>
                      <p className="small-text">Approved {formatDate(snapshot.approved_at)} · {snapshot.requirements.length} requirement(s)</p>
                    </div>
                    <span className="review-badge" data-tone={historical ? 'active' : 'positive'}>
                      {historical ? 'Earlier version' : 'Current version'}
                    </span>
                  </div>
                  {pendingChanges > 0 && (
                    <button type="button" className="text-button scope-review-shortcut" onClick={goToProposal}>
                      {pendingChanges === 1 ? 'Review 1 pending change' : `Review ${pendingChanges} pending changes`}
                    </button>
                  )}
                  {versions.length > 1 && <label className="field">
                    <span>Scope version</span>
                    <select disabled={busy} value={snapshot.version} onChange={event => viewVersion(event.target.value)}>
                      {versions.map(row => (
                        <option value={row.version} key={row.version}>Version {row.version}{row.version === latest.version ? ' (current)' : ''}</option>
                      ))}
                    </select>
                  </label>}
                  <button type="button" className="button secondary small" disabled={busy} onClick={exportSnapshot}
                    data-progress aria-busy={action === 'export'}>
                    Download version {snapshot.version} PDF
                  </button>
                  <ul className="scope-requirements" aria-label="Approved requirements">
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
                  <details className="review-version-history">
                    <summary>Approved version timeline ({versions.length})</summary>
                    <ol className="review-timeline">
                      {[...versions].sort((a, b) => b.version - a.version).map(version => (
                        <li key={version.version} aria-current={version.version === snapshot.version ? 'true' : undefined}>
                          <span><strong>Version {version.version}</strong><small>{formatDate(version.approved_at)}</small></span>
                          {version.version === snapshot.version
                            ? <span className="review-badge" data-tone="active">Viewing</span>
                            : <button type="button" className="text-button" disabled={busy}
                              onClick={() => viewVersion(version.version)}>View v{version.version}</button>}
                        </li>
                      ))}
                    </ol>
                  </details>
                </section>

                <div className="scope-work">
                  {canSubmit ? (
                    <form className="scope-submit" onSubmit={analyseUpdate}>
                      <label className="field">
                        <span>New client message to compare with approved scope</span>
                        <textarea
                          ref={updateField}
                          rows={2}
                          maxLength={100000}
                          value={message}
                          onChange={event => setMessage(event.target.value)}
                          placeholder="Paste the client's update or new message…"
                          disabled={busy}
                        />
                      </label>
                      <button type="submit" className="button primary" disabled={busy || !message.trim()}
                        data-progress aria-busy={action === 'analyse'}>
                        <Send size={15} />{action === 'analyse' ? 'Analysing update…' : 'Analyse scope update'}
                      </button>
                    </form>
                  ) : (
                    <p className="demo-notice">Demo accounts can review published scope versions. Create a personal account to analyse new messages.</p>
                  )}

                  {submission && (
                    <section className="scope-changes" aria-label="Proposed scope changes">
                      <header className="workspace-feature-heading">
                        <h3 ref={proposalHeading} tabIndex={-1}>Review proposed changes</h3>
                        <p>{formatDate(submission.submitted_at)} · Compared with version {submission.base_version}</p>
                      </header>
                      <details className="scope-message">
                        <summary>Read the full client update</summary>
                        <blockquote className="scope-source">{submission.source_text}</blockquote>
                      </details>
                      {!submission.changes.length && <p>No changes were found in this update.</p>}
                      {submission.changes.map(change => (
                        <article key={change.id} className="scope-change" data-decision={change.status}>
                          <div className="scope-change-head">
                            <span className="project-status-badge scope-classification">{change.classification}</span>
                            <span className="project-status-badge scope-decision" data-status={change.status}>
                              {change.status === 'pending' ? 'Awaiting review' : change.status}
                            </span>
                            {change.approved_version && <span className="count">Approved v{change.approved_version}</span>}
                          </div>
                          <div className="scope-comparison">
                            <div>
                              <h4>Previously agreed</h4>
                              <p>{change.previous_requirement?.description || 'No existing requirement'}</p>
                              {change.original_source_quote && <blockquote>“{change.original_source_quote}”</blockquote>}
                            </div>
                            <ArrowRight className="review-comparison-arrow" size={16} aria-hidden="true" />
                            <div>
                              <h4>Proposed wording</h4>
                              <p>{change.proposed_requirement?.description || (change.classification === 'removed' ? 'Remove this requirement' : 'No replacement wording')}</p>
                              {change.new_source_quote && <blockquote>“{change.new_source_quote}”</blockquote>}
                            </div>
                          </div>
                          <p className="small-text">{change.explanation}</p>
                          {change.impacts?.length > 0 && <details className="review-scope-impact">
                            <summary><Layers3 size={15} aria-hidden="true" /> Impact on the brief ({change.impacts.length})</summary>
                            <ul>
                              {change.impacts.map(impact => <li key={impact.id}>
                                <span className="review-badge" data-tone={impact.status === 'confirmed' ? 'positive' : 'pending'}>
                                  {impactLabels[impact.kind] || impact.kind} · {impact.status === 'confirmed' ? 'Confirmed' : 'AI suggested'}
                                </span>
                                <p>{impact.description}</p>
                              </li>)}
                            </ul>
                          </details>}
                          {change.reviewed_at && <p className="small-text">Reviewed {formatDate(change.reviewed_at)}</p>}
                          {!!change.clarification_questions?.length && (
                            <ul className="scope-questions">
                              {change.clarification_questions.map((question, index) => <li key={index}>{question}</li>)}
                            </ul>
                          )}
                          {change.status === 'pending' && canSubmit && (
                            <div className="scope-review-actions">
                              <p className="small-text" id={`scope-decision-${change.id}`}>
                                {['contradiction', 'uncertain'].includes(change.classification)
                                  ? 'Clarify this update before it can be approved.'
                                  : 'Approving publishes a new scope version. Rejecting keeps the current version.'}
                              </p>
                              <div className="inline-actions">
                                <button type="button" className="button primary small" aria-describedby={`scope-decision-${change.id}`} disabled={busy || ['contradiction', 'uncertain'].includes(change.classification)} onClick={() => review(change, 'approved')}>
                                  <Check size={14} />Approve
                                </button>
                                <button type="button" className="button destructive small" disabled={busy} onClick={() => review(change, 'rejected')}>
                                  Reject
                                </button>
                              </div>
                            </div>
                          )}
                          {change.status === 'pending' && !canSubmit && change.classification !== 'contradiction' && (
                            <p className="small-text">Personal accounts can approve or reject pending scope changes.</p>
                          )}
                        </article>
                      ))}
                    </section>
                  )}

                  <details className="scope-history">
                    <summary>Submission history ({submissions.length})</summary>
                    {submissions.length ? (
                      <ul>
                        {submissions.map(row => (
                          <li key={row.id}>
                            <span>{formatDate(row.submitted_at)}</span>
                            <span>Compared with v{row.base_version} · Reviewed against v{row.review_version}</span>
                            <button type="button" className="text-button" onClick={async () => {
                            try {
                              setSubmission(await getScopeSubmission(analysisId, row.id))
                              requestAnimationFrame(goToProposal)
                            } catch (err) {
                              setError(err.message)
                            }
                            }}>View changes</button>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="small-text">No scope updates have been submitted yet.</p>}
                  </details>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="export-actions">
        <span className="small-text">Each approved version stays available in scope history.</span>
        <button type="button" className="button secondary" onClick={onClose}>Done</button>
      </div>
    </dialog>
  )
}
