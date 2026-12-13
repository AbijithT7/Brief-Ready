import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import MosaicPromptTemplate from '../components/MosaicPromptTemplate.tsx'
import { EXAMPLE_ID, EXAMPLE_NAME, EXAMPLE_SOURCE, isExampleSource } from '../data/example'
import { createAnalysis, mockMode } from '../services/api'

const MIN_ANALYSIS_MS = 1800

export default function Landing() {
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const submission = useRef(null)

  useEffect(() => () => submission.current?.abort(), [])

  async function analyse({ prompt, projectName }) {
    submission.current?.abort()
    const controller = new AbortController()
    submission.current = controller
    setPending(true)
    setError('')
    try {
      const [id] = await Promise.all([
        createAnalysis({ project_name: projectName.trim(), source_text: prompt }, controller.signal),
        new Promise(resolve => setTimeout(resolve, MIN_ANALYSIS_MS)),
      ])
      if (controller.signal.aborted) return
      navigate(`/analyses/${id}`)
    } catch (err) {
      if (err.name === 'AbortError') return
      setPending(false)
      setError(err.message || 'Could not analyse this client message. Please try again.')
    }
  }

  function stop() {
    submission.current?.abort()
    submission.current = null
    setPending(false)
  }

  function chooseStage(stage) {
    const destination = `${stage.name} ${stage.cta}`.toLowerCase()
    if (destination.includes('example')) {
      navigate(`/analyses/${EXAMPLE_ID}`)
      return
    }
    if (destination.includes('workspace')) {
      navigate('/workspace')
      return
    }
    if (destination.includes('message') || destination.includes('paste')) {
      navigate('/new')
      return
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
    window.setTimeout(() => document.querySelector('.mpt-input')?.focus({ preventScroll: true }), 550)
  }

  const submitLabel = prompt => mockMode && prompt.trim() && !isExampleSource(prompt) ? 'Open draft' : 'Analyse request'

  return <MosaicPromptTemplate
    brand="BriefReady"
    headline={["From client message", "to project brief."]}
    accent="ice"
    height="100svh"
    footerNote={mockMode ? "Client messages in. Clear briefs out. Demo mode." : "Client messages in. Clear briefs out."}
    example={{ projectName: EXAMPLE_NAME, source: EXAMPLE_SOURCE }}
    exampleHref={`/analyses/${EXAMPLE_ID}`}
    submitLabel={submitLabel}
    pending={pending}
    error={error}
    onPromptChange={() => { if (error) setError('') }}
    onOpenLibrary={() => navigate('/library')}
    onOpenWorkspace={() => navigate('/workspace')}
    onStop={stop}
    onSubmit={analyse}
    onPlanSelect={chooseStage}
  />
}
