import { useCallback, useEffect, useRef, useState } from 'react'
import { MessagesSquare, X } from 'lucide-react'
import { useResource } from '../hooks/useResource'
import { getSimulation, updateSimulation } from '../services/api'
import { ErrorMessage, Loading } from './States'

function Interpretation({ option, items, selected, disabled, onSelect }) {
  const related = option.related_requirement_ids.map(id => items.find(item => item.id === id)).filter(Boolean)

  return <article className={'interpretation-card' + (selected ? ' is-selected' : '')}>
    <div className="inline-actions interpretation-badges">
      <span className="count interpretation-badge-speculative">Speculative · AI suggestion</span>
      <span className={'count ' + (option.material_scope_change ? 'interpretation-badge-material' : 'interpretation-badge-minor')}>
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
            {related.map(item => <li key={item.id}>{item.description}</li>)}
          </ul>
        </dd>
      </div>}
      <div className="interpretation-section">
        <dt>Original client quote</dt>
        <dd><blockquote>{option.evidence.quote}</blockquote></dd>
      </div>
    </dl>
    <button type="button" className="button secondary small" aria-pressed={selected}
      disabled={disabled || selected} onClick={onSelect}>
      {selected ? 'Selected interpretation' : 'Select interpretation'}
    </button>
  </article>
}

export default function MisunderstandingSimulator({
  analysisId, candidate, items, onClose, onQuestionUpdate, onScopeReview,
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
  const status = {
    open: 'Ready for review', selected: 'Interpretation selected for review',
    rejected: 'All interpretations rejected', awaiting_client: 'Awaiting client clarification',
    answer_recorded: 'Client answer recorded', resolved: 'Ambiguity resolved',
  }

  return <dialog ref={dialog} className="export-dialog simulator-dialog" aria-labelledby="simulator-title"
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
          <h3 id="simulator-question-title">Client clarification question</h3>
          <p>{simulation.question.question}</p>
          <div className="inline-actions">
            <button type="button" className="button secondary small" disabled={pending}
              onClick={() => update('request_clarification')}>Request clarification</button>
            <button type="button" className="button secondary small" onClick={copyQuestion}>Copy question</button>
          </div>
          {copied && <p className="small-text" role="status">{copied}</p>}
        </section>
        <p className="small-text interpretation-note">
          Speculative readings are unconfirmed AI hypotheses derived from the client&apos;s verbatim quote.
        </p>
        <div className="interpretation-grid">
          {simulation.interpretations.map(option => <Interpretation key={option.id} option={option} items={items}
            selected={option.id === simulation.selected_interpretation_id} disabled={pending || resolved}
            onSelect={() => update('select', { interpretation_id: option.id })} />)}
        </div>
        <div className="inline-actions">
          <button type="button" className="button secondary small" disabled={pending || resolved || simulation.status === 'rejected'}
            onClick={() => update('reject_all')}>Reject all interpretations</button>
          <span className="small-text" role="status">{status[simulation.status]}</span>
        </div>
        <section className="interpretation-question" aria-label="Client answer">
          <label className="field">
            <span>Actual client answer</span>
            <textarea value={answer} onChange={event => setDraftAnswer(event.target.value)} maxLength={10000} disabled={pending} />
          </label>
          <div className="inline-actions">
            <button className="button secondary small" type="button" disabled={pending || !answer.trim() || !answerEdited}
              onClick={() => update('record_answer', { client_answer: answer })}>Record client answer</button>
            <button className="button primary small" type="button" disabled={pending || !answer.trim() || answerEdited}
              onClick={() => update('resolve')}>{simulation.status === 'resolved' ? 'Confirm resolution again' : 'Mark resolved'}</button>
            {simulation.scope_review && <button className="button secondary small" type="button" disabled={pending}
              onClick={() => onScopeReview(simulation.scope_review.submission_id)}>Review scope change</button>}
          </div>
        </section>
      </>}
    </div>
  </dialog>
}
