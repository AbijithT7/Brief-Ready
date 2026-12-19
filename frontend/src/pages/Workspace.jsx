import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, FileDown, FlaskConical, Highlighter, History, Layers3, ListChecks, MessagesSquare } from 'lucide-react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useBriefly } from '../context/BrieflyContext'
import DeliverablesPanel from '../components/DeliverablesPanel'
import ExportDialog from '../components/ExportDialog'
import PixelHeading from '../components/PixelHeading'
import QuestionsPanel from '../components/QuestionsPanel'
import RequirementsPanel from '../components/RequirementsPanel'
import ScopeTimeMachine from '../components/ScopeTimeMachine'
import SourcePanel from '../components/SourcePanel'
import { ErrorMessage, ProjectListSkeleton } from '../components/States'
import VagueTermsPanel from '../components/VagueTermsPanel'
import { EXAMPLE_ID } from '../data/example'
import { useResource } from '../hooks/useResource'
import { generateDeliverables, getAnalysis, mockMode, updateProject, updateRecord } from '../services/api'
import { checklistItems, evidenceRange, nextPendingRequirement, orderedRequirements, vagueRange } from '../utils/review'
import './Workspace.css'
import './WorkspaceReview.css'

const sections = [
  ['requirements', 'Requirements', Layers3],
  ['terms', 'Vague terms', Highlighter],
  ['questions', 'Questions', MessagesSquare],
  ['deliverables', 'Deliverables', ListChecks],
]

const reviewGuidance = {
  requirements: 'Review each requirement against its evidence in the original request.',
  terms: 'Inspect ambiguous client wording and compare plausible interpretations in Misunderstanding Simulator.',
  questions: 'Record client answers. Use the Misunderstanding Simulator to compare possible meanings when available.',
  deliverables: 'Track what the team needs to deliver, then review acceptance criteria and evidence in Definition of Done when available.',
}

function revealItem(id, focus = false) {
  requestAnimationFrame(() => {
    const item = document.getElementById('item-' + id)
    if (focus) item?.querySelector('.requirement-toggle')?.focus({ preventScroll: true })
    item?.scrollIntoView({ block: 'nearest' })
  })
}

