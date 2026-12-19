import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  Compass,
  Copy,
  CornerDownLeft,
  Highlighter,
  Layers3,
  MessagesSquare,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useBriefly } from '../context/BrieflyContext'
import { EXAMPLE_ID } from '../data/example'
import { mockMode } from '../services/api'
import BrieflyAvatar, { BRIEFLY_MOOD_LABELS } from './BrieflyAvatar'

const TOUR_STEPS = [
  {
    mood: 'welcome',
    title: 'Start with the client message',
    body: 'Add a project name and paste the client’s raw email, chat, or notes. BriefReady keeps the original wording attached as evidence.',
    view: null,
    target: 'client-message',
  },
  {
    mood: 'analysing',
    title: 'Review confirmed, unclear & missing',
    body: 'Every extracted requirement is grouped by certainty and linked directly to the exact quote that supports or exposes it.',
    view: 'requirements',
    target: 'requirements',
  },
  {
    mood: 'thinking',
    title: 'Misunderstanding Simulator',
    body: 'Compare what a vague request could mean. For example, “make it fast” could mean faster page loads or fewer checkout steps. Ask the client which they mean.',
    view: 'requirements',
    target: 'simulator',
  },
  {
    mood: 'speaking',
    title: 'Ask intelligent follow-up questions',
    body: 'Use Abira to draft client clarification messages, then log confirmed answers directly inside the brief.',
    view: 'questions',
    target: 'questions',
  },
  {
    mood: 'analysing',
    title: 'Scope Time Machine',
    body: 'Compare what you agreed to with a proposed change. See what would change before you approve it, and keep a record of earlier versions.',
    view: 'questions',
    target: 'scope',
  },
  {
    mood: 'success',
    title: 'Definition of Done',
    body: 'Turn each deliverable into checks your team can verify. Add evidence, review the results, and export the brief as Markdown or PDF.',
    view: 'deliverables',
    target: 'definition-of-done',
  },
]

const MOBILE_CHAT = '(max-width: 900px), (pointer: coarse) and (max-height: 500px)'

function tourLocation(step, analysisPath) {
  const view = TOUR_STEPS[step].view
  if (step === 0) return '/'
  return view ? `${analysisPath}?view=${view}` : analysisPath
}

// Safe inline bold/code renderer without dangerouslySetInnerHTML
function renderInline(text) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={idx}>{part.slice(1, -1)}</code>
    }
    return part
  })
}

function MessageText({ content }) {
  const blocks = useMemo(() => {
    const lines = (content || '').split(/\r?\n/)
    const out = []
    let list = null
    for (const raw of lines) {
      const line = raw.trim()
      if (!line) {
        if (list) {
          out.push({ type: 'list', items: list })
          list = null
        }
        continue
      }
      const bullet = line.match(/^[-*•]\s+(.+)$/) || line.match(/^\d+[.)]\s+(.+)$/)
      if (bullet) {
        list = list || []
        list.push(bullet[1])
      } else {
        if (list) {
          out.push({ type: 'list', items: list })
          list = null
        }
        out.push({ type: 'p', text: line })
      }
    }
    if (list) out.push({ type: 'list', items: list })
    return out
  }, [content])

  return (
    <div className="briefly-msg-text">
      {blocks.map((block, idx) =>
        block.type === 'list' ? (
          <ul key={idx}>
            {block.items.map((item, i) => (
              <li key={i}>{renderInline(item)}</li>
            ))}
          </ul>
        ) : (
          <p key={idx}>{renderInline(block.text)}</p>
        )
      )}
    </div>
  )
}

