import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, GitFork, MessagesSquare, Quote, X } from 'lucide-react'
import { useResource } from '../hooks/useResource'
import { getSimulation, updateSimulation } from '../services/api'
import { ErrorMessage, Loading } from './States'

function Interpretation({ option, number, items, selected, pending, resolved, onSelect, sharedQuote, onOpenRequirement }) {
  const related = option.related_requirement_ids.map(id => items.find(item => item.id === id)).filter(Boolean)

  return <article className={'interpretation-card' + (selected ? ' is-selected' : '')}>
    <div className="inline-actions interpretation-badges">
      <span className="review-option-number">Option {number}</span>
      <span className="review-badge" data-tone={option.material_scope_change ? 'pending' : 'active'}>
        {option.material_scope_change ? 'Material scope impact' : 'Minimal scope impact'}
      </span>
    </div>
    <h3>{option.title}</h3>
    <p className="interpretation-summary">{option.explanation}</p>
    <dl>
      <div className="interpretation-section">
        <dt>Possible implementation</dt>
        <dd>{option.implementation}</dd>
      </div>
      <div className="interpretation-section">
        <dt>Scope &amp; practical impact</dt>
        <dd>
          <ul className="interpretation-impacts">
            {option.scope_implications.map(({ area, implication }, index) => (
              <li key={index}>
                <span className="interpretation-area">{area}</span>
                <span>{implication}</span>
              </li>
            ))}
          </ul>
        </dd>
      </div>
      {!!related.length && <div className="interpretation-section">
        <dt>Related requirements</dt>
        <dd>
          <ul>
            {related.map(item => <li key={item.id}>
              <button type="button" className="text-button interpretation-requirement" disabled={pending}
                onClick={() => onOpenRequirement(item.id)}>{item.description}<ArrowUpRight size={13} aria-hidden="true" /></button>
            </li>)}
          </ul>
        </dd>
      </div>}
    </dl>
    <details className="interpretation-evidence" open={!sharedQuote || undefined}>
      <summary>Original client quote</summary>
      <blockquote>{option.evidence.quote}</blockquote>
    </details>
    <button type="button" className={`button ${selected ? 'primary' : 'secondary'} small`} aria-pressed={selected}
      disabled={pending || resolved || selected} onClick={onSelect}>
      {selected && <Check size={14} aria-hidden="true" />}
      {selected ? 'Selected interpretation' : 'Select interpretation'}
    </button>
  </article>
}

