import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import BrieflyChat from '../components/BrieflyChat'
import MosaicPromptTemplate from '../components/MosaicPromptTemplate.tsx'
import { useBriefly } from '../context/BrieflyContext'
import { EXAMPLE_ID, EXAMPLE_NAME, EXAMPLE_SOURCE, isExampleSource } from '../data/example'
import { createAnalysis, mockMode } from '../services/api'

const MIN_ANALYSIS_MS = 1800
const analysisDepth = model => model === 'Thorough' ? 'thorough' : model === 'Standard' ? 'standard' : 'quick'

export default function Landing({ setDraft }) {
  const navigate = useNavigate()
  const { isAuthenticated, isDemo, isLoading } = useAuth()
  const { setMood, setStatusNote, setPageContext } = useBriefly()
  const [pending, setPending] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const submission = useRef(null)

  useEffect(() => () => submission.current?.abort(), [])

  useEffect(() => {
    setPageContext({ page: 'landing', activeSection: '', analysis: null, jumpHandlers: null })
  }, [setPageContext])

  useEffect(() => {
    if (pending) {
      setMood('analysing')
      setStatusNote('Analysing client message…')
    } else if (error) {
      setMood('confused')
      setStatusNote('Couldn’t finish analysis')
    } else {
      setMood('welcome')
      setStatusNote('')
    }
  }, [pending, error, setMood, setStatusNote])

  function saveDraft({ prompt, projectName, platform, model, files }) {
    setDraft(current => ({
      project_name: projectName || current.project_name,
      source_text: prompt || current.source_text,
      project_type: platform || current.project_type,
      analysis_depth: analysisDepth(model),
      files,
    }))
  }

  function startBrief(values) {
    if (isDemo) {
      navigate('/workspace')
      return
    }
    if (values && (values.prompt || values.projectName || values.files?.length)) saveDraft(values)
    navigate('/new')
  }

  function submit(values) {
    if (!mockMode && (!isAuthenticated || isDemo)) {
      startBrief(values)
      return false
    }
    analyse(values)
  }

  async function analyse({ prompt, projectName, platform, model, files }) {
    submission.current?.abort()
    const controller = new AbortController()
    submission.current = controller
    setPending(true)
    setProgress('Analysing request…')
    setError('')
    try {
      const [id] = await Promise.all([
        createAnalysis({
          project_name: projectName.trim(), source_text: prompt, project_type: platform,
          analysis_depth: analysisDepth(model), files,
        }, controller.signal, setProgress),
        new Promise(resolve => setTimeout(resolve, MIN_ANALYSIS_MS)),
      ])
      if (controller.signal.aborted) return
      navigate(`/analyses/${id}`)
    } catch (err) {
      if (err.name === 'AbortError') return
      setPending(false)
      if (err.status === 401) {
        navigate('/new')
        return
      }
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
      startBrief()
      return
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
    window.setTimeout(() => document.querySelector('.mpt-input')?.focus({ preventScroll: true }), 550)
  }

  const submitLabel = prompt => mockMode && prompt.trim() && !isExampleSource(prompt) ? 'Open draft' : 'Analyse request'

  return <>
    <MosaicPromptTemplate
      headline={["From client message", "to project brief."]}
      accent="ice"
      height="calc(100svh - var(--global-header-height))"
      footerNote={mockMode ? "Client messages in. Clear briefs out. Demo mode." : "Client messages in. Clear briefs out."}
      example={{ projectName: EXAMPLE_NAME, source: EXAMPLE_SOURCE }}
      exampleHref={`/analyses/${EXAMPLE_ID}`}
      submitLabel={submitLabel}
      pending={pending}
      progress={progress}
      error={error}
      signedIn={isAuthenticated}
      sessionLoading={isLoading}
      startLabel={isDemo ? 'Explore demo' : 'Start a Brief'}
      onPromptChange={() => { if (error) setError('') }}
      onOpenWorkspace={() => navigate('/workspace')}
      onStop={stop}
      onSubmit={submit}
      onGetStarted={startBrief}
      onPlanSelect={chooseStage}
    />
    <BrieflyChat variant="landing" />
  </>
}
