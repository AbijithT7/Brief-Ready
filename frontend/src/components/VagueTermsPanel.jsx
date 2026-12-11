import { ArrowUpRight, ChevronDown, ChevronRight, Highlighter } from 'lucide-react'
import { termReason } from '../utils/review'
import { EmptyState } from './States'

export default function VagueTermsPanel({ terms, selected, onSelect, linked, showEvidence }) {
  return <section className="panel" aria-labelledby="terms-title">
    <div className="panel-heading"><div className="icon-heading"><span className="icon-tile amber"><Highlighter size={20} /></span><h2 id="terms-title">Vague terms</h2></div><span className="count">{terms.length}</span></div>
    {terms.length ? <div className="stack-list">{terms.map((entry, index) => <article key={index} className={'term-card ' + (selected === index ? 'selected' : '')}>
      <button className="term-toggle" onClick={() => onSelect(index)} aria-expanded={selected === index}>
        <span className="term-word">{entry.term}</span>{selected === index ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
      </button>
      {selected === index && <div className="term-detail">
        {entry.context && <blockquote>{entry.context}</blockquote>}
        <h3>Why clarify it?</h3><p>{termReason(entry.term)}</p>
        <h3>Follow-up question</h3><p>{entry.question}</p>
        {linked && <button className="text-button" onClick={showEvidence}>View in source <ArrowUpRight size={14} /></button>}
      </div>}
    </article>)}</div> : <EmptyState icon={Highlighter} title="No vague terms to review">This brief contains no flagged expressions.</EmptyState>}
  </section>
}
