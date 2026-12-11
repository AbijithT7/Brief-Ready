import { CornerDownRight, MessagesSquare } from 'lucide-react'
import { priorities } from '../utils/review'
import { DecisionButtons, ReviewStatus } from './ReviewControls'
import { EmptyState } from './States'

export default function QuestionsPanel({ questions, items, busy, save, openItem }) {
  return <section className="panel" aria-labelledby="questions-title">
    <div className="panel-heading"><div className="icon-heading"><span className="icon-tile purple"><MessagesSquare size={20} /></span><h2 id="questions-title">Clarification questions</h2></div><span className="count">{questions.length}</span></div>
    {questions.length ? <div className="groups">{Object.entries(priorities).map(([priority, label]) => {
      const group = questions.filter(q => q.priority === priority)
      if (!group.length) return null
      return <section className="question-group" key={priority} aria-label={priority + ' ' + label}>
        <h3 className="priority-heading"><span className={'priority ' + priority}>{priority}</span>{label}</h3>
        {group.map(q => <article className="question-card" key={q.id}>
          <ReviewStatus value={q.user_status} /><h4>{q.question}</h4>
          {items.some(item => item.id === q.related_item_id) && <button type="button" className="text-button related-item" onClick={() => openItem(q.related_item_id)}><CornerDownRight size={14} />Related requirement</button>}
          <DecisionButtons value={q.user_status} disabled={busy} onChange={user_status => save('questions', q, { user_status })} />
        </article>)}
      </section>
    })}</div> : <EmptyState icon={MessagesSquare} title="No questions to review">Clarification questions will appear here when an analysis includes them.</EmptyState>}
  </section>
}
