import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FileInput, FilePlus2, LoaderCircle } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useBriefly } from '../context/BrieflyContext'
import BrieflyCallout from './BrieflyCallout'
import { ErrorMessage } from './States'
import { EXAMPLE_NAME, EXAMPLE_SOURCE, isExampleSource } from '../data/example'
import { createAnalysis, mockMode } from '../services/api'

const PROJECT_TYPES = ['Website', 'Mobile app', 'Dashboard', 'Internal tool']

export default function BriefComposer({ draft, setDraft, autoFocusField = false }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const projectRef = useRef(null)
  const requestRef = useRef(null)
  const submission = useRef(null)
  const navigate = useNavigate()
  const { setPageContext, setMood, setStatusNote, flashMood } = useBriefly()

  useEffect(() => () => submission.current?.abort(), [])

  // Keep Briefly aware of the live draft text so she can advise before analysis
  useEffect(() => {
    setPageContext({
      page: 'new',
      activeSection: 'composer',
      analysis: null,
      draft: {
        project_name: draft.project_name || '',
        project_type: draft.project_type || 'Website',
        source_text: draft.source_text || '',
      },
      jumpHandlers: null,
    })
  }, [draft.project_name, draft.project_type, draft.source_text, setPageContext])

  useEffect(() => {
    if (busy) {
      setMood('analysing')
      setStatusNote('Analysing client message…')
    } else if (error) {
      setMood('confused')
      setStatusNote('Let’s fix that quick issue')
    } else if (loaded) {
      flashMood('success', 'Example loaded!', 2500)
    } else {
      setMood('welcome')
      setStatusNote('')
    }
  }, [busy, error, loaded, setMood, setStatusNote, flashMood])

  useEffect(() => {
    if (!autoFocusField) return
    if (!projectRef.current?.value.trim()) projectRef.current?.focus({ preventScroll: true })
    else requestRef.current?.focus({ preventScroll: true })
  }, [autoFocusField])

  const customDraft = mockMode && draft.source_text.trim() && !isExampleSource(draft.source_text)
  const projectType = draft.project_type || 'Website'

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
    if (!draft.source_text.trim()) {
      setError('Paste a client request to continue.')
      requestRef.current?.focus()
      return
    }

    setBusy(true)
    setError('')
    const controller = new AbortController()
    submission.current = controller
    try {
      const id = await createAnalysis({ ...draft, project_name: draft.project_name.trim() }, controller.signal)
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
        <button type="button" className="button secondary small" onClick={loadExample} disabled={busy}>
          <FileInput size={14} />Load example
        </button>
      </div>
      <BrieflyCallout
        mood={busy ? 'analysing' : error ? 'confused' : loaded ? 'success' : draft.source_text.trim() ? 'speaking' : 'welcome'}
        title={busy ? 'Briefly is analysing your message…' : error ? 'Briefly spotted a quick hiccup' : 'Briefly tip'}
        body={
          busy
            ? 'Checking for confirmed requirements, vague terms, missing details, and follow-up questions.'
            : error
              ? 'Check the highlighted note below, then send it right back and I’ll run the analysis.'
              : draft.source_text.trim()
                ? 'Looks like you have a draft ready! Ask me to spot missing details or tighten the client brief before analysing.'
                : 'Include emails, goals, timelines, or rough notes — I’ll help turn it into an evidence-backed project brief.'
        }
        actionLabel={busy ? null : 'Ask Briefly'}
        compact
      />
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
              {PROJECT_TYPES.map(type => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={projectType === type}
                  className="type-option"
                  disabled={busy}
                  onClick={() => change('project_type', type)}
                >
                  {type}
                </button>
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
              required
              value={draft.source_text}
              disabled={busy}
              onChange={e => change('source_text', e.target.value)}
              onKeyDown={e => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing && !busy) submit(e)
              }}
            />
          </div>
          {error && <ErrorMessage message={error} />}
          <span className="sr-only" role="status">{loaded ? 'Example request loaded.' : ''}</span>
        </div>
        <div className="form-actions">
          <span className="small-text composer-hint">
            <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to analyse · <kbd>Enter</kbd> for a new line
          </span>
          <div className="inline-actions composer-cta-group">
            {busy && (
              <button type="button" className="button secondary" onClick={cancelInFlight}>
                Stop
              </button>
            )}
            <button className="button primary analyse-button" type="submit" disabled={busy}>
              {busy
                ? <><LoaderCircle size={16} className="spin" />Opening brief…</>
                : <>{customDraft ? 'Open draft' : 'Analyse request'}<ArrowRight size={16} /></>}
            </button>
          </div>
        </div>
      </form>
    </section>
  )
}
