import { ArrowUpRight, ChevronDown, ChevronRight, Highlighter, MessagesSquare } from 'lucide-react'
import { termReason } from '../utils/review'
import PixelHeading from './PixelHeading'
import { EmptyState } from './States'

export default function VagueTermsPanel({ terms, questions = [], selected, onSelect, linked, showEvidence, onOpenQuestions }) {
  return (
    <section className="panel" aria-labelledby="terms-title">
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><Highlighter size={18} /></span>
          <h2 id="terms-title"><PixelHeading>Vague terms</PixelHeading></h2>
        </div>
        <span className="count">{terms.length}</span>
      </div>
      {terms.length ? (
        <div className="stack-list">
          {terms.map((entry, index) => {
            const question = questions.find(q => q.id === entry.clarification_id)
              ?? questions.find(q => q.question === entry.question || q.question.toLowerCase().includes(entry.term.toLowerCase()))
            return (
              <article key={index} className={'term-card ' + (selected === index ? 'selected' : '')}>
                <button type="button" className="term-toggle" onClick={() => onSelect(index)} aria-expanded={selected === index}>
                  <span className="term-word">{entry.term}</span>
                  {selected === index ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                </button>
                {selected === index && (
                  <div className="term-detail">
                    {entry.context && <blockquote>{entry.context}</blockquote>}
                    <h3>Why clarify it?</h3>
                    <p>{entry.reason || termReason(entry.term)}</p>
                    <h3>Follow-up question</h3>
                    <p>{entry.question}</p>
                    <div className="inline-actions">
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
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <EmptyState icon={Highlighter} title="No vague terms to review">
          This brief contains no flagged expressions.
        </EmptyState>
      )}
    </section>
  )
}
