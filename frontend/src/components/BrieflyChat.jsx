import { useEffect, useMemo, useRef, useState } from 'react'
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
import { Link, useLocation } from 'react-router-dom'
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
  },
  {
    mood: 'analysing',
    title: 'Review confirmed, unclear & missing',
    body: 'Every extracted requirement is grouped by certainty and linked directly to the exact quote that supports or exposes it.',
  },
  {
    mood: 'thinking',
    title: 'Resolve vague terms & risks',
    body: 'Open highlighted phrases like “modern” or “fast” to clarify expectations before work begins.',
  },
  {
    mood: 'speaking',
    title: 'Ask intelligent follow-up questions',
    body: 'Use Briefly to draft client clarification messages, then log confirmed answers directly inside the brief.',
  },
  {
    mood: 'success',
    title: 'Build deliverables & export',
    body: 'Turn approved scope into a trackable checklist and export a clean brief as Markdown or PDF.',
  },
]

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
  const { pathname } = useLocation()
  const { isAuthenticated, isDemo } = useAuth()
  const {
    open,
    setOpen,
    toggleOpen,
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
  const [tourActive, setTourActive] = useState(false)
  const [tourStep, setTourStep] = useState(0)
  const [copiedId, setCopiedId] = useState(null)
  const [dismissedPeek, setDismissedPeek] = useState(() => {
    try { return sessionStorage.getItem('briefly-peek-dismissed') === '1' } catch { return false }
  })

  const endRef = useRef(null)
  const inputRef = useRef(null)
  const panelRef = useRef(null)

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
      prompts.push('Spot vague wording & delivery risks')
      return prompts.slice(0, 4)
    }
    if (pathname === '/new') {
      return [
        'What should I check in this draft before analysing?',
        'Suggest follow-up questions for this client',
        'Help me write a clearer project brief',
      ]
    }
    if (pathname === '/workspace' || pathname === '/library') {
      return [
        'Summarize my saved briefs',
        'Which project needs clarification first?',
        'Guide me through creating a new brief',
      ]
    }
    return [
      'How can you help me with project briefs?',
      'What makes a client request vague or risky?',
      'Walk me through BriefReady',
    ]
  }, [analysis, pathname, savedProjectId])

  // Auto-scroll on new messages or pending indicator
  useEffect(() => {
    if (!open) return
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, open, pending, tourActive, tourStep])

  // Focus input when drawer opens
  useEffect(() => {
    if (open && !tourActive && isAuthenticated && !mockMode) {
      window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 120)
    }
  }, [isAuthenticated, open, tourActive])

  // Close on Escape
  useEffect(() => {
    if (!open) return
    const onKey = event => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  async function submitPrompt(promptText) {
    const trimmed = promptText.trim()
    if (!trimmed || pending) return
    setTourActive(false)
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

  const displayMood = tourActive ? TOUR_STEPS[tourStep].mood : pending ? mood : mood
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
      const confirmed = (analysis.items || []).filter(i => i.status === 'confirmed').length
      const unclear = (analysis.items || []).filter(i => i.status === 'unclear').length
      const missing = (analysis.items || []).filter(i => i.status === 'missing').length
      const openQ = (analysis.questions || []).filter(q => q.resolution !== 'resolved').length
      return `I’ve got **${analysis.project_name}** loaded right here — ${confirmed} confirmed, ${unclear} unclear, ${missing} missing, and ${openQ} open question${openQ === 1 ? '' : 's'}. Ask me to explain gaps, spot risks, refine requirements, or draft a client message.`
    }
    if (pathname === '/new') {
      return 'Paste your client’s email, chat log, or rough notes and I can help check for missing details before you run the analysis.'
    }
    if (pathname === '/workspace' || pathname === '/library') {
      return isDemo
        ? 'Hey! I’m **Briefly**. Explore the demo projects and ask me about scope gaps, vague wording, or client follow-ups inside any brief.'
        : 'Hey! I’m **Briefly**. Ask me about your saved briefs, what needs clarification next, or how to sharpen a new client request.'
    }
    return 'Hey! I’m **Briefly**, your BriefReady AI assistant. Let’s turn messy client requests into crystal-clear, evidence-backed briefs.'
  }, [analysis, isDemo, pathname, savedProjectId])

  const showPeek = !open && !dismissedPeek && variant !== 'landing'

  return (
    <div className={`briefly-shell${variant === 'landing' ? ' briefly-on-landing' : ''}`} aria-live="polite">
      {toast && (
        <div className="briefly-toast" role="status">
          <Check size={13} />
          {toast}
        </div>
      )}

      {open && (
        <aside
          ref={panelRef}
          className="briefly-drawer"
          role="dialog"
          aria-modal="false"
          aria-label="Briefly AI assistant"
        >
          <header className="briefly-header">
            <div className="briefly-header-id">
              <div className="briefly-header-avatar">
                <BrieflyAvatar mood={displayMood} size={46} glow />
              </div>
              <div className="briefly-header-copy">
                <div className="briefly-name-row">
                  <h2>Briefly</h2>
                  <span className={`briefly-status-dot tone-${statusTone}`} aria-hidden="true" />
                </div>
                <p className="briefly-subtitle">
                  <span>{liveLabel}</span>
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
                  setTourActive(prev => !prev)
                  setTourStep(0)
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
                title="Minimize Briefly"
                aria-label="Close Briefly assistant"
                onClick={() => setOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
          </header>

          <div className="briefly-body">
            {tourActive ? (
              <div className="briefly-tour-card">
                <div className="briefly-tour-stage">
                  <BrieflyAvatar mood={TOUR_STEPS[tourStep].mood} size={112} glow />
                </div>
                <span className="briefly-tour-count">
                  Step {tourStep + 1} of {TOUR_STEPS.length}
                </span>
                <h3>{TOUR_STEPS[tourStep].title}</h3>
                <p>{TOUR_STEPS[tourStep].body}</p>
                <div className="briefly-tour-dots" aria-hidden="true">
                  {TOUR_STEPS.map((_, i) => (
                    <span key={i} className={i === tourStep ? 'active' : ''} />
                  ))}
                </div>
                <div className="briefly-tour-actions">
                  <button
                    type="button"
                    className="button secondary small"
                    onClick={() => setTourActive(false)}
                  >
                    Back to chat
                  </button>
                  <button
                    type="button"
                    className="button primary small"
                    onClick={() => {
                      if (tourStep >= TOUR_STEPS.length - 1) {
                        setTourActive(false)
                      } else {
                        setTourStep(s => s + 1)
                      }
                    }}
                  >
                    {tourStep >= TOUR_STEPS.length - 1 ? 'Done!' : 'Next step'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="briefly-welcome-card">
                  <BrieflyAvatar mood={messages.length ? 'speaking' : 'welcome'} size={54} decorative />
                  <MessageText content={activeGreeting} />
                </div>

                {(!isAuthenticated || mockMode) && (
                  <div className="briefly-notice">
                    <p>
                      {mockMode
                        ? 'Live AI replies are disabled in mock data mode. Switch to the connected backend to chat with Briefly.'
                        : 'Sign in (or open the demo account) to chat with Briefly using your live AI backend and real project context.'}
                    </p>
                    {!mockMode && (
                      <div className="briefly-notice-actions">
                        <Link to="/login?next=%2Fworkspace" className="button primary small" onClick={() => setOpen(false)}>
                          Sign in to chat
                        </Link>
                        <button
                          type="button"
                          className="button secondary small"
                          onClick={() => { setTourStep(0); setTourActive(true) }}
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
                      Briefly’s live AI provider isn’t configured on the backend yet. Set{' '}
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
                      <Sparkles size={12} /> Try asking Briefly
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
                      <span>{statusNote || 'Thinking…'}</span>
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

                <div ref={endRef} />
              </>
            )}
          </div>

          {!tourActive && (
            <form className="briefly-composer" onSubmit={handleFormSubmit}>
              <label className="sr-only" htmlFor="briefly-input">
                Ask Briefly a question
              </label>
              <textarea
                id="briefly-input"
                ref={inputRef}
                rows={1}
                maxLength={1200}
                value={input}
                disabled={pending || !isAuthenticated || mockMode}
                placeholder={
                  !isAuthenticated
                    ? 'Sign in to chat with Briefly…'
                    : isWorkspaceDetail
                      ? 'Ask about requirements, gaps, risks…'
                      : 'Ask Briefly anything about your brief…'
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
                aria-label="Send message to Briefly"
              >
                <CornerDownLeft size={16} />
              </button>
            </form>
          )}
        </aside>
      )}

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
            <strong>Hi, I’m Briefly!</strong>
            <span>{savedProjectId ? 'Ask about this brief' : 'Need help with a brief?'}</span>
          </button>
          <button type="button" className="briefly-peek-close" aria-label="Dismiss Briefly tip" onClick={dismissPeek}>
            <X size={12} />
          </button>
        </div>
      )}

      <button
        type="button"
        className={`briefly-launcher${open ? ' is-open' : ''}${pending ? ' is-busy' : ''}`}
        aria-expanded={open}
        aria-label={open ? 'Close Briefly AI assistant' : 'Open Briefly AI assistant'}
        onClick={() => {
          if (!dismissedPeek) dismissPeek()
          toggleOpen()
        }}
      >
        <BrieflyAvatar mood={open ? 'speaking' : displayMood} size={52} glow={pending || !open} decorative />
        <span className={`briefly-launcher-dot tone-${statusTone}`} aria-hidden="true" />
      </button>
    </div>
  )
}
