import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FileInput, FilePlus2, Globe, LayoutDashboard, LoaderCircle, Smartphone, Wrench } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ErrorMessage } from './States'
import { EXAMPLE_NAME, EXAMPLE_SOURCE, isExampleSource } from '../data/example'
import { createAnalysis, mockMode } from '../services/api'
import { AttachmentLimits, AttachmentList, AttachmentPicker } from './IntakeAttachments'

const PROJECT_TYPES = [['Website', Globe], ['Mobile app', Smartphone], ['Dashboard', LayoutDashboard], ['Internal tool', Wrench]]

export default function BriefComposer({ draft, setDraft, autoFocusField = false }) {
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const projectRef = useRef(null)
  const requestRef = useRef(null)
  const submission = useRef(null)
  const navigate = useNavigate()

  useEffect(() => () => submission.current?.abort(), [])

  useEffect(() => {
    if (!autoFocusField) return
    if (!projectRef.current?.value.trim()) projectRef.current?.focus({ preventScroll: true })
    else requestRef.current?.focus({ preventScroll: true })
  }, [autoFocusField])

  const customDraft = mockMode && draft.source_text.trim() && !isExampleSource(draft.source_text)
  const projectType = draft.project_type || 'Website'
  const files = draft.files || []

  function change(field, value) {
    setError('')
    setLoaded(false)
    setDraft(current => ({ ...current, [field]: value }))
  }

  function loadExample() {
    setDraft(current => ({ ...current, project_name: EXAMPLE_NAME, source_text: EXAMPLE_SOURCE }))
    setError('')
    setLoaded(true)
    requestRef.current?.focus()
  }

  async function submit(event) {
    event?.preventDefault()
    if (busy) return
    if (!draft.project_name.trim()) {
      setError('Enter a project name to continue.')
      projectRef.current?.focus()
      return
    }
    if (!draft.source_text.trim() && !files.length) {
      setError('Paste a client request or attach a reference file to continue.')
      requestRef.current?.focus()
      return
    }

    setBusy(true)
    setProgress('Analysing request…')
    setError('')
    const controller = new AbortController()
    submission.current = controller
    try {
      const id = await createAnalysis({ ...draft, project_name: draft.project_name.trim() }, controller.signal, setProgress)
      if (controller.signal.aborted) return
      setDraft({ project_name: '', source_text: '', project_type: 'Website' })
      navigate(`/analyses/${id}`, { state: { from: '/workspace' } })
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function cancelInFlight() {
    submission.current?.abort()
    setBusy(false)
  }

  return (
    <section className="panel composer-panel" id="intake" aria-labelledby="intake-title">
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><FilePlus2 size={18} /></span>
          <h2 id="intake-title">New analysis</h2>
        </div>
      </div>
      <form onSubmit={submit} noValidate>
        <div className="form-body">
          <div className="field">
            <label htmlFor="project-name">Project name</label>
            <input
              id="project-name"
              ref={projectRef}
              placeholder="e.g. Studio website redesign"
              required
              maxLength={200}
              value={draft.project_name}
              disabled={busy}
              onChange={e => change('project_name', e.target.value)}
            />
          </div>
          <div className="field">
            <span className="field-label" id="project-type-label">Project type</span>
            <div className="type-picker" role="radiogroup" aria-labelledby="project-type-label">
              {PROJECT_TYPES.map(([type, Icon]) => (
                <label key={type} className="type-option">
                  <input className="type-option-input" type="radio" name="project-type" checked={projectType === type}
                    disabled={busy} onChange={() => change('project_type', type)} />
                  <Icon size={16} aria-hidden="true" />{type}
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <div className="label-line">
              <label htmlFor="client-request">Client request</label>
              <span className="field-meta">{Array.from(draft.source_text).length.toLocaleString()} characters</span>
            </div>
            <textarea
              id="client-request"
              ref={requestRef}
              rows={5}
              placeholder="Paste your client’s message, email thread, or project notes…"
              value={draft.source_text}
              disabled={busy}
              onChange={e => change('source_text', e.target.value)}
              onKeyDown={e => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing && !busy) submit(e)
              }}
            />
          </div>
          <AttachmentList files={files} onChange={next => change('files', next)} disabled={busy} />
          <AttachmentLimits />
          {error && <ErrorMessage message={error} />}
          <span className="sr-only" role="status">{loaded ? 'Example request loaded.' : ''}</span>
        </div>
        <div className="form-actions">
          <div className="intake-options">
            <button type="button" className="button secondary small" onClick={loadExample} disabled={busy}>
              <FileInput size={15} />Load example
            </button>
            <select className="intake-scan" aria-label="Analysis depth" value={draft.analysis_depth || 'quick'}
              onChange={event => change('analysis_depth', event.target.value)} disabled={busy}>
              <option value="quick">Quick scan</option>
              <option value="standard">Standard</option>
              <option value="thorough">Thorough</option>
            </select>
          </div>
          <div className="inline-actions composer-cta-group">
            {!busy && <AttachmentPicker files={files} onChange={next => change('files', next)} onError={setError}
              className="button secondary" />}
            {busy && (
              <button type="button" className="button secondary" onClick={cancelInFlight}>
                Stop
              </button>
            )}
            <button className="button primary analyse-button" type="submit" disabled={busy} data-progress aria-busy={busy}>
              {busy
                ? <><LoaderCircle size={16} className="spin" /><span role="status">{progress}</span></>
                : <>{customDraft ? 'Open draft' : 'Analyse request'}<ArrowRight size={16} /></>}
            </button>
          </div>
        </div>
      </form>
    </section>
  )
}
