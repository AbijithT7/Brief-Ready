import { useCallback, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, FileDown, FlaskConical, Highlighter, History, Layers3, ListChecks, MessagesSquare } from 'lucide-react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import DeliverablesPanel from '../components/DeliverablesPanel'
import ExportDialog from '../components/ExportDialog'
import PixelHeading from '../components/PixelHeading'
import QuestionsPanel from '../components/QuestionsPanel'
import RequirementsPanel from '../components/RequirementsPanel'
import ScopeTimeMachine from '../components/ScopeTimeMachine'
import SourcePanel from '../components/SourcePanel'
import { ErrorMessage, Loading } from '../components/States'
import VagueTermsPanel from '../components/VagueTermsPanel'
import { EXAMPLE_ID } from '../data/example'
import { useResource } from '../hooks/useResource'
import { generateDeliverables, getAnalysis, mockMode, updateProject, updateRecord } from '../services/api'
import { checklistItems, classifications, evidenceRange, vagueRange } from '../utils/review'

const sections = [
  ['requirements', 'Requirements', Layers3],
  ['terms', 'Vague terms', Highlighter],
  ['questions', 'Questions', MessagesSquare],
  ['deliverables', 'Deliverables', ListChecks],
]

function revealItem(id) {
  requestAnimationFrame(() => document.getElementById('item-' + id)?.scrollIntoView({ block: 'nearest' }))
}

function ReviewWorkspace({ initial }) {
  const { isDemo } = useAuth()
  const { state } = useLocation()
  const backToWorkspace = state?.from === '/workspace'
  const [analysis, setAnalysis] = useState(initial.analysis)
  const [notes, setNotes] = useState(initial.notes)
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(initial.analysis.items[0]?.id)
  const [termIndex, setTermIndex] = useState(0)
  const [sourceExpanded, setSourceExpanded] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [scopeReview, setScopeReview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const saving = useRef(false)
  const [params, setParams] = useSearchParams()

  const view = sections.find(([id]) => id === params.get('view'))?.[0] ?? 'requirements'
  const id = analysis.analysis_id
  const filtered = Object.keys(classifications)
    .filter(key => filter === 'all' || filter === key)
    .flatMap(key => analysis.items.filter(item => item.status === key))
  const selected = filtered.find(item => item.id === selectedId)
  const term = analysis.vague_terms[termIndex]
  const index = selected ? filtered.indexOf(selected) : -1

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

  function changeView(next) {
    setParams(current => {
      const updated = new URLSearchParams(current)
      if (next === 'requirements') updated.delete('view')
      else updated.set('view', next)
      return updated
    }, { preventScrollReset: true, state })
  }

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
    revealItem(itemId)
  }

  async function refreshBrief() {
    const fresh = await getAnalysis(id)
    setAnalysis(fresh.analysis)
    setNotes(prev => ({ ...prev, tasks: fresh.analysis.checklist ?? prev.tasks }))
  }

  async function save(collection, record, patch) {
    if (saving.current) return null
    saving.current = true
    setBusy(true)
    setError('')
    try {
      const updated = await updateRecord(id, collection, record, patch)
      await refreshBrief()
      if (patch.description !== undefined) {
        setNotes(current => ({
          ...current,
          originals: { ...current.originals, [record.id]: current.originals[record.id] ?? record.original_description ?? record.description },
        }))
      }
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
    <div className="workspace">
      <Link to={backToWorkspace ? '/workspace' : '/library'} className="back-link">
        <ArrowLeft size={15} />{backToWorkspace ? 'Back to workspace' : 'Brief library'}
      </Link>
      <div className="page-title-row workspace-heading">
        <div>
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
                : `${analysis.items.filter(item => item.user_status !== 'pending').length} of ${analysis.items.length} requirements reviewed`}
            </span>
          </div>
        </div>
        <div className="inline-actions">
          {!mockMode && analysis.analysis_id !== EXAMPLE_ID && (
            <button type="button" className="button secondary" disabled={busy} onClick={() => setScopeReview({})}>
              <History size={16} />Scope Time Machine
            </button>
          )}
          <button type="button" className="button primary" disabled={busy} onClick={() => setExportOpen(true)}>
            <FileDown size={16} />Export brief
          </button>
        </div>
      </div>

      <nav className="section-nav" aria-label="Brief sections">
        {sections.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            aria-current={key === view ? 'page' : undefined}
            onClick={() => changeView(key)}
          >
            <Icon size={16} />{label}<span>{counts[key]}</span>
          </button>
        ))}
      </nav>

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
              setSelectedId(analysis.items.find(item => value === 'all' || item.status === value)?.id)
            }}
            selectedId={selected?.id}
            onSelect={itemId => setSelectedId(current => current === itemId ? null : itemId)}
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
            selected={termIndex}
            onSelect={next => setTermIndex(current => current === next ? -1 : next)}
            linked={Boolean(range)}
            showEvidence={revealSource}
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
            verification={!mockMode && !isDemo && id !== EXAMPLE_ID ? {
              scopeOpen: Boolean(scopeReview), openScope: submissionId => setScopeReview({ submissionId }),
            } : null}
          />
        )}
      </div>

      {exportOpen && <ExportDialog analysis={analysis} notes={notes} onClose={() => setExportOpen(false)} />}
      {scopeReview && (
        <ScopeTimeMachine analysisId={id} projectName={analysis.project_name} canSubmit={!isDemo} initialSubmissionId={scopeReview.submissionId}
          onClose={() => setScopeReview(null)} />
      )}
    </div>
  )
}

function OpenBrief({ id }) {
  const load = useCallback(signal => getAnalysis(id, signal), [id])
  const { data, loading, error, retry } = useResource(load)
  if (loading) return <div className="panel"><Loading /></div>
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
