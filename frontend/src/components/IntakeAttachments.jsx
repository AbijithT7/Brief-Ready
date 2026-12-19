import { useId, useRef } from 'react'
import { Paperclip, X } from 'lucide-react'
import { mockMode } from '../services/api'

const MAX_FILES = 4
const MAX_BYTES = 1_000_000

export function AttachmentLimits() {
  return <p className="intake-attachment-limits">Text PDFs, DOCX and TXT files are supported up to 1 MB each. Add up to four files. PDFs can have up to 50 pages, and TXT files must use UTF-8.</p>
}

export function AttachmentPicker({ files, onChange, onError, disabled, className = '' }) {
  const input = useRef(null)
  const helpId = useId()
  return (
    <div className="intake-attachment-picker">
      <button type="button" className={className} disabled={disabled} aria-describedby={helpId}
        onClick={() => mockMode ? onError('Attachment extraction requires a connected workspace.') : input.current?.click()}>
        <Paperclip size={17} aria-hidden="true" /> Attach files
      </button>
      <span className="sr-only" id={helpId}>Up to four text PDFs, DOCX or UTF-8 TXT files, 1 MB each. PDFs can have up to 50 pages. Images and OCR are unavailable.</span>
      <input ref={input} type="file" multiple accept=".pdf,.docx,.txt" hidden aria-label="Choose reference files"
        onChange={event => {
          const next = [...files]
          const errors = []
          for (const file of event.target.files) {
            if (!/\.(pdf|docx|txt)$/i.test(file.name)) errors.push(`${file.name}: choose a text PDF, DOCX or TXT file.`)
            else if (!file.size || file.size > MAX_BYTES) errors.push(`${file.name}: choose a nonempty file up to 1 MB.`)
            else if (next.length >= MAX_FILES) errors.push(`${file.name}: you can attach up to four files.`)
            else next.push(file)
          }
          onChange(next)
          onError(errors.join(' '))
          event.target.value = ''
        }}
      />
    </div>
  )
}

export function AttachmentList({ files, onChange, disabled }) {
  if (!files.length) return null
  return (
    <ul className="intake-attachment-list" aria-label="Attached files">
      {files.map((file, index) => (
        <li key={`${file.name}-${index}`}>
          <Paperclip size={14} aria-hidden="true" />
          <span title={file.name}>{file.name}</span>
          <button type="button" disabled={disabled} aria-label={`Remove ${file.name}`}
            onClick={() => onChange(files.filter((_, position) => position !== index))}>
            <X size={15} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}
