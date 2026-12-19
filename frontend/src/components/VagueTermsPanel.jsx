import { useCallback, useEffect, useId, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight, GitFork, Highlighter, MessagesSquare } from 'lucide-react'
import { useResource } from '../hooks/useResource'
import { getSimulationCandidates } from '../services/api'
import { termReason } from '../utils/review'
import MisunderstandingSimulator from './MisunderstandingSimulator'
import PixelHeading from './PixelHeading'
import { EmptyState, ErrorMessage } from './States'
import StateIcon from './StateIcon'

export default function VagueTermsPanel({
  terms, questions = [], items = [], analysisId = null, selected, onSelect, linked, showEvidence,
  onOpenQuestions, openItem, onQuestionUpdate, onScopeReview, autoOpenSimulator = false, onSimulatorOpened,
}) {
  const detailsId = useId()
  const [comparison, setComparison] = useState(null)
  const hasAmbiguity = Boolean(terms?.length || items.some(item => item.status === 'unclear'))
  const loadCandidates = useCallback(
    signal => analysisId && hasAmbiguity ? getSimulationCandidates(analysisId, signal) : [],
    [analysisId, hasAmbiguity],
  )
  const { data, loading, error, retry } = useResource(loadCandidates)
  const [previousCandidates, setPreviousCandidates] = useState([])
  if (data && previousCandidates !== data) setPreviousCandidates(data)
  const candidateList = data ?? (loading ? previousCandidates : [])
  const candidates = new Map(candidateList.map(candidate => [candidate.question.id, candidate]))

  useEffect(() => {
    if (!autoOpenSimulator || comparison || !candidateList.length) return
    const firstOpen = candidateList.find(c => c.question.resolution !== 'resolved') || candidateList[0]
    if (firstOpen) {
      setComparison(firstOpen)
      onSimulatorOpened?.()
    }
  }, [autoOpenSimulator, candidateList, comparison, onSimulatorOpened])

  const matchedQuestionIds = new Set()
  const termMatches = terms.map(entry => {
    const question = questions.find(q => q.id === entry.clarification_id)
      ?? questions.find(q => q.question === entry.question || q.question.toLowerCase().includes(entry.term.toLowerCase()))
    if (question) matchedQuestionIds.add(question.id)
    return { entry, question, candidate: question ? candidates.get(question.id) : null }
  })
  const extraCandidates = candidateList.filter(c => !matchedQuestionIds.has(c.question.id))

  return (
    <section className="panel" aria-labelledby="terms-title" data-tour="vague-terms">
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><Highlighter size={18} /></span>
          <div>
            <h2 id="terms-title" tabIndex={-1}><PixelHeading>Vague terms &amp; ambiguity</PixelHeading></h2>
            <p className="workspace-heading-note">Inspect ambiguous wording and compare plausible interpretations before confirming scope.</p>
          </div>
        </div>
        <span className="count">{terms.length}</span>
      </div>
      {error && <ErrorMessage message="Could not load interpretation comparisons." retry={retry} />}
      {terms.length ? (
        <div className="stack-list">
          {termMatches.map(({ entry, question, candidate }, index) => {
            return (
              <article key={index} className={'term-card ' + (selected === index ? 'selected' : '')}>
                <button type="button" className="term-toggle" onClick={() => onSelect(index)}
                  aria-expanded={selected === index} aria-controls={`${detailsId}-${index}`}>
                  <span className="term-word">{entry.term}</span>
                  <StateIcon active={selected === index} inactive={ChevronRight} selected={ChevronDown} size={17} />
                </button>
                <div id={`${detailsId}-${index}`} className="disclosure-panel" data-expanded={selected === index}
                  inert={selected !== index} aria-hidden={selected !== index}>
                  <div>
                    <div className="term-detail">
                      {entry.context && <blockquote>{entry.context}</blockquote>}
                      <h3>Why clarify it?</h3>
                      <p>{entry.reason || termReason(entry.term)}</p>
                      <h3>Follow-up question</h3>
                      <p>{entry.question}</p>
                      <div className="inline-actions">
                        {candidate && (
                          <button type="button" className="button secondary small" onClick={() => setComparison(candidate)}>
                            <GitFork size={14} />Compare interpretations
                          </button>
                        )}
                        {linked && (
                          <button type="button" className="text-button" onClick={showEvidence}>
                            View in source <ArrowUpRight size={14} />
                          </button>
                        )}
                        {question && onOpenQuestions && (
                          <button type="button" className="text-button" onClick={() => onOpenQuestions(question.id)}>
                            <MessagesSquare size={14} />Answer in clarifications
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : !extraCandidates.length && (
        <EmptyState icon={Highlighter} title="No vague terms to review">
          This brief contains no flagged expressions.
        </EmptyState>
      )}
      {extraCandidates.length > 0 && (
        <div className="groups" style={{ marginTop: terms.length ? '16px' : 0 }}>
          <h3 className="group-title unclear">
            <span className="classification-dot" />Ambiguous statements ready for simulation<span>{extraCandidates.length}</span>
          </h3>
          {extraCandidates.map(candidate => (
            <article key={candidate.question.id} className="question-card">
              {candidate.evidence?.quote && <blockquote>{candidate.evidence.quote}</blockquote>}
              <h4 className="question-title">{candidate.question.question}</h4>
              <div className="inline-actions">
                <button type="button" className="button secondary small" onClick={() => setComparison(candidate)}>
                  <GitFork size={14} />Compare interpretations
                </button>
                {candidate.requirement_id && openItem && (
                  <button type="button" className="text-button" onClick={() => openItem(candidate.requirement_id)}>
                    View linked requirement <ArrowUpRight size={13} />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {comparison && <MisunderstandingSimulator analysisId={analysisId} candidate={comparison} items={items}
        onOpenRequirement={id => { setComparison(null); openItem?.(id) }}
        onClose={() => { setComparison(null); retry() }}
        onQuestionUpdate={onQuestionUpdate}
        onScopeReview={submissionId => { setComparison(null); retry(); onScopeReview?.(submissionId) }} />}
    </section>
  )
}
