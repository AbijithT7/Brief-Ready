import { useCallback, useState } from 'react'
import { CheckCircle2, ClipboardCheck, FileText } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useResource } from '../hooks/useResource'
import {
  attachCriterionEvidence, generateAcceptanceCriteria, getLatestScope, listAcceptanceCriteria, updateAcceptanceCriterion,
} from '../services/api'
import { ErrorMessage, Loading } from './States'

const statuses = {
  not_started: 'Not Started', in_progress: 'In Progress', needs_review: 'Needs Review', passed: 'Passed', failed: 'Failed',
}
const criterionTones = { not_started: 'neutral', in_progress: 'active', needs_review: 'pending', passed: 'positive', failed: 'negative' }
const events = {
  generate: 'Draft generated', revise: 'Draft copied for re-verification', edit_definition: 'Criterion edited', approve_definition: 'Criterion approved',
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
  const decision = criterion.history.findLast(event => event.action === 'approve' || event.action === 'reject')
  const stage = status === 'not_started' ? (approval ? 1 : 0)
    : status === 'in_progress' ? 1 : status === 'needs_review' ? 2 : 3

  return <article className="question-card acceptance-criterion">
    <header className="question-header-row">
      <h4 className="question-title">{criterion.title}</h4>
      <span className="review-badge criterion-status" data-status={status} data-tone={criterionTones[status]}>{statuses[status]}</span>
    </header>
    <div className="review-criterion-requirement">
      <strong>Requirement</strong>
      <p>{criterion.requirement.description}</p>
    </div>
    <p className="small-text">
      Scope version {criterion.scope_version} · {approval ? 'Criterion approved' : status === 'not_started' ? 'Proposed criterion' : 'Existing criterion'}
      {decision && (status === 'passed' || status === 'failed') && <> · Reviewed by {actorLabel(decision.by)}</>}
    </p>
    {!impact && criterion.origin === 'revision' && !approval && <p className="small-text">
      Review the copied steps and expected result against the updated requirement before approval.
    </p>}
    {!impact && <ol className="criterion-stages" aria-label="Verification stages">
      {['Define', 'Verify', 'Review', 'Decision'].map((label, index) => (
        <li key={label} aria-current={stage === index ? 'step' : undefined} data-complete={index < stage}>{label}</li>
      ))}
    </ol>}
    {impact && <div className="acceptance-impact">
      <p><strong>{impact.classification === 'removed' ? 'Removed from approved scope' : 'Re-verification needed'}</strong> · Scope version {impact.scope_version}</p>
      <button type="button" className="text-button" onClick={() => openScope(impact.submission_id)}>View approved scope change</button>
    </div>}
    {editing ? (
      <form className="acceptance-fields" onSubmit={async event => {
        event.preventDefault()
        if (await change(criterion, 'edit_definition', { definition: editing })) setEditing(null)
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
    ) : <dl className="acceptance-fields criterion-test">
      <div><dt>Verification steps</dt><dd>{criterion.verification_steps}</dd></div>
      <div><dt>Expected result</dt><dd>{criterion.expected_result}</dd></div>
    </dl>}
    <details>
      <summary>Requirement and source evidence</summary>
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
    {criterion.evidence.length > 0 && <details className="review-verification-evidence">
      <summary><FileText size={15} aria-hidden="true" /> Verification evidence ({criterion.evidence.length})</summary>
      <ul className="acceptance-fields">
        {criterion.evidence.map(entry => <li key={entry.id}>
          <strong>{entry.label}</strong>
          {entry.notes && <p>{entry.notes}</p>}
          {entry.url && <a className="text-button" href={entry.url} target="_blank" rel="noreferrer">Open evidence link<span className="sr-only"> (new tab)</span></a>}
          <p className="small-text">{actorLabel(entry.attached_by)} · {timestamp(entry.attached_at)}</p>
        </li>)}
      </ul>
    </details>}
    {decision && (status === 'passed' || status === 'failed') && <div className="review-signoff" data-tone={criterionTones[status]}>
      <CheckCircle2 size={16} aria-hidden="true" />
      <div><strong>Human review recorded</strong>
        <p>{actorLabel(decision.by)} · {timestamp(decision.at)}</p>
      </div>
    </div>}
    {!impact && status === 'in_progress' && <>
      <form className="acceptance-fields" onSubmit={async event => {
        event.preventDefault()
        if (await attach(criterion, { label: label.trim(), notes: notes.trim() || null, url: url.trim() || null })) {
          setLabel('')
          setNotes('')
          setUrl('')
        }
      }}>
        <label className="field"><span>Evidence label</span><input required value={label} maxLength={160} onChange={event => setLabel(event.target.value)} /></label>
        <label className="field"><span>Verification notes</span><textarea value={notes} rows={2} maxLength={10000} onChange={event => setNotes(event.target.value)} /></label>
        <label className="field"><span>Evidence link</span><input type="url" value={url} onChange={event => setUrl(event.target.value)} /></label>
        <div className="inline-actions">
          <button type="submit" className="button secondary small" disabled={busy || !label.trim() || !(notes.trim() || url.trim())}>Attach evidence</button>
          <button type="button" className="button primary small" disabled={busy || !canSubmit} onClick={() => change(criterion, 'submit')}>Submit for review</button>
        </div>
        {!canSubmit && <p className="small-text">Attach verification evidence before submitting for review.</p>}
      </form>
    </>}
    {!impact && status === 'needs_review' && <div className="acceptance-fields">
      <label className="field"><span>Review note (required for failure)</span>
        <textarea value={reviewNote} onChange={event => setReviewNote(event.target.value)} rows={2} maxLength={2000} />
      </label>
      <div className="inline-actions">
        <button type="button" className="button primary small" disabled={busy} onClick={async () => {
          if (await change(criterion, 'approve', { note: reviewNote.trim() || null })) setReviewNote('')
        }}>Mark passed</button>
        <button type="button" className="button destructive small" disabled={busy || !reviewNote.trim()} onClick={async () => {
          if (await change(criterion, 'reject', { note: reviewNote.trim() })) setReviewNote('')
        }}>Mark failed</button>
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
  const [operation, setOperation] = useState(null)
  const busy = operation !== null
  const generating = operation === 'generate'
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
  const inReview = current.filter(row => row.status === 'needs_review').length
  const failed = current.filter(row => row.status === 'failed').length
  const inProgress = current.length - passed - inReview - failed
  const ready = new Set(current.map(row => row.requirement_id))
  const targets = scope?.requirements.filter(row => !ready.has(row.id)) ?? []
  const target = targets.find(row => row.id === selectedId) ?? targets[0]
  const affectedTargets = new Set(historical.map(row => row.requirement_id))
  const needsReverification = targets.filter(row => affectedTargets.has(row.id))

  async function run(work, kind = 'save') {
    setOperation(kind)
    setFailure(null)
    try {
      await work()
      retry()
      return true
    } catch (err) {
      setFailure(err)
      return false
    } finally {
      setOperation(null)
    }
  }

  return <section className="acceptance-section panel-padding" id="acceptance-criteria" tabIndex={-1} aria-label="Acceptance criteria">
    <header className="workspace-feature-heading">
      <h3 className="review-icon-heading"><ClipboardCheck size={20} aria-hidden="true" /> Definition of Done</h3>
      <p>Set a measurable test, attach evidence, and record a pass or fail after review.</p>
    </header>
    {loading && <Loading>Loading acceptance criteria…</Loading>}
    {error && <ErrorMessage message={error} retry={retry} />}
    {failure && <ErrorMessage message={failure.message} retry={failure.status === 409 ? retry : null} />}
    {!loading && !error && !scope && <div className="inline-actions">
      <p className="small-text">Publish an approved scope to generate acceptance criteria.</p>
      <button type="button" className="button secondary small" onClick={() => openScope()}>Open Scope Time Machine</button>
    </div>}
    {scope && <>
      <div className="acceptance-fields criterion-progress review-criterion-overview" aria-live="polite">
        <p><strong>{passed} of {current.length} current criteria passed</strong> · Scope version {scope.version}</p>
        {needsReverification.length > 0 && <p>{needsReverification.length} approved {needsReverification.length === 1 ? 'requirement needs' : 'requirements need'} re-verification.</p>}
        <progress value={passed} max={Math.max(current.length, 1)} aria-label="Acceptance verification progress" />
        <dl className="review-criterion-counts">
          <div data-tone="positive"><dt>Passed</dt><dd>{passed}</dd></div>
          <div data-tone="pending"><dt>Awaiting review</dt><dd>{inReview}</dd></div>
          <div data-tone="active"><dt>Incomplete</dt><dd>{inProgress}</dd></div>
          <div data-tone="negative"><dt>Failed</dt><dd>{failed}</dd></div>
        </dl>
      </div>
      {target && <form className="acceptance-fields criterion-generator" onSubmit={event => {
        event.preventDefault()
        run(async () => {
          setClarification(null)
          const result = await generateAcceptanceCriteria(analysisId, target.id, scope.version)
          if (result.clarification_needed) setClarification({ version: scope.version, text: result.clarification_needed })
        }, 'generate')
      }}>
        <label className="field"><span>Approved requirement</span>
          <select value={target.id} disabled={busy} onChange={event => { select(event.target.value); setClarification(null) }}>
            {targets.map(row => <option key={row.id} value={row.id}>{affectedTargets.has(row.id) ? 'Re-verify: ' : ''}{row.description}</option>)}
          </select>
        </label>
        <div className="inline-actions">
          <button type="submit" className="button secondary small" disabled={busy} data-progress aria-busy={generating}>
            {generating ? 'Generating acceptance criteria…' : 'Generate acceptance criteria'}
          </button>
          {affectedTargets.has(target.id) && <button type="button" className="button secondary small" disabled={busy}
            onClick={() => run(() => generateAcceptanceCriteria(analysisId, target.id, scope.version, true))}>
            Copy previous criteria for revision
          </button>}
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
