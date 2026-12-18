import { useState } from 'react'
import { EXAMPLE_ID } from '../data/example'
import { request } from '../services/api'
import { useAuth } from '../auth/AuthContext'
import { useLocation } from 'react-router-dom'

const tour = [
  ['Start with the client message', 'Add a project name and paste the client’s request. BriefReady keeps the original wording attached as evidence.'],
  ['Review requirements', 'Confirm what the client clearly asked for, then mark uncertain or missing details for follow-up.'],
  ['Resolve vague terms', 'Open each highlighted phrase and use its source context to decide what needs clarification.'],
  ['Ask clarifying questions', 'Record answers as they arrive. Open questions stay visible until someone confirms them.'],
  ['Build deliverables', 'Create and edit a checklist from the approved scope, then export a PDF when it is ready.'],
]

export default function GuideMascot() {
  const { pathname } = useLocation()
  const { isAuthenticated } = useAuth()
  const [open, setOpen] = useState(() => localStorage.getItem('briefready-guide-dismissed') !== '1')
  const [step, setStep] = useState(0)
  const [tourOn, setTourOn] = useState(false)
  const [asking, setAsking] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [reply, setReply] = useState('')
  const [pending, setPending] = useState(false)
  async function ask(event) {
    event.preventDefault()
    setPending(true)
    try {
      const id = pathname.split('/')[2]
      const result = await request('/api/analyses/' + encodeURIComponent(id) + '/assistant', {method: 'POST', body: {question: prompt}})
      setReply(result.answer)
    } catch (error) { setReply(error.message) }
    finally { setPending(false) }
  }
  const pageHint = pathname === '/library'
    ? 'Your saved briefs live here. Open one to continue reviewing, or start a new brief.'
    : pathname === '/workspace'
      ? 'Choose a saved brief to continue. Start with a client message if this is your first one.'
      : pathname.startsWith('/analyses/') || pathname === '/example'
        ? 'Use the review tabs to move through requirements, vague terms, questions and deliverables. The original request stays close by for reference.'
        : 'Welcome to BriefReady. Start with a project name and the client message you want to turn into a clear brief.'
  if (!open) return <button className="guide-reopen" type="button" onClick={() => setOpen(true)} aria-label="Open BriefReady guide">BR</button>
  const content = tourOn ? tour[step] : [null, pageHint]
  return <aside className="guide-widget" aria-label="BriefReady product guide">
    <div className="guide-mascot" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M5 7h22v18H5z"/><path d="M9 12h4v4H9zm10 0h4v4h-4zM10 20h12"/><path d="M2 11v10m28-10v10"/></svg></div>
    <div className="guide-copy"><div className="guide-title">BriefReady guide <button type="button" onClick={() => { localStorage.setItem('briefready-guide-dismissed','1'); setOpen(false) }} aria-label="Dismiss guide">×</button></div>
      <p>{content[1]}</p>
      {pathname.startsWith('/analyses/') && !pathname.endsWith(EXAMPLE_ID) && isAuthenticated && <>
        <button type="button" onClick={() => setAsking(!asking)}>Ask about this brief</button>
        {asking && <form onSubmit={ask}><label>Question<input required maxLength={400} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="What is still missing?" /></label><button disabled={pending}>{pending ? 'Checking...' : 'Ask'}</button><p aria-live="polite">{reply}</p></form>}
      </>}
      {tourOn && <small>Step {step + 1} of {tour.length}</small>}
      <div className="guide-actions">
        {tourOn ? <><button type="button" onClick={() => { if (step === tour.length - 1) { setTourOn(false); localStorage.setItem('briefready-tour-complete','1') } else setStep(s => s + 1) }}>{step === tour.length - 1 ? 'Finish tour' : 'Next'}</button><button type="button" onClick={() => { setTourOn(false); localStorage.setItem('briefready-tour-complete','1') }}>Skip tour</button></> : <button type="button" onClick={() => { setStep(0); setTourOn(true) }}>Take the quick tour</button>}
      </div>
    </div>
  </aside>
}