export default function MisunderstandingSimulator({
  analysisId, candidate, items, onClose, onQuestionUpdate, onScopeReview, onOpenRequirement,
}) {
  const dialog = useRef(null)
  const questionId = candidate.question.id
  const hasSimulation = candidate.has_simulation
  const load = useCallback(
    signal => getSimulation(analysisId, questionId, hasSimulation, signal),
    [analysisId, questionId, hasSimulation],
  )
  const { data, loading, error, retry } = useResource(load)
  const [saved, setSaved] = useState(null)
  const [draftAnswer, setDraftAnswer] = useState(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState(null)
  const [copied, setCopied] = useState('')
  const simulation = saved || data

  useEffect(() => {
    const node = dialog.current
    const trigger = document.activeElement
    node.showModal()
    return () => {
      node.close()
      trigger?.focus()
    }
  }, [])

  async function update(action, fields = {}) {
    if (pending || !simulation) return
    setPending(true)
    setFailure(null)
    try {
      const result = await updateSimulation(analysisId, questionId, {
        action,
        expected_revision: simulation.revision,
        expected_question_revision: simulation.question_revision,
        ...fields,
      })
      setSaved(result)
      if (result.question_revision !== simulation.question_revision) {
        setDraftAnswer(null)
        await onQuestionUpdate()
      }
    } catch (err) {
      setFailure(err)
    } finally {
      setPending(false)
    }
  }

  async function copyQuestion() {
    try {
      await navigator.clipboard.writeText(simulation.question.question)
      setCopied('Question copied.')
    } catch {
      setCopied('Select the question text to copy it.')
    }
  }

  function refresh() {
    setSaved(null)
    setDraftAnswer(null)
    setFailure(null)
    retry()
  }

  const answer = draftAnswer ?? simulation?.question.answer ?? ''
  const answerEdited = answer !== simulation?.question.answer
  const resolved = simulation?.question.resolution === 'resolved'
  const firstQuote = simulation?.interpretations[0]?.evidence.quote
  const sharedQuote = firstQuote && simulation.interpretations.every(option => option.evidence.quote === firstQuote)
  const nextAction = !answer.trim() ? 'Record the client’s wording when they reply.'
    : answerEdited ? 'Save the answer before marking the question resolved.'
      : resolved ? 'The confirmed answer has been saved to the brief.' : 'Confirm the saved answer to resolve the question.'
  const status = {
    open: 'Ready for review', selected: 'Interpretation selected for review',
    rejected: 'All interpretations rejected', awaiting_client: 'Awaiting client clarification',
    answer_recorded: 'Client answer recorded', resolved: 'Ambiguity resolved',
  }
  const tone = resolved ? 'positive' : simulation?.status === 'rejected' ? 'negative'
    : simulation?.status === 'selected' ? 'active' : 'pending'

  return <dialog ref={dialog} className="export-dialog simulator-dialog review-dialog" aria-labelledby="simulator-title"
    onCancel={event => { event.preventDefault(); if (!pending) onClose() }}>
    <div className="panel-heading">
      <div className="icon-heading">
        <span className="icon-tile"><MessagesSquare size={18} /></span>
        <h2 id="simulator-title">Misunderstanding Simulator</h2>
      </div>
      <button className="square-button quiet" type="button" aria-label="Close simulator" disabled={pending} onClick={onClose}>
        <X size={19} />
      </button>
    </div>
    <div className="export-body">
      {loading && <Loading>Preparing interpretations…</Loading>}
      {error && <ErrorMessage message={error} retry={refresh} />}
      {failure && <ErrorMessage message={failure.message} retry={failure.status === 409 ? refresh : null} />}
      {simulation && <>
        <section className="interpretation-question" aria-labelledby="simulator-question-title">
          {(simulation.evidence?.quote || sharedQuote) && <div className="workspace-client-wording">
            <strong><Quote size={14} aria-hidden="true" /> Original client wording</strong>
            <blockquote>{simulation.evidence?.quote || firstQuote}</blockquote>
          </div>}
          <div>
            <h3 id="simulator-question-title">What to ask the client</h3>
            <p>{simulation.question.question}</p>
            <button type="button" className="text-button simulator-answer-jump" onClick={() => {
              const answerField = document.getElementById('simulator-client-answer')
              answerField?.focus({ preventScroll: true })
              answerField?.scrollIntoView({ block: 'center' })
            }}>Go to client answer</button>
          </div>
        </section>
        <header className="workspace-feature-heading">
          <h3 className="review-icon-heading"><GitFork size={17} aria-hidden="true" /> Possible interpretations</h3>
          <p>Compare the AI suggestions against the original wording.</p>
        </header>
        <div className="interpretation-grid">
          {simulation.interpretations.map((option, index) => <Interpretation key={option.id} option={option} items={items} number={index + 1}
            selected={option.id === simulation.selected_interpretation_id} pending={pending} resolved={resolved}
            sharedQuote={sharedQuote} onOpenRequirement={onOpenRequirement} onSelect={() => update('select', { interpretation_id: option.id })} />)}
        </div>
        <div className="inline-actions simulator-actions">
          <button type="button" className="button secondary small" disabled={pending || resolved || simulation.status === 'rejected'}
            onClick={() => update('reject_all')}>Reject all interpretations</button>
          <button type="button" className="button secondary small" disabled={pending}
            onClick={() => update('request_clarification')}>Request clarification</button>
          <button type="button" className="button secondary small" onClick={copyQuestion}>Copy question</button>
        </div>
        {copied && <p className="small-text" role="status">{copied}</p>}
          <section className="interpretation-question review-client-confirmation" aria-label="Client answer" data-tone={tone}>
          <div className="scope-change-head">
            <h3>Confirm with the client</h3>
            <span className="review-badge" data-tone={tone} role="status">{pending ? 'Saving…' : status[simulation.status]}</span>
          </div>
          <label className="field">
            <span>Actual client answer</span>
            <textarea id="simulator-client-answer" rows={2} value={answer} onChange={event => setDraftAnswer(event.target.value)} maxLength={10000} disabled={pending} />
          </label>
          <p>{nextAction}</p>
          <div className="inline-actions">
            <button className={`button ${answerEdited ? 'primary' : 'secondary'} small`} type="button" disabled={pending || !answer.trim() || !answerEdited}
              onClick={() => update('record_answer', { client_answer: answer })}>Record client answer</button>
            <button className={`button ${answerEdited ? 'secondary' : 'primary'} small`} type="button" disabled={pending || !answer.trim() || answerEdited}
              onClick={() => update('resolve')}>{simulation.status === 'resolved' ? 'Confirm resolution again' : 'Mark resolved'}</button>
            {simulation.scope_review && <button className="button secondary small" type="button" disabled={pending}
              onClick={() => onScopeReview(simulation.scope_review.submission_id)}>Review scope change</button>}
          </div>
        </section>
      </>}
    </div>
  </dialog>
}
