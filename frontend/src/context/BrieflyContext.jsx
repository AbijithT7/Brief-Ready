import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { EXAMPLE_ID } from '../data/example'
import { askProjectAssistant, mockMode } from '../services/api'
import { preloadBrieflyPoses } from '../components/BrieflyAvatar'

const BrieflyContext = createContext(null)

const DRAFT_CHECKS = {
  Website: 'Check which pages and forms are in scope, who supplies content, and what counts as launch-ready.',
  'Mobile app': 'Check supported platforms, permissions, offline behaviour, and who owns app store submission.',
  Dashboard: 'Check metric definitions, data owners, refresh frequency, and who needs access.',
  'Internal tool': 'Check user roles, approval rules, exceptional cases, and which systems provide or receive data.',
}

function inferPendingMood(question) {
  const lower = question.toLowerCase()
  if (/analy[sz]|scope|gap|risk|missing|unclear|vague|deliverable|requirement|breakdown|summary|summarize/.test(lower)) {
    return 'analysing'
  }
  return 'thinking'
}

export function BrieflyProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const owner = user?.owner || 'public'

  const [open, setOpen] = useState(false)
  const [tourActive, setTourActive] = useState(false)
  const [tourStep, setTourStep] = useState(0)
  const [tourAnalysisPath, setTourAnalysisPath] = useState('')
  const [tourReturnTo, setTourReturnTo] = useState('')
  const [tourNavigatingTo, setTourNavigatingTo] = useState('')
  const [mood, setMood] = useState('welcome')
  const [statusNote, setStatusNote] = useState('')
  const [pending, setPending] = useState(false)
  const [threadsByScope, setThreadsByScope] = useState({})
  const [aiStatus, setAiStatus] = useState({ checked: true, configured: true, provider: 'briefready' })
  const [pageContext, setPageContextState] = useState({
    page: 'landing',
    activeSection: '',
    analysis: null,
    draft: null,
    jumpHandlers: null,
  })
  const [lastOwner, setLastOwner] = useState(owner)
  const [toast, setToast] = useState('')

  const abortRef = useRef(null)
  const moodTimerRef = useRef(null)
  const toastTimerRef = useRef(null)

  // Reset private chats whenever auth owner changes
  if (lastOwner !== owner) {
    setLastOwner(owner)
    setThreadsByScope({})
    setMood('welcome')
    setStatusNote('')
    setPending(false)
  }

  useEffect(() => {
    preloadBrieflyPoses()
    return () => {
      abortRef.current?.abort()
      window.clearTimeout(moodTimerRef.current)
      window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => () => abortRef.current?.abort(), [owner])

  const effectiveAnalysis = pageContext.analysis
  const savedProjectId =
    effectiveAnalysis?.analysis_id && effectiveAnalysis.analysis_id !== EXAMPLE_ID && !mockMode
      ? effectiveAnalysis.analysis_id
      : null
  const scopeKey = savedProjectId ? `analysis:${savedProjectId}` : effectiveAnalysis?.analysis_id === EXAMPLE_ID ? 'example' : pageContext.page === 'new' ? 'draft' : 'workspace'
  const messages = useMemo(() => threadsByScope[scopeKey] || [], [threadsByScope, scopeKey])

  const flashMood = useCallback((nextMood, note = '', durationMs = 4500) => {
    window.clearTimeout(moodTimerRef.current)
    setMood(nextMood)
    setStatusNote(note)
    if (durationMs > 0) {
      moodTimerRef.current = window.setTimeout(() => {
        setMood('welcome')
        setStatusNote('')
      }, durationMs)
    }
  }, [])

  const showToast = useCallback((text, durationMs = 2600) => {
    window.clearTimeout(toastTimerRef.current)
    setToast(text)
    if (durationMs > 0) {
      toastTimerRef.current = window.setTimeout(() => setToast(''), durationMs)
    }
  }, [])

  const setPageContext = useCallback(next => {
    setPageContextState(current => ({
      ...current,
      ...(typeof next === 'function' ? next(current) : next),
    }))
  }, [])

  const clearPageContext = useCallback(page => {
    setPageContextState(current => {
      if (page && current.page !== page) return current
      return { page: '', activeSection: '', analysis: null, draft: null, jumpHandlers: null }
    })
  }, [])

  const openAssistant = useCallback((optionalPrompt) => {
    setOpen(true)
    if (optionalPrompt && typeof optionalPrompt === 'string') {
      return optionalPrompt
    }
    return null
  }, [])

  const clearConversation = useCallback(() => {
    abortRef.current?.abort()
    setPending(false)
    setThreadsByScope(current => ({ ...current, [scopeKey]: [] }))
    setMood('welcome')
    setStatusNote('')
  }, [scopeKey])

  const ask = useCallback(async (rawQuestion) => {
    const question = rawQuestion.trim()
    if (!question || pending) return null
    if (!isAuthenticated || mockMode) {
      setMood('confused')
      setStatusNote('Sign in to chat with live AI')
      return null
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    const userMsg = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      content: question,
      at: new Date().toISOString(),
    }

    const pendingMood = inferPendingMood(question)
    window.clearTimeout(moodTimerRef.current)
    setMood(pendingMood)
    setStatusNote(pendingMood === 'analysing' ? 'Analysing your brief…' : 'Thinking…')
    setPending(true)
    setThreadsByScope(current => ({
      ...current,
      [scopeKey]: [...(current[scopeKey] || []), userMsg],
    }))

    if (!savedProjectId) {
      const draft = pageContext.page === 'new' ? pageContext.draft : null
      const guidanceMsg = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content: draft
          ? `Before analysing this ${draft.project_type || 'Website'} draft, ${(DRAFT_CHECKS[draft.project_type] || DRAFT_CHECKS.Website).replace(/^Check/, 'check')} Ask the client to confirm any of those details their message leaves open.`
          : 'Open a saved brief from **Workspace** to ask about its requirements, vague wording, scope changes, or acceptance checks. Choose **Take tour** for a walkthrough.',
        mood: 'speaking',
        followUps: [],
        suggestedClarification: null,
        referencedItemIds: [],
        referencedQuestionIds: [],
        referencedTerms: [],
        provider: null,
        at: new Date().toISOString(),
      }
      setThreadsByScope(current => ({
        ...current,
        [scopeKey]: [...(current[scopeKey] || []), guidanceMsg],
      }))
      setMood('speaking')
      setStatusNote('')
      setPending(false)
      return guidanceMsg
    }

    try {
      const result = await askProjectAssistant(savedProjectId, question, controller.signal)
      if (controller.signal.aborted) return null

      const assistantMsg = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content: result.answer,
        mood: result.mood || 'speaking',
        followUps: Array.isArray(result.follow_ups) ? result.follow_ups : [],
        suggestedClarification: result.suggested_clarification || null,
        referencedItemIds: Array.isArray(result.referenced_item_ids) ? result.referenced_item_ids : [],
        referencedQuestionIds: Array.isArray(result.referenced_question_ids) ? result.referenced_question_ids : [],
        referencedTerms: Array.isArray(result.referenced_terms) ? result.referenced_terms : [],
        provider: result.provider || null,
        at: new Date().toISOString(),
      }

      setThreadsByScope(current => ({
        ...current,
        [scopeKey]: [...(current[scopeKey] || []), assistantMsg],
      }))
      setMood(assistantMsg.mood)
      setStatusNote('')
      setAiStatus(prev => ({ ...prev, checked: true, configured: true, provider: result.provider || prev.provider }))
      return assistantMsg
    } catch (error) {
      if (error.name === 'AbortError') return null
      const errMsg = {
        id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        isError: true,
        retryQuestion: question,
        content: error.message || 'I could not reach the assistant right now. Please try again.',
        status: error.status || 0,
        at: new Date().toISOString(),
      }
      setThreadsByScope(current => ({
        ...current,
        [scopeKey]: [...(current[scopeKey] || []), errMsg],
      }))
      setMood('confused')
      setStatusNote(error.status === 503 ? 'Service unavailable' : 'Could not respond')
      return null
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }, [isAuthenticated, pageContext.draft, pageContext.page, pending, savedProjectId, scopeKey])

  const value = useMemo(() => ({
    open,
    setOpen,
    toggleOpen: () => setOpen(prev => !prev),
    tourActive,
    setTourActive,
    tourStep,
    setTourStep,
    tourAnalysisPath,
    setTourAnalysisPath,
    tourReturnTo,
    setTourReturnTo,
    tourNavigatingTo,
    setTourNavigatingTo,
    openAssistant,
    mood,
    setMood,
    flashMood,
    statusNote,
    setStatusNote,
    pending,
    messages,
    ask,
    clearConversation,
    aiStatus,
    pageContext,
    setPageContext,
    clearPageContext,
    savedProjectId,
    scopeKey,
    toast,
    showToast,
  }), [
    aiStatus,
    ask,
    clearConversation,
    clearPageContext,
    flashMood,
    messages,
    mood,
    open,
    openAssistant,
    pageContext,
    pending,
    savedProjectId,
    scopeKey,
    setPageContext,
    tourActive,
    tourAnalysisPath,
    tourNavigatingTo,
    tourReturnTo,
    tourStep,
    showToast,
    statusNote,
    toast,
  ])

  return <BrieflyContext.Provider value={value}>{children}</BrieflyContext.Provider>
}

export function useBriefly() {
  const ctx = useContext(BrieflyContext)
  if (!ctx) throw new Error('useBriefly must be used inside BrieflyProvider')
  return ctx
}