function ReviewWorkspace({ initial }) {
  const { isDemo } = useAuth()
  const { setPageContext, clearPageContext } = useBriefly()
  const { state } = useLocation()
  const backToWorkspace = state?.from === '/workspace'
  const [analysis, setAnalysis] = useState(initial.analysis)
  const [notes, setNotes] = useState(initial.notes)
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(() => {
    const items = orderedRequirements(initial.analysis.items)
    return (items.find(item => item.user_status === 'pending') || items[0])?.id
  })
  const [guidedId, setGuidedId] = useState(null)
  const [acceptedId, setAcceptedId] = useState(null)
  const [termIndex, setTermIndex] = useState(0)
  const [sourceExpanded, setSourceExpanded] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [scopeReview, setScopeReview] = useState(null)
  const [autoOpenSimulator, setAutoOpenSimulator] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const saving = useRef(false)
  const restoreDecisionFocus = useRef(null)
  const reviewTarget = useRef(null)
  const [params, setParams] = useSearchParams()

  const viewIndex = Math.max(0, sections.findIndex(([id]) => id === params.get('view')))
  const view = sections[viewIndex][0]
  const id = analysis.analysis_id
  const filtered = orderedRequirements(analysis.items, filter)
  const selected = filtered.find(item => item.id === selectedId)
  const term = analysis.vague_terms[termIndex]
  const index = selected ? filtered.indexOf(selected) : -1
  const activeReview = useRef(null)

  useLayoutEffect(() => {
    activeReview.current = { view, selectedId, filter }
  }, [view, selectedId, filter])

  useLayoutEffect(() => {
    if (view !== 'requirements' || !guidedId || guidedId !== selectedId) return
    const heading = document.getElementById('item-' + guidedId)?.querySelector('.requirement-toggle')
    heading?.focus({ preventScroll: true })
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    heading?.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
  }, [view, guidedId, selectedId])

  useLayoutEffect(() => {
    if (busy || !restoreDecisionFocus.current) return
    const { id, trigger } = restoreDecisionFocus.current
    restoreDecisionFocus.current = null
    if (view === 'requirements' && selectedId === id && document.activeElement === document.body) {
      trigger.focus({ preventScroll: true })
    }
  }, [busy, view, selectedId])

  const changeView = useCallback(next => {
    setGuidedId(null)
    setParams(current => {
      const updated = new URLSearchParams(current)
      if (next === 'requirements') updated.delete('view')
      else updated.set('view', next)
      return updated
    }, { preventScrollReset: true, state })
  }, [setParams, state])

  useEffect(() => {
    setPageContext({
      page: 'workspace',
      activeSection: view,
      analysis,
      draft: null,
      jumpHandlers: {
        openItem: itemId => {
          setFilter('all')
          setSelectedId(itemId)
          changeView('requirements')
          revealItem(itemId, true)
        },
        openQuestion: qid => {
          changeView('questions')
          requestAnimationFrame(() => document.getElementById('question-' + qid)?.scrollIntoView({ block: 'center' }))
        },
        openTerm: termText => {
          const foundIdx = analysis.vague_terms.findIndex(t => t.phrase === termText || t.term === termText)
          if (foundIdx >= 0) setTermIndex(foundIdx)
          changeView('terms')
        },
      },
    })
  }, [analysis, changeView, setPageContext, view])

  useEffect(() => () => clearPageContext('workspace'), [clearPageContext])

  let range = null
  let hint = 'Original client message for reference.'
  if (view === 'requirements' && filtered.length) hint = 'Select a requirement to highlight its evidence.'
  if (view === 'requirements' && selected) {
    range = evidenceRange(analysis.source_text, selected.evidence_quote, selected.start_offset, selected.end_offset)
    hint = range ? 'Highlighted passage supports the selected requirement.' : selected.evidence_quote
      ? 'The quoted passage could not be uniquely located.' : 'No source quote accompanies this requirement.'
  } else if (view === 'terms' && term) {
    range = vagueRange(analysis.source_text, term)
    hint = range ? 'Highlighted language needs clarification.' : 'The term could not be uniquely located in the source.'
  }

  const counts = {
    requirements: analysis.items.length,
    terms: analysis.vague_terms.length,
    questions: analysis.questions.length,
    deliverables: checklistItems(analysis, notes).length,
  }
  const reviewed = analysis.items.filter(item => item.user_status !== 'pending').length
  const openQuestions = analysis.questions.filter(question => question.resolution !== 'resolved').length
  const scopeAvailable = !mockMode && id !== EXAMPLE_ID
  const verificationAvailable = scopeAvailable && !isDemo
  const tasks = checklistItems(analysis, notes)
  const complete = tasks.filter(task => task.completed).length

  function focusReviewSection(targetId) {
    const target = document.getElementById(targetId)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'start' })
  }

  function goToReviewSection(nextView, targetId) {
    if (view === nextView) focusReviewSection(targetId)
    else {
      reviewTarget.current = targetId
      changeView(nextView)
    }
  }

  useEffect(() => {
    if (reviewTarget.current) {
      focusReviewSection(reviewTarget.current)
      reviewTarget.current = null
    }
  }, [view])

  function revealSource() {
    setSourceExpanded(true)
    requestAnimationFrame(() => {
      const panel = document.getElementById('source-panel')
      panel?.focus({ preventScroll: true })
      panel?.scrollIntoView({ block: 'start' })
    })
  }

  function showRelated(itemId) {
    setFilter('all')
    setSelectedId(itemId)
    changeView('requirements')
    revealItem(itemId, true)
  }

  async function refreshBrief() {
    const fresh = await getAnalysis(id)
    setAnalysis(fresh.analysis)
    setNotes(prev => ({ ...prev, tasks: fresh.analysis.checklist ?? prev.tasks }))
  }

  async function save(collection, record, patch) {
    if (saving.current) return null
    const trigger = document.activeElement
    saving.current = true
    setBusy(true)
    setError('')
    try {
      const updated = await updateRecord(id, collection, record, patch)
      const requirementDecision = collection === 'items' && patch.user_status !== undefined && updated
      if (requirementDecision) {
        // Apply the persisted response before the detail refresh updates linked data.
        setAnalysis(current => ({
          ...current,
          items: current.items.map(item => item.id === record.id ? { ...item, ...updated } : item),
        }))
        setAcceptedId(updated.user_status === 'accepted' ? updated.id : null)
        const active = activeReview.current
        if (updated.user_status === 'accepted' && active?.view === 'requirements' && active.selectedId === record.id && active.filter === filter) {
          const next = nextPendingRequirement(analysis.items, record.id, filter)
          if (next) {
            if (filter !== 'all' && next.status !== filter) setFilter('all')
            setSelectedId(next.id)
            setGuidedId(next.id)
          } else if (trigger?.matches('.decision.accept')) {
            restoreDecisionFocus.current = { id: record.id, trigger }
          }
        }
      }
      if (patch.description !== undefined) {
        setNotes(current => ({
          ...current,
          originals: { ...current.originals, [record.id]: current.originals[record.id] ?? record.original_description ?? record.description },
        }))
      }
      if (requirementDecision) await refreshBrief().catch(() => {
        setError('Your decision was saved, but the brief could not refresh. Reload to see the latest linked details.')
      })
      else await refreshBrief()
      return updated
    } catch (err) {
      setError(err.message)
      return null
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  async function changeNotes(transform) {
    if (saving.current) return false
    saving.current = true
    setBusy(true)
    try {
      const next = transform(notes)
      const updated = await updateProject(id, { checklist: next.tasks })
      setNotes({ ...next, tasks: updated.checklist })
      setAnalysis(updated)
      setError('')
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  async function generate() {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    try {
      const updated = await generateDeliverables(id)
      setAnalysis(updated)
      setNotes(current => ({ ...current, tasks: updated.checklist }))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  const exampleLink = analysis.demo_kind === 'draft'
    ? <Link className="button secondary small" to={`/analyses/${EXAMPLE_ID}`}>Explore example <ArrowUpRight size={15} /></Link>
    : null

  return (
    <div className="workspace project-workspace" data-view={view}>
      <Link to={backToWorkspace ? '/workspace' : '/library'} className="back-link">
        <ArrowLeft size={15} />{backToWorkspace ? 'Back to workspace' : 'Brief library'}
      </Link>
      <div className="page-title-row workspace-heading">
        <div className="project-workspace-identity">
          <div className="workspace-title"><h1><PixelHeading>{analysis.project_name}</PixelHeading></h1></div>
          <div className="workspace-meta">
            {analysis.demo_kind && (
              <span className="sample-badge">
                <FlaskConical size={13} />
                {analysis.demo_kind === 'draft' ? 'Unanalysed draft' : 'Example data'}
              </span>
            )}
            <span>
              {analysis.demo_kind === 'draft'
                ? 'Custom request saved in this browser'
                : `${reviewed} of ${analysis.items.length} requirements reviewed`}
            </span>
            <span>Project type: {analysis.project_type || 'Website'}</span>
          </div>
        </div>
        <div className="inline-actions workspace-project-actions">
          <button type="button" className="button primary" disabled={busy} onClick={() => setExportOpen(true)}>
            <FileDown size={16} />Export brief
          </button>
        </div>
      </div>

      <section className="workspace-intelligence" aria-label="Project review overview">
        <div className="workspace-review-summary">
          <div><strong>{reviewed}/{counts.requirements}</strong><span>Requirements reviewed</span></div>
          <div><strong>{openQuestions}</strong><span>Open clarifications</span></div>
          <div><strong>{complete}/{tasks.length}</strong><span>Checklist complete</span></div>
        </div>
        <div className="workspace-workflow" aria-label="Core review tools" role="group">
          <button type="button" data-tone="pending" data-tour="simulator" aria-label="Misunderstanding Simulator"
            aria-pressed={view === 'terms'}
            onClick={() => {
              if (verificationAvailable) setAutoOpenSimulator(true)
              goToReviewSection('terms', 'terms-title')
            }}>
            <MessagesSquare size={18} aria-hidden="true" /><span><strong>Misunderstanding Simulator</strong><small>{verificationAvailable ? 'Inspect ambiguous phrases and compare meanings' : 'Inspect ambiguous wording and follow-up questions'}</small></span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
          {scopeAvailable ? <button type="button" data-tone="active" data-tour="scope" disabled={busy}
            aria-label="Scope Time Machine" onClick={() => setScopeReview({})}>
            <History size={18} aria-hidden="true" /><span><strong>Scope Time Machine</strong><small>Compare requests and approved versions</small></span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button> : <div data-tone="active" data-tour="scope">
            <History size={18} aria-hidden="true" /><span><strong>Scope Time Machine</strong><small>Available on saved briefs</small></span>
          </div>}
          <button type="button" data-tone="positive" aria-label={verificationAvailable ? 'Definition of Done' : 'Review deliverables'}
            onClick={() => goToReviewSection('deliverables', verificationAvailable ? 'acceptance-criteria' : 'deliverables-title')}>
            <ListChecks size={18} aria-hidden="true" /><span><strong>Definition of Done</strong><small>{verificationAvailable ? 'Verify criteria and review evidence' : 'Review this brief’s delivery checklist'}</small></span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </div>
      </section>

      <nav className="section-nav" aria-label="Brief sections" aria-describedby="review-guidance" style={{
        '--workspace-view': viewIndex,
        '--workspace-column': viewIndex % 2,
        '--workspace-row': Math.floor(viewIndex / 2),
      }}>
        {sections.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            aria-current={key === view ? 'page' : undefined}
            onClick={() => changeView(key)}
          >
            <Icon size={16} /><span className="workspace-tab-label">{label}</span><span>{counts[key]}</span>
          </button>
        ))}
      </nav>
      <p className="workspace-review-guidance" id="review-guidance">{reviewGuidance[view]}</p>

      {error && <ErrorMessage message={error} />}

      <div className="workspace-grid">
        <SourcePanel
          source={analysis.source_text}
          range={range}
          hint={hint}
          index={index}
          expanded={sourceExpanded}
          onToggle={() => setSourceExpanded(current => !current)}
          total={view === 'requirements' ? filtered.length : 0}
          onStep={delta => {
            const itemId = filtered[index + delta]?.id
            if (itemId) {
              setSelectedId(itemId)
              setGuidedId(null)
              revealItem(itemId)
            }
          }}
        />
        {view === 'requirements' && (
          <RequirementsPanel
            analysis={analysis}
            notes={notes}
            filter={filter}
            onFilter={value => {
              setFilter(value)
              setGuidedId(null)
              const items = orderedRequirements(analysis.items, value)
              setSelectedId((items.find(item => item.user_status === 'pending') || items[0])?.id)
            }}
            selectedId={selected?.id}
            onSelect={itemId => {
              setGuidedId(null)
              setSelectedId(current => current === itemId ? null : itemId)
            }}
            guidedId={guidedId}
            acceptedId={acceptedId}
            reviewed={reviewed}
            onNextSection={openQuestions > 0
              ? () => goToReviewSection('questions', 'questions-title')
              : () => goToReviewSection('deliverables', verificationAvailable ? 'acceptance-criteria' : 'deliverables-title')}
            nextSectionLabel={openQuestions > 0 ? 'Review outstanding questions'
              : verificationAvailable ? 'Continue to Definition of Done' : 'Review deliverables'}
            busy={busy}
            save={save}
            showEvidence={revealSource}
            linked={Boolean(range)}
            exampleLink={exampleLink}
          />
        )}
        {view === 'terms' && (
          <VagueTermsPanel
            terms={analysis.vague_terms}
            questions={analysis.questions}
            items={analysis.items}
            analysisId={verificationAvailable ? id : null}
            selected={termIndex}
            onSelect={next => setTermIndex(current => current === next ? -1 : next)}
            linked={Boolean(range)}
            showEvidence={revealSource}
            openItem={showRelated}
            onQuestionUpdate={() => refreshBrief().catch(err => setError(err.message))}
            onScopeReview={submissionId => setScopeReview({ submissionId })}
            autoOpenSimulator={autoOpenSimulator}
            onSimulatorOpened={() => setAutoOpenSimulator(false)}
            onOpenQuestions={questionId => {
              changeView('questions')
              if (questionId) requestAnimationFrame(() => {
                document.getElementById('question-' + questionId)?.scrollIntoView({ block: 'center' })
              })
            }}
          />
        )}
        {view === 'questions' && (
          <QuestionsPanel
            questions={analysis.questions}
            items={analysis.items}
            vagueTerms={analysis.vague_terms}
            analysisId={!mockMode && !isDemo && id !== EXAMPLE_ID ? id : null}
            busy={busy}
            save={save}
            openItem={showRelated}
            onQuestionUpdate={() => refreshBrief().catch(err => setError(err.message))}
            onScopeReview={submissionId => setScopeReview({ submissionId })}
          />
        )}
        {view === 'deliverables' && (
          <DeliverablesPanel
            analysis={analysis}
            notes={notes}
            busy={busy}
            generate={generate}
            changeNotes={changeNotes}
            verification={verificationAvailable ? {
              scopeOpen: Boolean(scopeReview), openScope: submissionId => setScopeReview({ submissionId }),
            } : null}
          />
        )}
      </div>

      {exportOpen && <ExportDialog analysis={analysis} notes={notes} onClose={() => setExportOpen(false)} />}
      {scopeReview && (
        <ScopeTimeMachine analysisId={id} projectName={analysis.project_name} canSubmit={!isDemo} initialSubmissionId={scopeReview.submissionId}
          onClose={() => setScopeReview(null)} onOpenVerification={verificationAvailable ? () => {
            setScopeReview(null)
            requestAnimationFrame(() => goToReviewSection('deliverables', 'acceptance-criteria'))
          } : undefined} />
      )}
    </div>
  )
}

function OpenBrief({ id }) {
  const load = useCallback(signal => getAnalysis(id, signal), [id])
  const { data, loading, error, retry } = useResource(load)
  if (loading) return <div className="workspace-grid workspace-loading">
    <div className="panel"><ProjectListSkeleton label="Loading original request…" /></div>
    <div className="panel"><ProjectListSkeleton label="Loading brief review…" /></div>
  </div>
  if (error) {
    return (
      <div className="page-stack">
        <Link className="back-link" to="/library"><ArrowLeft size={15} />Brief library</Link>
        <ErrorMessage message={error} retry={retry} />
      </div>
    )
  }
  return <ReviewWorkspace initial={data} />
}

export default function Workspace({ forcedId = null }) {
  const { analysisId } = useParams()
  const targetId = forcedId || analysisId
  return <OpenBrief key={targetId} id={targetId} />
}
