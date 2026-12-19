import { useCallback, useState } from 'react'
import { ArrowUpRight, Check, Copy, MessagesSquare, SkipForward } from 'lucide-react'
import { priorities } from '../utils/review'
import { useResource } from '../hooks/useResource'
import { getSimulationCandidates } from '../services/api'
import MisunderstandingSimulator from './MisunderstandingSimulator'
import PixelHeading from './PixelHeading'
import { EmptyState, ErrorMessage } from './States'

function formatTimestamp(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function Question({ q, busy, save, openItem, linked, compare, comparisonLoading }) {
  const [answer, setAnswer] = useState(q.answer || '')
  const [prevAnswer, setPrevAnswer] = useState(q.answer || '')
  const [notice, setNotice] = useState('')

  if ((q.answer || '') !== prevAnswer) {
    setPrevAnswer(q.answer || '')
    setAnswer(q.answer || '')
  }

  async function resolve() {
    const updated = await save('questions', q, { answer, resolution: 'resolved' })
    if (!updated) return
    if (updated.resolution === 'resolved') {
      setNotice('Answer saved and resolved. Any linked requirement and checklist changes have been saved.')
    } else {
      setNotice('Answer saved, but uncertain or vague wording kept this question open.')
    }
  }

  async function skip() {
    const updated = await save('questions', q, { answer, resolution: 'skipped' })
    if (updated) setNotice('Question skipped for now.')
  }

  async function reopen() {
    const updated = await save('questions', q, { resolution: 'open' })
    if (updated) setNotice('Question reopened for review.')
  }

  async function copyQuestion() {
    try {
      await navigator.clipboard.writeText(q.question)
      setNotice('Question copied.')
    } catch {
      setNotice('Copy unavailable. Select the question text to copy it.')
    }
  }

  const resolution = q.resolution || 'open'
  const priorityLabel = priorities[q.priority] ? `${q.priority} · ${priorities[q.priority]}` : q.priority

  return (
    <article id={'question-' + q.id} className={'question-card ' + resolution}>
      <header className="question-header-row">
        <span className={'priority ' + q.priority}>{priorityLabel}</span>
        <span className={'resolution-pill ' + resolution}>{resolution}</span>
      </header>
      <h4 className="question-title">{q.question}</h4>
      {linked && (
        <button type="button" className="text-button related-item" onClick={() => openItem(q.related_item_id)}>
          View linked requirement <ArrowUpRight size={13} />
        </button>
      )}
      {compare && <div className="question-compare">
        <div>
          <strong>Misunderstanding Simulator</strong>
          <p>Compare plausible meanings before confirming the client’s answer.</p>
        </div>
        <button type="button" className="button secondary small" onClick={comparisonLoading ? undefined : compare} disabled={busy}
          aria-disabled={comparisonLoading || undefined}>
          Compare interpretations <ArrowUpRight size={14} />
        </button>
      </div>}
      <label className="field question-answer-field">
        <span>{resolution === 'resolved' ? 'Saved answer (editable)' : 'Your answer'}</span>
        <textarea
          aria-label={'Answer: ' + q.question}
          placeholder="Enter a concrete answer (dates, counts, budget, or specific criteria)…"
          value={answer}
          disabled={busy}
          onChange={e => { setAnswer(e.target.value); setNotice('') }}
          maxLength={10000}
        />
      </label>
      <div className="inline-actions question-actions">
        <button type="button" className="button primary small" disabled={busy || !answer.trim()} onClick={resolve}>
          <Check size={14} />Save &amp; Resolve
        </button>
        <button type="button" className="button secondary small" disabled={busy} onClick={skip}>
          <SkipForward size={14} />Skip for Now
        </button>
        {resolution !== 'open' && (
          <button type="button" className="button secondary small" disabled={busy} onClick={reopen}>
            Reopen
          </button>
        )}
        <button type="button" className="button secondary small" onClick={copyQuestion}>
          <Copy size={14} />Copy Question
        </button>
      </div>
      {notice && <p className="small-text question-notice" role="status">{notice}</p>}
      {!!q.history?.length && (
        <details>
          <summary>Clarification history ({q.history.length})</summary>
          <div className="history-list">
            {q.history.map((entry, i) => (
              <p key={i}>
                <strong>{formatTimestamp(entry.at)}</strong> · {entry.resolution}: {entry.answer || 'No answer text'}
              </p>
            ))}
          </div>
        </details>
      )}
    </article>
  )
}

export default function QuestionsPanel({
  questions, items, vagueTerms, analysisId, busy, save, openItem, onQuestionUpdate, onScopeReview,
}) {
  const [comparison, setComparison] = useState(null)
  const hasAmbiguity = Boolean(vagueTerms?.length || items.some(item => item.status === 'unclear'))
  const loadCandidates = useCallback(
    signal => analysisId && hasAmbiguity ? getSimulationCandidates(analysisId, signal) : [],
    [analysisId, hasAmbiguity],
  )
  const { data, loading, error, retry } = useResource(loadCandidates)
  const [previousCandidates, setPreviousCandidates] = useState([])
  if (data && previousCandidates !== data) setPreviousCandidates(data)
  const candidates = new Map((data ?? (loading ? previousCandidates : [])).map(candidate => [candidate.question.id, candidate]))
  const sorted = [...questions].sort((a, b) => a.priority.localeCompare(b.priority))
  return (
    <section className="panel" aria-labelledby="questions-title" data-tour="questions">
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><MessagesSquare size={18} /></span>
          <h2 id="questions-title" tabIndex={-1}><PixelHeading>Clarifications</PixelHeading></h2>
        </div>
        <span className="count">{questions.length}</span>
      </div>
      <div className="groups">
        {error && <ErrorMessage message="Could not load interpretation comparisons." retry={retry} />}
        {sorted.length ? (
          sorted.map(q => (
            <Question
              key={q.id}
              q={q}
              busy={busy}
              save={save}
              openItem={openItem}
              linked={items.some(i => i.id === q.related_item_id)}
              compare={candidates.has(q.id) ? () => setComparison(candidates.get(q.id)) : null}
              comparisonLoading={loading}
            />
          ))
        ) : (
          <EmptyState icon={MessagesSquare} title="No outstanding questions">
            No clarification questions have been raised for this brief.
          </EmptyState>
        )}
      </div>
      {comparison && <MisunderstandingSimulator analysisId={analysisId} candidate={comparison} items={items}
        onOpenRequirement={id => { setComparison(null); openItem(id) }}
        onClose={() => { setComparison(null); retry() }}
        onQuestionUpdate={onQuestionUpdate}
        onScopeReview={submissionId => { setComparison(null); retry(); onScopeReview(submissionId) }} />}
    </section>
  )
}
