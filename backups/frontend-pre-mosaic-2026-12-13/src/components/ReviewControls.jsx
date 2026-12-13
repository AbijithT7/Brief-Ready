import { useId, useState } from 'react'
import { Check, X } from 'lucide-react'

const reviewLabels = { pending: 'Pending review', accepted: 'Accepted', rejected: 'Rejected' }

export function ReviewStatus({ value = 'pending' }) {
  return <span className={'review-status ' + value} aria-label={'Your review: ' + reviewLabels[value]}>
    <span className="status-dot" />{reviewLabels[value]}
  </span>
}

export function DecisionButtons({ value, disabled, onChange }) {
  return <div className="decision-buttons" role="group" aria-label="Your review">
    <button type="button" className={'decision accept ' + (value === 'accepted' ? 'chosen' : '')}
      aria-pressed={value === 'accepted'} disabled={disabled} onClick={() => onChange(value === 'accepted' ? 'pending' : 'accepted')}>
      <Check size={15} />Accept</button>
    <button type="button" className={'decision reject ' + (value === 'rejected' ? 'chosen' : '')}
      aria-pressed={value === 'rejected'} disabled={disabled} onClick={() => onChange(value === 'rejected' ? 'pending' : 'rejected')}>
      <X size={15} />Reject</button>
  </div>
}

export function TextEditor({ label, initial = '', onSave, onCancel, busy, saveLabel = 'Save changes' }) {
  const [text, setText] = useState(initial)
  const id = useId()
  async function submit(event) {
    event.preventDefault()
    if (!text.trim() || busy) return
    await onSave(text.trim())
  }
  return <form className="inline-editor field" onSubmit={submit}>
    <label htmlFor={id}>{label}</label>
    <textarea id={id} value={text} autoFocus rows={2} onChange={e => setText(e.target.value)} disabled={busy}
      onKeyDown={e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); onCancel() } }} />
    <div className="inline-actions">
      <button type="submit" className="button primary small" disabled={busy || !text.trim()}>{saveLabel}</button>
      <button type="button" className="button secondary small" disabled={busy} onClick={onCancel}>Cancel</button>
    </div>
  </form>
}
