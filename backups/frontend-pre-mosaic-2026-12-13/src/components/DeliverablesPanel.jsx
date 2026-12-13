import { useState } from 'react'
import { ListChecks, Pencil, Plus, Trash2 } from 'lucide-react'
import { newId } from '../utils/id'
import { checklistItems } from '../utils/review'
import { EmptyState } from './States'
import { TextEditor } from './ReviewControls'

export default function DeliverablesPanel({ analysis, notes, busy, save, changeNotes }) {
  const [editing, setEditing] = useState(null)
  const tasks = checklistItems(analysis, notes)
  const done = tasks.filter(task => task.completed).length
  async function saveText(task, description) {
    let saved
    if (!task) {
      saved = changeNotes(n => ({ ...n, manual: [...n.manual, { id: newId(), description }] }))
    } else if (task.manual) {
      saved = changeNotes(n => ({ ...n, manual: n.manual.map(row => row.id === task.id ? { ...row, description } : row) }))
    } else {
      saved = await save('items', analysis.items.find(row => row.id === task.id), { description })
    }
    if (saved) setEditing(null)
  }
  function removeManual(id) {
    changeNotes(n => {
      const completed = { ...n.completed }
      delete completed[id]
      return { ...n, completed, manual: n.manual.filter(row => row.id !== id) }
    })
  }
  return <section className="panel" aria-labelledby="deliverables-title">
    <div className="panel-heading"><div className="icon-heading"><span className="icon-tile teal"><ListChecks size={20} /></span><h2 id="deliverables-title">Deliverables checklist</h2></div></div>
    <div className="checklist-toolbar"><span>{done} of {tasks.length} complete</span>
      <button className="button secondary small" disabled={busy || editing !== null} onClick={() => setEditing('new')}><Plus size={14} />Add item</button>
    </div>
    <div className="progress-track"><progress aria-label="Deliverables completed" value={done} max={tasks.length || 1} /></div>
    {tasks.length > 0 && <ul className="checklist">{tasks.map(task => <li key={task.id}>
      {editing === task.id ? <TextEditor label="Deliverable description" initial={task.description} busy={busy} onSave={text => saveText(task, text)} onCancel={() => setEditing(null)} /> : <>
        <label className={'task-label ' + (task.completed ? 'done' : '')}>
          <input type="checkbox" checked={task.completed} disabled={busy} onChange={e => {
            const checked = e.target.checked
            changeNotes(n => ({ ...n, completed: { ...n.completed, [task.id]: checked } }))
          }} /><span><span className="task-description">{task.description}</span>
            <small>{task.manual ? 'Manual item' : task.user_status === 'accepted' ? 'Accepted requirement' : 'Pending requirement review'}</small></span>
        </label>
        <button className="square-button quiet" aria-label={'Edit ' + task.description} disabled={busy || editing !== null} onClick={() => setEditing(task.id)}><Pencil size={15} /></button>
        {task.manual && <button className="square-button quiet" aria-label={'Remove ' + task.description} disabled={busy || editing !== null} onClick={() => removeManual(task.id)}><Trash2 size={15} /></button>}
      </>}
    </li>)}</ul>}
    {!tasks.length && editing !== 'new' && <EmptyState icon={ListChecks} title="Your checklist is empty">Add a deliverable to start tracking the work.</EmptyState>}
    {editing === 'new' && <div className="panel-padding"><TextEditor label="New deliverable" busy={busy} saveLabel="Add deliverable" onCancel={() => setEditing(null)} onSave={text => saveText(null, text)} /></div>}
    <p className="panel-footnote">Checklist progress and manual items are saved in this browser.</p>
  </section>
}
