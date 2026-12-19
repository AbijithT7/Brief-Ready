import { useState } from 'react'
import { ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown, ChevronRight, Layers3, Pencil, Quote } from 'lucide-react'
import { classifications } from '../utils/review'
import PixelHeading from './PixelHeading'
import { DecisionButtons, ReviewStatus, TextEditor } from './ReviewControls'
import { EmptyState } from './States'

function RequirementCard({ item, original, clarifications, selected, select, guided, accepted, busy, save, showEvidence, linked }) {
  const [editing, setEditing] = useState(false)
  return (
    <article className={'requirement-card ' + (selected ? 'selected' : '')} id={'item-' + item.id} data-guided={guided || undefined}>
      <button type="button" className="requirement-toggle" onClick={select} aria-expanded={selected} aria-controls={'detail-' + item.id}>
        <span className="item-summary">
          <span className="item-meta">
            <span className="category-name">{item.category.replaceAll('_', ' ')}</span>
            <span className={accepted ? 'requirement-accepted' : undefined}><ReviewStatus value={item.user_status} /></span>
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
                  <div><Quote size={15} /><span><strong>Client evidence</strong><q>{item.evidence_quote}</q></span></div>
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

export default function RequirementsPanel({
  analysis, notes, filter, onFilter, selectedId, onSelect, guidedId, acceptedId, reviewed,
  onNextSection, nextSectionLabel, busy, save, showEvidence, linked, exampleLink,
}) {
  const items = analysis.items
  const complete = items.length > 0 && reviewed === items.length
  return (
    <section className="panel findings-panel" aria-labelledby="requirements-title" data-tour="requirements">
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><Layers3 size={18} /></span>
          <div>
            <h2 id="requirements-title"><PixelHeading>Requirements</PixelHeading></h2>
            <p className="workspace-heading-note">Review each requirement against the client’s wording.</p>
          </div>
        </div>
        <span className="count">{items.length}</span>
      </div>
      {items.length ? (
        <>
          <div className="requirement-progress" data-complete={complete}>
            <div className="requirement-progress-summary" role="status" aria-atomic="true">
              <div>
                {complete && <CheckCircle2 size={17} aria-hidden="true" />}
                <strong>{complete ? 'All requirements reviewed!' : `Reviewing ${reviewed + 1} of ${items.length}`}</strong>
              </div>
              <span>{reviewed}/{items.length} reviewed</span>
              {acceptedId && items.some(item => item.id === acceptedId && item.user_status === 'accepted') && (
                <span className="sr-only" key={acceptedId}>Requirement accepted.</span>
              )}
            </div>
            <div className="requirement-progress-track" role="progressbar" aria-label="Requirements reviewed"
              aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={reviewed}>
              <span style={{ width: `${reviewed / items.length * 100}%` }} />
            </div>
            {complete && <button type="button" className="button secondary small" onClick={onNextSection}>
              {nextSectionLabel}<ArrowRight size={15} aria-hidden="true" />
            </button>}
          </div>
          <div className="filter-row">
            <label htmlFor="class-filter">AI classification</label>
            <select id="class-filter" value={filter} onChange={e => onFilter(e.target.value)}>
              <option value="all">All classifications ({items.length})</option>
              {Object.entries(classifications).map(([value, label]) => (
                <option key={value} value={value}>
                  {label} ({items.filter(item => item.status === value).length})
                </option>
              ))}
            </select>
          </div>
          <div className="groups">
            {Object.entries(classifications)
              .filter(([key]) => filter === 'all' || filter === key)
              .map(([key, title]) => {
                const group = items.filter(item => item.status === key)
                return (
                  <section key={key} className="requirement-group" aria-label={title}>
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
                            guided={guidedId === item.id}
                            accepted={acceptedId === item.id && item.user_status === 'accepted'}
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
