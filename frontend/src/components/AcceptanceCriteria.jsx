import { useCallback, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { useResource } from '../hooks/useResource'
import {
  attachCriterionEvidence, generateAcceptanceCriteria, getLatestScope, listAcceptanceCriteria, updateAcceptanceCriterion,
} from '../services/api'
import { ErrorMessage, Loading } from './States'

const statuses = {
  not_started: 'Not Started', in_progress: 'In Progress', needs_review: 'Needs Review', passed: 'Passed', failed: 'Failed',
}
const events = {
  generate: 'Draft generated', edit_definition: 'Criterion edited', approve_definition: 'Criterion approved',
  start: 'Verification started', attach_evidence: 'Evidence attached', submit: 'Submitted for review',
  approve: 'Marked Passed', reject: 'Marked Failed', scope_changed: 'Scope changed',
}
const timestamp = value => new Date(value).toLocaleString()

function Criterion({ criterion, busy, change, attach, openScope, actorLabel, tasks }) {
  const [editing, setEditing] = useState(null)
  const [label, setLabel] = useState('')
  const [notes, setNotes] = useState('')
  const [url, setUrl] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const { status, scope_impact: impact, definition_approval: approval } = criterion
  const source = criterion.supporting_evidence
  const lastRejection = criterion.history.findLastIndex(event => event.action === 'reject')
  const canSubmit = criterion.history.slice(lastRejection + 1).some(event => event.action === 'attach_evidence')
  const linkedTasks = tasks.filter(task => criterion.deliverable_ids.includes(task.id))

  return <article className="question-card acceptance-criterion">
    <header className="question-header-row">
      <h4 className="question-title">{criterion.title}</h4>
      <span className="count">{statuses[status]}</span>
    </header>
    <p className="small-text">
      Scope version {criterion.scope_version} · {approval ? 'Criterion approved' : status === 'not_started' ? 'Proposed criterion' : 'Existing criterion'}
    </p>
    {impact && <div className="acceptance-impact">
      <p><strong>{impact.classification === 'removed' ? 'Removed from approved scope' : 'Re-verification needed'}</strong> · Scope version {impact.scope_version}</p>
      <button type="button" className="text-button" onClick={() => openScope(impact.submission_id)}>View approved scope change</button>
    </div>}
    {editing ? (
      <form className="acceptance-fields" onSubmit={event => {
        event.preventDefault()
        change(criterion, 'edit_definition', { definition: editing })
      }}>
        {[['title', 'Criterion title', 160], ['verification_steps', 'Verification steps', 2000], ['expected_result', 'Expected result', 2000]].map(([field, name, maxLength]) => (
          <label className="field" key={field}><span>{name}</span>
            {field === 'title'
              ? <input required value={editing[field]} maxLength={maxLength} onChange={event => setEditing({ ...editing, [field]: event.target.value })} />
              : <textarea required rows={2} value={editing[field]} maxLength={maxLength} onChange={event => setEditing({ ...editing, [field]: event.target.value })} />}
          </label>
        ))}
        <div className="inline-actions">
          <button type="submit" className="button primary small" disabled={busy || Object.values(editing).some(value => !value.trim())}>Save criterion</button>
          <button type="button" className="button secondary small" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
        </div>
      </form>
    ) : <dl className="acceptance-fields">
      <div><dt>Verification steps</dt><dd>{criterion.verification_steps}</dd></div>
      <div><dt>Expected result</dt><dd>{criterion.expected_result}</dd></div>
    </dl>}
    <details>
      <summary>Requirement and source evidence</summary>
      <p>{criterion.requirement.description}</p>
      {source ? <>
        <blockquote>{source.quote}</blockquote>
        <p className="small-text">{source.kind === 'approved_clarification' ? 'Approved client clarification' : 'Original client message'}</p>
      </> : <p className="small-text">No supporting quote was recorded for this criterion.</p>}
      {linkedTasks.length > 0 && <p className="small-text">Deliverables · {linkedTasks.map(task => task.description).join(' · ')}</p>}
    </details>
    {!impact && !editing && status === 'not_started' && <div className="inline-actions">
      <button type="button" className="button secondary small" disabled={busy} onClick={() => setEditing({
        title: criterion.title, verification_steps: criterion.verification_steps, expected_result: criterion.expected_result,
      })}>Edit criterion</button>
      {approval
        ? <button type="button" className="button primary small" disabled={busy} onClick={() => change(criterion, 'start')}>Start verification</button>
        : <button type="button" className="button primary small" disabled={busy} onClick={() => change(criterion, 'approve_definition')}>Approve criterion</button>}
    </div>}
    {criterion.evidence.length > 0 && <details>
      <summary>Verification evidence ({criterion.evidence.length})</summary>
      <ul className="acceptance-fields">
        {criterion.evidence.map(entry => <li key={entry.id}>
          <strong>{entry.label}</strong>
          {entry.notes && <p>{entry.notes}</p>}
          {entry.url && <a className="text-button" href={entry.url} target="_blank" rel="noreferrer">Open evidence link</a>}
          <p className="small-text">{actorLabel(entry.attached_by)} · {timestamp(entry.attached_at)}</p>
        </li>)}
      </ul>
    </details>}
    {!impact && status === 'in_progress' && <>
      <form className="acceptance-fields" onSubmit={event => {
        event.preventDefault()
        attach(criterion, { label: label.trim(), notes: notes.trim() || null, url: url.trim() || null })
      }}>
        <label className="field"><span>Evidence label</span><input required value={label} maxLength={160} onChange={event => setLabel(event.target.value)} /></label>
        <label className="field"><span>Verification notes</span><textarea value={notes} rows={2} maxLength={10000} onChange={event => setNotes(event.target.value)} /></label>
        <label className="field"><span>Evidence link</span><input type="url" value={url} onChange={event => setUrl(event.target.value)} /></label>
        <div className="inline-actions">
          <button type="submit" className="button secondary small" disabled={busy || !label.trim() || !(notes.trim() || url.trim())}>Attach evidence</button>
          <button type="button" className="button primary small" disabled={busy || !canSubmit} onClick={() => change(criterion, 'submit')}>Submit for review</button>
        </div>
      </form>
    </>}
    {!impact && status === 'needs_review' && <div className="acceptance-fields">
      <label className="field"><span>Review note (required for failure)</span>
        <textarea value={reviewNote} onChange={event => setReviewNote(event.target.value)} rows={2} maxLength={2000} />
      </label>
      <div className="inline-actions">
        <button type="button" className="button primary small" disabled={busy} onClick={() => change(criterion, 'approve', { note: reviewNote.trim() || null })}>Mark passed</button>
        <button type="button" className="button secondary small" disabled={busy || !reviewNote.trim()} onClick={() => change(criterion, 'reject', { note: reviewNote.trim() })}>Mark failed</button>
        <button type="button" className="button secondary small" disabled={busy} onClick={() => change(criterion, 'start')}>Return to verification</button>
      </div>
    </div>}
    {!impact && status === 'failed' && <div className="inline-actions">
      <button type="button" className="button secondary small" disabled={busy} onClick={() => change(criterion, 'start')}>Restart verification</button>
    </div>}
    <details>
      <summary>Review history ({criterion.history.length})</summary>
      <ol className="history-list">
        {[...criterion.history].reverse().map((event, index) => <li key={index}>
          <strong>{events[event.action]}</strong> · {actorLabel(event.by)} · {timestamp(event.at)}
          {event.note && <p>{event.note}</p>}
          {event.evidence_ids.length > 0 && <p>Evidence · {event.evidence_ids.map(id => criterion.evidence.find(entry => entry.id === id)?.label).filter(Boolean).join(', ')}</p>}
          {event.previous_definition && <p>Previous definition · {event.previous_definition.title} · {event.previous_definition.verification_steps} · {event.previous_definition.expected_result}</p>}
        </li>)}
      </ol>
    </details>
  </article>
}

export default function AcceptanceCriteria({ analysisId, tasks, scopeOpen, openScope }) {
  const { user } = useAuth()
  const [selectedId, select] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState(null)
  const [clarification, setClarification] = useState(null)
  const load = useCallback(async signal => {
    if (scopeOpen) return null
    let scope
    try {
      scope = await getLatestScope(analysisId, signal)
    } catch (error) {
      if (error.status === 404) return null
      throw error
    }
    return { scope, criteria: await listAcceptanceCriteria(analysisId, signal) }
  }, [analysisId, scopeOpen])
  const { data, loading, error, retry } = useResource(load)
  const { scope, criteria = [] } = data || {}
  const current = criteria.filter(row => !row.scope_impact)
  const historical = criteria.filter(row => row.scope_impact)
  const passed = current.filter(row => row.status === 'passed').length
  const ready = new Set(current.map(row => row.requirement_id))
  const targets = scope?.requirements.filter(row => !ready.has(row.id)) ?? []
  const target = targets.find(row => row.id === selectedId) ?? targets[0]

  async function run(operation) {
    setBusy(true)
    setFailure(null)
    try {
      await operation()
      retry()
    } catch (err) {
      setFailure(err)
    } finally {
      setBusy(false)
    }
  }

  return <section className="acceptance-section panel-padding" aria-labelledby="acceptance-title">
    <h3 id="acceptance-title" className="deliverable-category-heading">Acceptance criteria</h3>
    {loading && <Loading>Loading acceptance criteria…</Loading>}
    {error && <ErrorMessage message={error} retry={retry} />}
    {failure && <ErrorMessage message={failure.message} retry={failure.status === 409 ? retry : null} />}
    {!loading && !error && !scope && <div className="inline-actions">
      <p className="small-text">Publish an approved scope to generate acceptance criteria.</p>
      <button type="button" className="button secondary small" onClick={() => openScope()}>Open Scope Time Machine</button>
    </div>}
    {scope && <>
      <div className="acceptance-fields">
        <p><strong>{passed} of {current.length} current criteria passed</strong> · Scope version {scope.version}</p>
        <progress value={passed} max={Math.max(current.length, 1)} aria-label="Acceptance verification progress" />
      </div>
      {target && <form className="acceptance-fields" onSubmit={event => {
        event.preventDefault()
        run(async () => {
          setClarification(null)
          const result = await generateAcceptanceCriteria(analysisId, target.id, scope.version)
          if (result.clarification_needed) setClarification({ version: scope.version, text: result.clarification_needed })
        })
      }}>
        <label className="field"><span>Approved requirement</span>
          <select value={target.id} disabled={busy} onChange={event => { select(event.target.value); setClarification(null) }}>
            {targets.map(row => <option key={row.id} value={row.id}>{row.description}</option>)}
          </select>
        </label>
        <div className="inline-actions">
          <button type="submit" className="button secondary small" disabled={busy}>Generate acceptance criteria</button>
        </div>
      </form>}
      {clarification?.version === scope.version && <p role="status" className="small-text">Clarification needed · {clarification.text}</p>}
      {[current, historical].map((group, index) => group.length > 0 &&
        <section className="acceptance-fields" key={index} aria-label={index ? 'Previous criteria' : 'Current criteria'}>
          {index === 1 && <h4>Previous criteria</h4>}
          {group.map(row => <Criterion key={row.id} criterion={row} busy={busy} tasks={tasks} openScope={openScope}
            actorLabel={actor => actor === user?.owner ? user.email || 'Project owner' : actor}
            change={(criterion, action, fields) => run(() => updateAcceptanceCriterion(analysisId, criterion, action, fields))}
            attach={(criterion, fields) => run(() => attachCriterionEvidence(analysisId, criterion, fields))} />)}
        </section>)}
    </>}
  </section>
}
