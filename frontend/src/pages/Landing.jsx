import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, FileInput, FilePlus2, FlaskConical, Highlighter, Layers3, ListChecks, LoaderCircle, MessagesSquare, ScanText } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import BriefIllustration from '../components/BriefIllustration'
import { ErrorMessage } from '../components/States'
import { EXAMPLE_ID, EXAMPLE_NAME, EXAMPLE_SOURCE, isExampleSource } from '../data/example'
import { createAnalysis, mockMode } from '../services/api'

const features = [
  [Layers3, 'blue', 'Requirements', 'Confirmed, unclear, missing and suggested items.'],
  [ScanText, 'teal', 'Source evidence', 'The client’s exact words behind each finding.'],
  [Highlighter, 'amber', 'Vague terms', 'Ambiguous language that needs a closer look.'],
  [MessagesSquare, 'purple', 'Clarification questions', 'Follow-ups organised by priority.'],
  [ListChecks, 'slate', 'Deliverables checklist', 'An editable list of the work to deliver.'],
]

export default function Landing({ draft, setDraft }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const requestRef = useRef(null)
  const submission = useRef(null)
  useEffect(() => () => submission.current?.abort(), [])
  const navigate = useNavigate()
  const customDraft = mockMode && draft.source_text.trim() && !isExampleSource(draft.source_text)

  function change(field, value) {
    setError('')
    setLoaded(false)
    setDraft(current => ({ ...current, [field]: value }))
  }
  function loadExample() {
    setDraft({ project_name: EXAMPLE_NAME, source_text: EXAMPLE_SOURCE })
    setError('')
    setLoaded(true)
    requestRef.current?.focus()
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (!draft.project_name.trim() || !draft.source_text.trim()) {
      setError('Enter a project name and a client request to continue.')
      return
    }
    setBusy(true)
    setError('')
    const controller = new AbortController()
    submission.current = controller
    try {
      const id = await createAnalysis({ ...draft, project_name: draft.project_name.trim() }, controller.signal)
      if (controller.signal.aborted) return
      setDraft({ project_name: '', source_text: '' })
      navigate(`/analyses/${id}`)
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return <>
    <section className="intake-hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <h1 id="hero-title">From client request<br />to <em>project brief.</em></h1>
        <p>Turn client conversations into clear requirements, focused questions and a checklist your team can act on.</p>
      </div>
      <BriefIllustration />
    </section>
    <div className="intake-grid">
      <section className="panel intake-panel" aria-labelledby="intake-title">
        <div className="panel-heading intake-heading">
          <div className="icon-heading"><span className="icon-tile blue"><FilePlus2 size={21} /></span><h2 id="intake-title">New analysis</h2></div>
          <button type="button" className="button secondary small" onClick={loadExample} disabled={busy}><FileInput size={15} />Load example</button>
        </div>
        <form onSubmit={submit}>
          <div className="form-body">
            <div className="field"><label htmlFor="project-name">Project name</label>
              <input id="project-name" placeholder="e.g. Studio website redesign" required value={draft.project_name} disabled={busy} onChange={e => change('project_name', e.target.value)} />
            </div>
            <div className="field">
              <div className="label-line"><label htmlFor="client-request">Client request</label><span className="field-meta">{Array.from(draft.source_text).length.toLocaleString()} characters</span></div>
              <textarea id="client-request" ref={requestRef} rows={6} placeholder="Paste your client’s message, email thread, or project description here…" required value={draft.source_text} disabled={busy} onChange={e => change('source_text', e.target.value)} />
            </div>
            {error && <ErrorMessage message={error} />}
            <span className="sr-only" role="status">{loaded ? 'Example request loaded.' : ''}</span>
          </div>
          <div className="form-actions">
            {mockMode && <p className="demo-note"><FlaskConical size={16} /><span>Demo mode uses sample data.<br />Custom drafts stay in this browser.</span></p>}
            <button className="button primary analyse-button" type="submit" disabled={busy}>
              {busy ? <><LoaderCircle size={16} className="spin" />Opening brief…</> : <>{customDraft ? 'Open draft' : 'Analyse request'}<ArrowRight size={17} /></>}
            </button>
          </div>
        </form>
      </section>
      <aside className="panel contents-panel" aria-labelledby="contents-title">
        <div className="contents-heading"><h2 id="contents-title">Inside your brief</h2></div>
        <ul className="feature-list">
          {features.map(([Icon, color, title, detail]) => <li key={title}>
            <span className={'feature-icon ' + color}><Icon size={18} /></span>
            <div><h3>{title}</h3><p>{detail}</p></div>
          </li>)}
        </ul>
        <Link to={`/analyses/${EXAMPLE_ID}`} className="example-link">Explore an example brief <ArrowUpRight size={16} /></Link>
      </aside>
    </div>
  </>
}
