import { ArrowRight, ArrowUpRight, FolderKanban, PenLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import PixelHeading from '../components/PixelHeading'
import { EmptyState, ErrorMessage, Loading } from '../components/States'
import { EXAMPLE_ID } from '../data/example'
import { useResource } from '../hooks/useResource'
import { listAnalyses } from '../services/api'

const formatDate = value => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Unknown date'

export default function WorkspaceHub() {
  const { data, loading, error, retry } = useResource(listAnalyses)
  const briefs = [...(data || [])].sort((a, b) =>
    (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '')
  )

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div>
          <h1><PixelHeading>Workspace</PixelHeading></h1>
          <p>Choose a saved brief to review requirements, resolve open questions, or export a PDF.</p>
        </div>
        <div className="inline-actions">
          <Link to="/library" className="button secondary">Manage library</Link>
          <Link to="/new" className="button primary"><PenLine size={15} />New brief</Link>
        </div>
      </div>

      {error && <ErrorMessage message={error} retry={retry} />}

      <section className="panel">
        {loading ? (
          <Loading>Loading saved workspaces…</Loading>
        ) : briefs.length ? (
          <div className="workspace-list">
            {briefs.map((brief, idx) => {
              const items = brief.items || []
              const reviewed = items.filter(i => i.user_status !== 'pending').length
              const openQuestions = (brief.questions || []).filter(q => q.resolution !== 'resolved').length
              const deliverables = (brief.checklist || []).length
              return (
                <article className="library-row" key={brief.analysis_id}>
                  <div className="flex-1 min-w-0">
                    <div className="workspace-row-head">
                      <h2><Link to={`/analyses/${brief.analysis_id}`}>{brief.project_name}</Link></h2>
                      {idx === 0 && <span className="count">Latest</span>}
                    </div>
                    <p>
                      Updated {formatDate(brief.updated_at || brief.created_at)} · {reviewed}/{items.length} requirements reviewed · {openQuestions} open question(s) · {deliverables} deliverable(s)
                    </p>
                  </div>
                  <div className="inline-actions">
                    <Link
                      className={idx === 0 ? 'button primary small' : 'button secondary small'}
                      to={`/analyses/${brief.analysis_id}`}
                    >
                      Open workspace<ArrowRight size={14} />
                    </Link>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={FolderKanban}
            title="No saved briefs in your workspace yet"
            action={
              <div className="inline-actions">
                <Link to="/new" className="button primary">Start with a message</Link>
                <Link to={`/analyses/${EXAMPLE_ID}`} className="button secondary">See an example brief</Link>
              </div>
            }
          >
            Start with a client message to generate your first project brief, or inspect the interactive example.
          </EmptyState>
        )}
      </section>

      <Link className="library-example" to={`/analyses/${EXAMPLE_ID}`}>
        <span>See an example brief (opens without creating a saved project)</span>
        <ArrowUpRight size={16} />
      </Link>
    </div>
  )
}