export default function BrieflyChat({ variant = 'app' }) {
  const location = useLocation()
  const { pathname, search, hash } = location
  const navigate = useNavigate()
  const { isAuthenticated, isDemo } = useAuth()
  const {
    open,
    setOpen,
    toggleOpen,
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
    mood,
    statusNote,
    pending,
    messages,
    ask,
    clearConversation,
    aiStatus,
    pageContext,
    savedProjectId,
    toast,
    showToast,
  } = useBriefly()

  const [input, setInput] = useState('')
  const [copiedId, setCopiedId] = useState(null)
  const [dismissedPeek, setDismissedPeek] = useState(() => {
    try { return sessionStorage.getItem('briefly-peek-dismissed') === '1' } catch { return false }
  })

  const drawerId = useId()
  const bodyRef = useRef(null)
  const inputRef = useRef(null)
  const panelRef = useRef(null)
  const tourHeadingRef = useRef(null)
  const tourTargetRef = useRef(null)
  const launcherRef = useRef(null)
  const [launcherHost, setLauncherHost] = useState(null)

  useEffect(() => {
    const compactHeader = window.matchMedia('(max-width: 900px)')
    const update = () => setLauncherHost(compactHeader.matches ? document.getElementById('mobile-assistant-slot') : null)
    update()
    compactHeader.addEventListener('change', update)
    return () => compactHeader.removeEventListener('change', update)
  }, [])
  const openerRef = useRef(null)
  const shellRef = useRef(null)

  const analysis = pageContext.analysis
  const isExample = pathname === '/example' || pathname === `/analyses/${EXAMPLE_ID}`
  const isWorkspaceDetail = pathname.startsWith('/analyses/') && !isExample

  const contextLabel = savedProjectId && analysis?.project_name
    ? analysis.project_name
    : isExample
      ? 'Example brief'
      : pathname === '/new'
        ? 'New brief draft'
        : pathname === '/workspace'
          ? 'Workspace'
          : pathname === '/library'
            ? 'Brief library'
            : 'BriefReady'

  const quickPrompts = useMemo(() => {
    if (savedProjectId && analysis) {
      const unclear = (analysis.items || []).filter(i => i.status === 'unclear').length
      const missing = (analysis.items || []).filter(i => i.status === 'missing').length
      const openQ = (analysis.questions || []).filter(q => q.resolution !== 'resolved').length
      const prompts = ['Explain this analysis clearly']
      if (missing || unclear) prompts.push(`What’s unclear or missing (${unclear + missing})?`)
      else prompts.push('Check for scope gaps or hidden risks')
      if (openQ) prompts.push('Draft a client clarification message')
      else prompts.push('Suggest stronger deliverables')
      prompts.push('Explain vague wording', 'Explain scope changes', 'Explain Definition of Done')
      return prompts
    }
    if (pathname === '/new') {
      return [
        'What should I check in this draft before analysing?',
      ]
    }
    if (pathname === '/workspace' || pathname === '/library') {
      return [
        'Guide me through creating a new brief',
      ]
    }
    return [
      'How can you help me with project briefs?',
      'What makes a client request vague or risky?',
      'Walk me through BriefReady',
    ]
  }, [analysis, pathname, savedProjectId])

  const startTour = useCallback(() => {
    const analysisPath = savedProjectId && pathname.startsWith('/analyses/') && !isExample
      ? pathname
      : '/example'
    setTourAnalysisPath(analysisPath)
    setTourReturnTo(`${pathname}${search}${hash}`)
    setTourNavigatingTo('/')
    setTourStep(0)
    setTourActive(true)
    setOpen(true)
    if (pathname !== '/') navigate('/', { replace: true })
  }, [
    hash,
    isExample,
    navigate,
    pathname,
    savedProjectId,
    search,
    setOpen,
    setTourActive,
    setTourAnalysisPath,
    setTourNavigatingTo,
    setTourReturnTo,
    setTourStep,
  ])

  const finishTour = useCallback((restoreRoute = true) => {
    const returnTo = tourReturnTo
    setTourActive(false)
    setTourStep(0)
    setTourAnalysisPath('')
    setTourReturnTo('')
    setTourNavigatingTo('')
    if (restoreRoute && returnTo && `${pathname}${search}${hash}` !== returnTo) {
      navigate(returnTo, { replace: true })
    }
  }, [
    hash,
    navigate,
    pathname,
    search,
    setTourActive,
    setTourAnalysisPath,
    setTourNavigatingTo,
    setTourReturnTo,
    setTourStep,
    tourReturnTo,
  ])

  const goToTourStep = useCallback(step => {
    const destination = tourLocation(step, tourAnalysisPath || '/example')
    setTourNavigatingTo(destination)
    setTourStep(step)
    if (`${pathname}${search}` !== destination) navigate(destination, { replace: true })
  }, [navigate, pathname, search, setTourNavigatingTo, setTourStep, tourAnalysisPath])

  useEffect(() => {
    const body = bodyRef.current
    if (!open || !body) return
    const showLatest = messages.length > 0 && !tourActive
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    body.scrollTo({ top: showLatest ? body.scrollHeight : 0, behavior: showLatest && !reduceMotion ? 'smooth' : 'instant' })
  }, [messages.length, open, pending, tourActive, tourStep])

  useEffect(() => {
    if (open && tourActive) tourHeadingRef.current?.focus({ preventScroll: true })
  }, [open, tourActive, tourStep])

  useEffect(() => {
    if (!tourActive) return undefined

    const currentLocation = `${pathname}${search}`
    const expectedLocation = tourLocation(tourStep, tourAnalysisPath || '/example')
    if (tourNavigatingTo) {
      if (currentLocation !== tourNavigatingTo) return undefined
      setTourNavigatingTo('')
    } else if (currentLocation !== expectedLocation) {
      setTourActive(false)
      setTourAnalysisPath('')
      setTourReturnTo('')
      setTourNavigatingTo('')
      return undefined
    }

    const targetName = TOUR_STEPS[tourStep].target
    let target = null
    let timeoutId
    let observer
    const revealTarget = () => {
      const found = document.querySelector(`[data-tour="${targetName}"]`)
      if (!found) return
      target = found
      observer?.disconnect()
      window.clearTimeout(timeoutId)
      target.classList.add('briefly-tour-focus')
      tourTargetRef.current = target
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' })
    }

    observer = new MutationObserver(revealTarget)
    timeoutId = window.setTimeout(() => {
      if (!target) {
        showToast('This tour step could not find its feature on the page.')
        finishTour()
      }
    }, 8000)
    observer.observe(document.body, { childList: true, subtree: true })
    revealTarget()

    return () => {
      observer.disconnect()
      window.clearTimeout(timeoutId)
      target?.classList.remove('briefly-tour-focus')
      if (tourTargetRef.current === target) tourTargetRef.current = null
    }
  }, [
    finishTour,
    pathname,
    search,
    setTourActive,
    setTourAnalysisPath,
    setTourNavigatingTo,
    setTourReturnTo,
    showToast,
    tourActive,
    tourNavigatingTo,
    tourStep,
    tourAnalysisPath,
  ])

  const closePanel = useCallback(() => {
    if (tourActive) finishTour()
    setOpen(false)
    const opener = openerRef.current
    const target = opener?.isConnected && opener !== document.body && !panelRef.current?.contains(opener)
      ? opener
      : launcherRef.current
    window.requestAnimationFrame(() => {
      if (panelRef.current?.inert) target?.focus({ preventScroll: true })
    })
  }, [finishTour, setOpen, tourActive])

  useEffect(() => {
    if (!open) return
    const mobile = window.matchMedia(MOBILE_CHAT)
    const panel = panelRef.current
    const shell = shellRef.current
    const viewport = window.visualViewport
    openerRef.current = document.activeElement
    const frame = window.requestAnimationFrame(() => {
      const input = inputRef.current
      const target = tourHeadingRef.current || (!mobile.matches && input && !input.disabled ? input : panel)
      target?.focus({ preventScroll: true })
    })

    const onKey = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      closePanel()
    }
    const onOutside = event => {
      if (mobile.matches && !tourActive && !shell.contains(event.target) && !launcherRef.current?.contains(event.target)) setOpen(false)
    }
    const onPageScroll = () => {
      if (mobile.matches && !tourActive && document.activeElement !== inputRef.current) setOpen(false)
    }
    const positionAboveKeyboard = () => {
      if (!mobile.matches || !viewport || viewport.scale !== 1) {
        shell.style.removeProperty('--briefly-keyboard')
        return
      }
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      shell.style.setProperty('--briefly-keyboard', `${inset}px`)
    }

    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    window.addEventListener('scroll', onPageScroll, { passive: true })
    viewport?.addEventListener('resize', positionAboveKeyboard)
    viewport?.addEventListener('scroll', positionAboveKeyboard)
    positionAboveKeyboard()
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
      window.removeEventListener('scroll', onPageScroll)
      viewport?.removeEventListener('resize', positionAboveKeyboard)
      viewport?.removeEventListener('scroll', positionAboveKeyboard)
      shell.style.removeProperty('--briefly-keyboard')
    }
  }, [closePanel, open, setOpen, tourActive])

  async function submitPrompt(promptText) {
    const trimmed = promptText.trim()
    if (!trimmed || pending) return
    if (tourActive) finishTour(false)
    setInput('')
    await ask(trimmed)
  }

  function handleFormSubmit(event) {
    event.preventDefault()
    submitPrompt(input)
  }

  async function copyText(id, text) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      showToast('Clarification copied!')
      window.setTimeout(() => setCopiedId(current => (current === id ? null : current)), 1800)
    } catch {
      showToast('Select the message text to copy it.')
    }
  }

  function dismissPeek() {
    setDismissedPeek(true)
    try { sessionStorage.setItem('briefly-peek-dismissed', '1') } catch { /* ignore */ }
  }

  const displayMood = tourActive ? TOUR_STEPS[tourStep].mood : mood
  const liveLabel = statusNote || BRIEFLY_MOOD_LABELS[displayMood] || 'Ready to help'

  const statusTone = pending
    ? 'busy'
    : mood === 'confused' || (aiStatus.checked && !aiStatus.configured && isAuthenticated)
      ? 'warn'
      : isAuthenticated && !mockMode
        ? 'ready'
        : 'idle'

  const activeGreeting = useMemo(() => {
    if (savedProjectId && analysis) {
      return `Hi, I’m **Abira**. Ask me what’s unclear in **${analysis.project_name}**, or let’s draft a question for your client.`
    }
    if (pathname === '/new') {
      return 'Hi, I’m **Abira**. I can help you spot missing details in a client message before you analyse it.'
    }
    if (pathname === '/workspace' || pathname === '/library') {
      return isDemo
        ? 'Hi, I’m **Abira**. Open a demo brief and ask me what needs a closer look.'
        : 'Hi, I’m **Abira**. Open a saved brief and ask me what you could clarify with your client.'
    }
    return "Hi, I'm Abira. Let's turn messy client requests into clear, actionable briefs."
  }, [analysis, isDemo, pathname, savedProjectId])

  const showPeek = !open && !dismissedPeek && variant !== 'landing'

  const launcher = (
    <button
      ref={launcherRef}
      type="button"
      className={`briefly-launcher${open ? ' is-open' : ''}${pending ? ' is-busy' : ''}${!open && !pending && (mood === 'welcome' || mood === 'idle') ? ' is-idling' : ''}`}
      aria-expanded={open}
      aria-controls={drawerId}
      aria-label={open ? 'Close Abira AI assistant' : 'Open Abira AI assistant'}
      onClick={() => {
        if (!dismissedPeek) dismissPeek()
        toggleOpen()
      }}
    >
      <BrieflyAvatar mood={mood} size={48} glow={pending || !open} decorative />
      <span className={`briefly-launcher-dot tone-${statusTone}`} aria-hidden="true" />
    </button>
  )

  return (
    <div
      ref={shellRef}
      className={`briefly-shell guide-widget${variant === 'landing' ? ' briefly-on-landing' : ''}`}
      data-open={open}
      data-tour-active={tourActive ? 'true' : undefined}
    >
      {toast && (
        <div className="briefly-toast" role="status">
          <Check size={13} />
          {toast}
        </div>
      )}

      <aside
        ref={panelRef}
        id={drawerId}
        className="briefly-drawer"
        role="dialog"
        aria-modal="false"
        aria-label="Abira AI assistant"
        aria-hidden={!open}
        inert={!open}
        tabIndex={-1}
      >
        <header className="briefly-header">
          <div className="briefly-header-id">
            <div className="briefly-header-avatar">
              <BrieflyAvatar
                key={tourActive ? `tour-${tourStep}` : 'live'}
                mood={displayMood}
                size={38}
                glow
                decorative
                tourGuide={tourActive}
                greeting={open}
              />
            </div>
            <div className="briefly-header-copy">
              <div className="briefly-name-row">
                <h2>Abira</h2>
                <span className={`briefly-status-dot tone-${statusTone}`} aria-hidden="true" />
              </div>
              <p className="briefly-subtitle">
                <span className="briefly-live-label" title={liveLabel}>{liveLabel}</span>
                <span className="briefly-sep" aria-hidden="true">·</span>
                <span className="briefly-ctx-pill" title={contextLabel}>{contextLabel}</span>
              </p>
            </div>
          </div>
          <div className="briefly-header-actions">
            <button
              type="button"
              className="briefly-icon-btn"
              title={tourActive ? 'Back to chat' : 'Quick tour'}
              aria-label={tourActive ? 'Back to chat' : 'Take the quick tour'}
              onClick={() => {
                if (tourActive) finishTour()
                else startTour()
              }}
            >
              <Compass size={15} />
            </button>
            {messages.length > 0 && !tourActive && (
              <button
                type="button"
                className="briefly-icon-btn"
                title="Clear chat"
                aria-label="Clear conversation"
                onClick={clearConversation}
              >
                <RotateCcw size={14} />
              </button>
            )}
            <button
              type="button"
              className="briefly-icon-btn"
              title="Minimize Abira"
              aria-label="Dismiss guide"
              onClick={closePanel}
            >
              <X size={16} />
            </button>
          </div>
        </header>

        <div ref={bodyRef} className="briefly-body" aria-live="polite">
          {tourActive ? (
            <div className="briefly-tour-card" aria-live="polite">
              <div key={tourStep} className="briefly-tour-step">
                <span className="briefly-tour-count">
                  Step {tourStep + 1} of {TOUR_STEPS.length}
                </span>
                <h3 ref={tourHeadingRef} tabIndex={-1}>{TOUR_STEPS[tourStep].title}</h3>
                <p>{TOUR_STEPS[tourStep].body}</p>
              </div>
              <div
                className="briefly-tour-dots"
                role="progressbar"
                aria-label="Tour progress"
                aria-valuemin={1}
                aria-valuemax={TOUR_STEPS.length}
                aria-valuenow={tourStep + 1}
                aria-valuetext={`Step ${tourStep + 1} of ${TOUR_STEPS.length}`}
              >
                {TOUR_STEPS.map((_, i) => (
                  <span key={i} className={i <= tourStep ? 'active' : ''} aria-hidden="true" />
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="briefly-welcome-card">
                <MessageText content={activeGreeting} />
              </div>

              {(!isAuthenticated || mockMode) && (
                <div className="briefly-notice">
                  <p>
                    {mockMode
                      ? 'Live AI replies are disabled in mock data mode. Switch to the connected backend to chat with Abira.'
                      : 'Sign in with a personal or demo account to chat about a brief.'}
                  </p>
                  {!mockMode && (
                    <div className="briefly-notice-actions">
                      <Link to="/login?next=%2Fworkspace" className="button primary small" onClick={() => setOpen(false)}>
                        Sign in to chat
                      </Link>
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={startTour}
                      >
                        Take tour
                      </button>
                    </div>
                  )}
                </div>
              )}

              {isAuthenticated && !mockMode && aiStatus.checked && !aiStatus.configured && (
                <div className="briefly-notice warn">
                  <p>
                    Abira’s live AI provider isn’t configured on the backend yet. Set{' '}
                    <code>AGENTROUTER_API_KEY</code>, <code>AGENTROUTER_BASE_URL</code>, and{' '}
                    <code>BRIEFLY_MODEL</code> (or configure{' '}
                    <code>GEMINI_API_KEY</code>/<code>GEMINI_MODEL</code>,{' '}
                    <code>ADAPTION_API_KEY</code>/<code>ADAPTION_MODEL</code>, or{' '}
                    <code>GUIDE_API_KEY</code>/<code>GUIDE_MODEL</code>) to enable real replies.
                  </p>
                </div>
              )}

              {messages.length === 0 && isAuthenticated && !mockMode && (
                <div className="briefly-prompts" aria-label="Suggested questions">
                  <span className="briefly-prompts-label">
                    <Sparkles size={12} /> Try asking Abira
                  </span>
                  <div className="briefly-prompt-list">
                    {quickPrompts.map(q => (
                      <button
                        key={q}
                        type="button"
                        className="briefly-prompt-chip"
                        disabled={pending}
                        onClick={() => submitPrompt(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map(msg => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="briefly-msg user">
                      <p>{msg.content}</p>
                    </div>
                  )
                }
                const hasRefs =
                  (msg.referencedItemIds?.length || 0) > 0 ||
                  (msg.referencedQuestionIds?.length || 0) > 0 ||
                  (msg.referencedTerms?.length || 0) > 0
                const handlers = pageContext.jumpHandlers
                return (
                  <div key={msg.id} className={`briefly-msg assistant${msg.isError ? ' is-error' : ''}`}>
                    <div className="briefly-msg-avatar">
                      <BrieflyAvatar mood={msg.isError ? 'confused' : msg.mood || 'speaking'} size={28} decorative />
                    </div>
                    <div className="briefly-msg-bubble">
                      <MessageText content={msg.content} />

                      {msg.suggestedClarification && (
                        <div className="briefly-draft-box">
                          <div className="briefly-draft-head">
                            <span>Suggested client message</span>
                            <button
                              type="button"
                              onClick={() => copyText(msg.id, msg.suggestedClarification)}
                              aria-label="Copy suggested client message"
                            >
                              {copiedId === msg.id ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                            </button>
                          </div>
                          <p>{msg.suggestedClarification}</p>
                        </div>
                      )}

                      {hasRefs && handlers && (
                        <div className="briefly-refs">
                          {msg.referencedItemIds?.map(itemId => {
                            const found = analysis?.items?.find(i => i.id === itemId)
                            if (!found) return null
                            return (
                              <button
                                key={itemId}
                                type="button"
                                className="briefly-ref-chip"
                                onClick={() => handlers.openItem?.(itemId)}
                              >
                                <Layers3 size={11} />
                                <span>{found.category}: {found.description.slice(0, 32)}{found.description.length > 32 ? '…' : ''}</span>
                              </button>
                            )
                          })}
                          {msg.referencedQuestionIds?.map(qid => {
                            const found = analysis?.questions?.find(q => q.id === qid)
                            if (!found) return null
                            return (
                              <button
                                key={qid}
                                type="button"
                                className="briefly-ref-chip"
                                onClick={() => handlers.openQuestion?.(qid)}
                              >
                                <MessagesSquare size={11} />
                                <span>{found.priority}: {found.question.slice(0, 32)}{found.question.length > 32 ? '…' : ''}</span>
                              </button>
                            )
                          })}
                          {msg.referencedTerms?.map(term => (
                            <button
                              key={term}
                              type="button"
                              className="briefly-ref-chip"
                              onClick={() => handlers.openTerm?.(term)}
                            >
                              <Highlighter size={11} />
                              <span>“{term}”</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.isError && msg.retryQuestion && (
                        <button
                          type="button"
                          className="briefly-retry-btn"
                          disabled={pending}
                          onClick={() => submitPrompt(msg.retryQuestion)}
                        >
                          Retry
                        </button>
                      )}

                      {!msg.isError && msg.followUps?.length > 0 && (
                        <div className="briefly-followups">
                          {msg.followUps.map(follow => (
                            <button
                              key={follow}
                              type="button"
                              disabled={pending}
                              onClick={() => submitPrompt(follow)}
                            >
                              {follow}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}

              {pending && (
                <div className="briefly-msg assistant is-pending">
                  <div className="briefly-msg-avatar">
                    <BrieflyAvatar mood={mood === 'analysing' ? 'analysing' : 'thinking'} size={34} glow decorative />
                  </div>
                  <div className="briefly-msg-bubble briefly-thinking-bubble">
                    <span>{mood === 'analysing' ? 'Abira is reviewing your brief' : 'Abira is preparing a reply'}</span>
                    <span className="briefly-dots" aria-hidden="true">
                      <i /><i /><i />
                    </span>
                  </div>
                </div>
              )}

              {isExample && isAuthenticated && !mockMode && messages.length === 0 && (
                <p className="briefly-footnote">
                  Tip: You’re viewing the public example brief. Open a saved project in your workspace for item-linked Q&amp;A.
                </p>
              )}

            </>
          )}
        </div>

        {tourActive && (
          <div className="briefly-tour-actions">
            <button
              type="button"
              className="button secondary small"
              disabled={tourStep === 0}
              onClick={() => goToTourStep(tourStep - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="button secondary small"
              onClick={() => finishTour()}
            >
              Back to chat
            </button>
            <button
              type="button"
              className="button primary small"
              onClick={() => {
                if (tourStep >= TOUR_STEPS.length - 1) finishTour()
                else goToTourStep(tourStep + 1)
              }}
            >
              {tourStep >= TOUR_STEPS.length - 1 ? 'Done!' : 'Next step'}
            </button>
          </div>
        )}

        {!tourActive && (
          <form className="briefly-composer" onSubmit={handleFormSubmit}>
            <label className="sr-only" htmlFor="briefly-input">
              Ask Abira a question
            </label>
            <textarea
              id="briefly-input"
              ref={inputRef}
              rows={1}
              maxLength={1200}
              value={input}
              readOnly={pending}
              disabled={!isAuthenticated || mockMode}
              placeholder={
                !isAuthenticated
                  ? 'Sign in to chat with Abira…'
                  : isWorkspaceDetail
                    ? 'What is still missing?'
                    : 'Ask Abira anything about your brief…'
              }
              onChange={event => setInput(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  submitPrompt(input)
                }
              }}
            />
            <button
              type="submit"
              className="briefly-send-btn"
              disabled={pending || !input.trim() || !isAuthenticated || mockMode}
              aria-label="Ask"
              title="Send message to Abira"
            >
              <CornerDownLeft size={16} />
            </button>
          </form>
        )}
      </aside>

      {showPeek && (
        <div className="briefly-peek">
          <button
            type="button"
            className="briefly-peek-body"
            onClick={() => {
              dismissPeek()
              setOpen(true)
            }}
          >
            <strong>Hi, I’m Abira!</strong>
            <span>{savedProjectId ? 'Ask about this brief' : 'Need help with a brief?'}</span>
          </button>
          <button type="button" className="briefly-peek-close" aria-label="Dismiss Abira tip" onClick={dismissPeek}>
            <X size={12} />
          </button>
        </div>
      )}

      {launcherHost ? createPortal(launcher, launcherHost) : launcher}
    </div>
  )
}
