import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { EXAMPLE_ID } from '../data/example'
import { askGeneralAssistant, askProjectAssistant, getAssistantStatus, mockMode } from '../services/api'
import { preloadBrieflyPoses } from '../components/BrieflyAvatar'

const BrieflyContext = createContext(null)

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
  const [mood, setMood] = useState('welcome')
  const [statusNote, setStatusNote] = useState('')
  const [pending, setPending] = useState(false)
  const [threadsByScope, setThreadsByScope] = useState({})
  const [aiStatus, setAiStatus] = useState({ checked: false, configured: false, provider: null })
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
    setAiStatus({ checked: false, configured: false, provider: null })
  }

  useEffect(() => {
    preloadBrieflyPoses()
    return () => {
      abortRef.current?.abort()
      window.clearTimeout(moodTimerRef.current)
      window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  // Query real backend AI configuration status once per authenticated session
  useEffect(() => {
    if (!isAuthenticated || mockMode) {
      return
    }
    const controller = new AbortController()
    getAssistantStatus(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) {
          setAiStatus({ checked: true, configured: Boolean(data?.configured), provider: data?.provider || null })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setAiStatus({ checked: true, configured: false, provider: null })
        }
      })
    return () => controller.abort()
  }, [isAuthenticated, owner])

  const effectiveAnalysis = pageContext.analysis
  const savedProjectId =
    effectiveAnalysis?.analysis_id && effectiveAnalysis.analysis_id !== EXAMPLE_ID && !mockMode
      ? effectiveAnalysis.analysis_id
      : null
  const scopeKey = savedProjectId ? `analysis:${savedProjectId}` : effectiveAnalysis?.analysis_id === EXAMPLE_ID ? 'example' : 'workspace'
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

    const priorHistory = (threadsByScope[scopeKey] || [])
      .filter(msg => !msg.isError && (msg.role === 'user' || msg.role === 'assistant'))
      .slice(-10)
      .map(msg => ({ role: msg.role, content: msg.content.slice(0, 2000) }))

    const pendingMood = inferPendingMood(question)
    window.clearTimeout(moodTimerRef.current)
    setMood(pendingMood)
    setStatusNote(pendingMood === 'analysing' ? 'Analysing your brief…' : 'Thinking…')
    setPending(true)
    setThreadsByScope(current => ({
      ...current,
      [scopeKey]: [...(current[scopeKey] || []), userMsg],
    }))

    const draft = pageContext.draft
    const payload = {
      question,
      history: priorHistory,
      context: {
        page: pageContext.page || 'workspace',
        active_section: pageContext.activeSection || '',
        ...(draft && (draft.project_name || draft.source_text)
          ? {
              draft: {
                project_name: (draft.project_name || '').slice(0, 200),
                project_type: (draft.project_type || '').slice(0, 60),
                source_text: (draft.source_text || '').slice(0, 12000),
              },
            }
          : {}),
      },
    }

    try {
      const result = savedProjectId
        ? await askProjectAssistant(savedProjectId, payload, controller.signal)
        : await askGeneralAssistant(payload, controller.signal)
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
        content: error.message || 'I could not reach the AI service right now. Please try again.',
        status: error.status || 0,
        at: new Date().toISOString(),
      }
      setThreadsByScope(current => ({
        ...current,
        [scopeKey]: [...(current[scopeKey] || []), errMsg],
      }))
      const isNotConfigured = error.status === 503 && /not configured/i.test(error.message || '')
      if (isNotConfigured) {
        setAiStatus({ checked: true, configured: false, provider: null })
      }
      setMood('confused')
      setStatusNote(isNotConfigured ? 'AI setup needed' : error.status === 503 ? 'Service unavailable' : 'Could not respond')
      return null
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }, [isAuthenticated, pageContext.activeSection, pageContext.draft, pageContext.page, pending, savedProjectId, scopeKey, threadsByScope])

  const value = useMemo(() => ({
    open,
    setOpen,
    toggleOpen: () => setOpen(prev => !prev),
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
