import { useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight, Layers3, Pencil, Quote } from 'lucide-react'
import { classifications } from '../utils/review'
import { DecisionButtons, ReviewStatus, TextEditor } from './ReviewControls'
import { EmptyState } from './States'

function RequirementCard({ item, original, clarifications, selected, select, busy, save, showEvidence, linked }) {
  const [editing, setEditing] = useState(false)
  return (
    <article className={'requirement-card ' + (selected ? 'selected' : '')} id={'item-' + item.id}>
      <button type="button" className="requirement-toggle" onClick={select} aria-expanded={selected} aria-controls={'detail-' + item.id}>
        <span className="item-summary">
          <span className="item-meta">
            <span className="category-name">{item.category.replaceAll('_', ' ')}</span>
            <ReviewStatus value={item.user_status} />
          </span>
          <span className="item-description">{item.description}</span>
        </span>
        {selected ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
      </button>
      {selected && (
        <div className="requirement-detail" id={'detail-' + item.id}>
          {editing ? (
            <TextEditor
              label="Requirement description"
              initial={item.description}
              busy={busy}
              onCancel={() => setEditing(false)}
              onSave={async description => { if (await save({ description })) setEditing(false) }}
            />
          ) : (
            <>
              {original && original !== item.description && (
                <div className="original-wording">
                  <strong>Original description</strong>
                  <p>{original}</p>
                </div>
              )}
              {clarifications.length > 0 && (
                <div className="original-wording">
                  <strong>Resolved clarifications</strong>
                  {clarifications.map(entry => (
                    <p key={entry.question_id || entry.question}>{entry.question} — {entry.answer}</p>
                  ))}
                </div>
              )}
              {item.evidence_quote ? (
                <div className="evidence-quote">
                  <div><Quote size={15} /><q>{item.evidence_quote}</q></div>
                  {linked ? (
                    <button type="button" className="text-button" onClick={showEvidence}>
                      View evidence <ArrowUpRight size={14} />
                    </button>
                  ) : (
                    <span className="muted small-text">Exact passage could not be verified.</span>
                  )}
                </div>
              ) : (
                <p className="no-evidence">
                  {item.status === 'suggested'
                    ? 'Suggested by the analysis. No client quote was supplied.'
                    : 'No supporting quote was supplied.'}
                </p>
              )}
              <div className="item-actions">
                <DecisionButtons value={item.user_status} disabled={busy} onChange={user_status => save({ user_status })} />
                <button type="button" className="text-button" disabled={busy} onClick={() => setEditing(true)}>
                  <Pencil size={14} />Edit description
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </article>
  )
}

export default function RequirementsPanel({ analysis, notes, filter, onFilter, selectedId, onSelect, busy, save, showEvidence, linked, exampleLink }) {
  const items = analysis.items
  return (
    <section className="panel findings-panel" aria-labelledby="requirements-title">
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><Layers3 size={18} /></span>
          <h2 id="requirements-title">Requirements</h2>
        </div>
        <span className="count">{items.length}</span>
      </div>
      {items.length ? (
        <>
          <div className="classification-pills" role="tablist" aria-label="Filter by AI classification">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`class-pill all${filter === 'all' ? ' active' : ''}`}
              onClick={() => onFilter('all')}
            >
              All <span className="pill-count">{items.length}</span>
            </button>
            {Object.entries(classifications).map(([value, label]) => {
              const count = items.filter(item => item.status === value).length
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={filter === value}
                  className={`class-pill ${value}${filter === value ? ' active' : ''}`}
                  onClick={() => onFilter(value)}
                >
                  {label} <span className="pill-count">{count}</span>
                </button>
              )
            })}
          </div>
          <div className="groups">
            {Object.entries(classifications)
              .filter(([key]) => filter === 'all' || filter === key)
              .map(([key, title]) => {
                const group = items.filter(item => item.status === key)
                return (
                  <section key={key} className={`requirement-group group-${key}`} aria-label={title}>
                    <h3 className={'group-title ' + key}>
                      <span className="classification-dot" />{title}<span>{group.length}</span>
                    </h3>
                    {group.length ? (
                      group.map(item => {
                        const clarifications = item.clarification_answers?.length
                          ? item.clarification_answers
                          : (analysis.questions || [])
                              .filter(q => q.related_item_id === item.id && q.resolution === 'resolved' && q.answer?.trim())
                              .map(q => ({ question_id: q.id, question: q.question, answer: q.answer }))
                        return (
                          <RequirementCard
                            key={item.id}
                            item={item}
                            original={item.original_description ?? notes.originals[item.id]}
                            clarifications={clarifications}
                            selected={selectedId === item.id}
                            select={() => onSelect(item.id)}
                            busy={busy}
                            linked={linked}
                            showEvidence={showEvidence}
                            save={patch => save('items', item, patch)}
                          />
                        )
                      })
                    ) : (
                      <p className="group-empty">No items in this classification.</p>
                    )}
                  </section>
                )
              })}
          </div>
        </>
      ) : (
        <EmptyState
          icon={Layers3}
          title={analysis.demo_kind === 'draft' ? 'Your request is saved as a draft' : 'No requirements found'}
          action={exampleLink}
        >
          {analysis.demo_kind === 'draft'
            ? 'Custom requests stay unanalysed in demo mode. Explore the example to review requirements and their evidence.'
            : 'There are no extracted requirements in this brief.'}
        </EmptyState>
      )}
    </section>
  )
}
