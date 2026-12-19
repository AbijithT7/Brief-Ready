import { useId, useState } from 'react'
import { ListChecks, Pencil, Plus, Trash2 } from 'lucide-react'
import { newId } from '../utils/id'
import { checklistItems, deliverableCategories } from '../utils/review'
import AcceptanceCriteria from './AcceptanceCriteria'
import PixelHeading from './PixelHeading'
import { EmptyState } from './States'

function DeliverableEditor({ label, initialText = '', initialCategory = 'Implementation', saveLabel = 'Save changes', busy, onSave, onCancel }) {
  const [text, setText] = useState(initialText)
  const [category, setCategory] = useState(initialCategory)
  const textId = useId()
  const catId = useId()

  async function submit(e) {
    e.preventDefault()
    if (!text.trim() || busy) return
    await onSave(text.trim(), category)
  }

  return (
    <form className="inline-editor field" onSubmit={submit}>
      <label htmlFor={textId}>{label}</label>
      <textarea
        id={textId}
        value={text}
        autoFocus
        rows={2}
        disabled={busy}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); onCancel() } }}
      />
      <div className="deliverable-editor-row">
        <label className="field deliverable-cat-field" htmlFor={catId}>
          <span className="small-text">Category</span>
          <select id={catId} value={category} disabled={busy} onChange={e => setCategory(e.target.value)}>
            {deliverableCategories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
          </select>
        </label>
        <div className="inline-actions">
          <button type="submit" className="button primary small" disabled={busy || !text.trim()}>{saveLabel}</button>
          <button type="button" className="button secondary small" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </form>
  )
}

export default function DeliverablesPanel({ analysis, notes, busy, changeNotes, generate, verification }) {
  const [editing, setEditing] = useState(null)
  const [generating, setGenerating] = useState(false)
  const tasks = checklistItems(analysis, notes)
  const done = tasks.filter(t => t.completed).length
  const draftCount = tasks.filter(t => t.status === 'draft').length
  const approvedCount = tasks.length - draftCount
  const categories = Array.from(new Set(tasks.map(t => t.category || 'General')))

  async function saveTask(task, description, category) {
    const saved = await changeNotes(n => ({
      ...n,
      tasks: task
        ? (n.tasks || []).map(t => (t.id === task.id ? { ...t, description, category, edited: true } : t))
        : [...(n.tasks || []), { id: newId(), description, category, requirement_ids: [], manual: true, completed: false, edited: true, status: 'approved' }],
    }))
    if (saved) setEditing(null)
  }

  async function generateChecklist() {
    setGenerating(true)
    try {
      await generate()
    } finally {
      setGenerating(false)
    }
  }

  return (
    <section className="panel workspace-deliverables" aria-labelledby="deliverables-title" data-tour="definition-of-done">
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><ListChecks size={18} /></span>
          <div>
            <h2 id="deliverables-title" tabIndex={-1}><PixelHeading>Deliverables</PixelHeading></h2>
            {verification && <a className="text-button workspace-verification-link" href="#acceptance-criteria" onClick={event => {
              event.preventDefault()
              const section = document.getElementById('acceptance-criteria')
              section?.focus({ preventScroll: true })
              section?.scrollIntoView({ block: 'start' })
            }}>Go to Definition of Done</a>}
          </div>
        </div>
        <span className="count">{tasks.length}</span>
      </div>

      <div className="checklist-toolbar">
        <span className="checklist-summary">
          <strong>{done} of {tasks.length} complete</strong>
          {tasks.length > 0 && (
            <span className="small-text"> · {approvedCount} approved · {draftCount} draft</span>
          )}
        </span>
        <div className="inline-actions">
          <button type="button" className="button secondary small" disabled={busy} onClick={generateChecklist}
            data-progress aria-busy={generating}>
            {generating ? 'Generating deliverables…' : 'Generate from approvals'}
          </button>
          <button
            type="button"
            className="button secondary small"
            disabled={busy || editing !== null}
            onClick={() => setEditing('new')}
          >
            <Plus size={14} />Add item
          </button>
        </div>
      </div>

      <div className="progress-track">
        <progress value={done} max={Math.max(tasks.length, 1)} aria-label="Deliverable completion" />
      </div>

      {editing === 'new' && (
        <div className="panel-padding">
          <DeliverableEditor
            label="New deliverable"
            initialCategory="Implementation"
            saveLabel="Add deliverable"
            busy={busy}
            onSave={(text, cat) => saveTask(null, text, cat)}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}

      {categories.map(category => (
        <section key={category} className="deliverable-category-group">
          <h3 className="deliverable-category-heading">{category}</h3>
          <ul className="checklist">
            {tasks.filter(t => (t.category || 'General') === category).map(task => {
              const isDraft = task.status === 'draft'
              return (
                <li key={task.id} className={isDraft ? 'deliverable-row is-draft' : 'deliverable-row'}>
                  {editing === task.id ? (
                    <DeliverableEditor
                      label="Deliverable description"
                      initialText={task.description}
                      initialCategory={task.category || 'General'}
                      busy={busy}
                      onSave={(text, cat) => saveTask(task, text, cat)}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <>
                      <label className={'task-label ' + (task.completed ? 'done' : '')}>
                        <input
                          type="checkbox"
                          className="tap-squash"
                          checked={task.completed}
                          disabled={busy}
                          onChange={e => {
                            const completed = e.target.checked
                            changeNotes(n => ({
                              ...n,
                              tasks: (n.tasks || []).map(t => (t.id === task.id ? { ...t, completed } : t)),
                            }))
                          }}
                        />
                        <span>
                          <span className="task-title-row">
                            <span className="task-description">{task.description}</span>
                            <span className={'deliverable-status ' + (isDraft ? 'draft' : 'approved')}>
                              {isDraft ? 'Draft' : 'Approved'}
                            </span>
                          </span>
                          <small>
                            {task.manual
                              ? 'Manually added'
                              : (task.requirement_ids || [])
                                  .map(id => analysis.items.find(i => i.id === id)?.description.split('\nClarification answers:')[0])
                                  .filter(Boolean)
                                  .join(' · ') || 'Confirmed requirement'}
                          </small>
                        </span>
                      </label>
                      <button
                        type="button"
                        className="square-button quiet"
                        aria-label={'Edit ' + task.description}
                        disabled={busy}
                        onClick={() => setEditing(task.id)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="square-button quiet"
                        aria-label={'Delete ' + task.description}
                        disabled={busy}
                        onClick={() => changeNotes(n => ({ ...n, tasks: (n.tasks || []).filter(t => t.id !== task.id) }))}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      {!tasks.length && (
        <EmptyState icon={ListChecks} title="Build your checklist">
          Confirmed requirements generate draft deliverables automatically. Accept requirements, resolve open questions, or add your own items.
        </EmptyState>
      )}

      {verification && <AcceptanceCriteria analysisId={analysis.analysis_id} tasks={tasks} {...verification} />}

      <p className="panel-footnote">
        Draft deliverables come from confirmed requirements awaiting review. Approved items reflect accepted requirements or manual additions; rejected, uncertain, missing, and excluded items are omitted.
      </p>
    </section>
  )
}
