import { ArrowRight, BookOpen, FileText, FlaskConical, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorMessage, Loading } from '../components/States'
import { EXAMPLE_ID } from '../data/example'
import { useResource } from '../hooks/useResource'
import { listAnalyses, mockMode } from '../services/api'

export default function Library() {
  const { data, loading, error, retry } = useResource(listAnalyses)
  return <div className="page-stack">
    <div className="page-title-row">
      <div><h1>Brief library</h1><p>{mockMode ? 'Reopen the briefs saved in this browser.' : 'Reopen a project to continue your review.'}</p></div>
      <Link to="/" className="button primary"><Plus size={16} />New brief</Link>
    </div>
    <section className="panel library-panel">
      <div className="panel-heading"><div className="icon-heading"><span className="icon-tile blue"><BookOpen size={20} /></span><h2>Saved briefs</h2></div>{data && <span className="count">{data.length}</span>}</div>
      {loading && <Loading>Loading briefs…</Loading>}
      {error && <div className="panel-padding"><ErrorMessage message={error} retry={retry} /></div>}
      {data?.length === 0 && <EmptyState title="Your library is empty">Create a brief from the intake form, or explore the example below.</EmptyState>}
      {data?.map(brief => <Link className="library-row" key={brief.analysis_id} to={`/analyses/${brief.analysis_id}`}>
        <span className="icon-tile slate"><FileText size={19} /></span>
        <div className="min-w-0 flex-1"><h3>{brief.project_name}</h3><p>{brief.demo_kind === 'draft' ? 'Unanalysed draft' : brief.demo_kind === 'example' ? 'Example data' : 'Project brief'}
          {brief.created_at && <> · {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(brief.created_at))}</>}</p></div>
        <ArrowRight size={17} />
      </Link>)}
    </section>
    <Link className="library-example" to={`/analyses/${EXAMPLE_ID}`}>
      <span className="icon-tile purple"><FlaskConical size={20} /></span>
      <div className="min-w-0 flex-1"><h3>Explore an example brief</h3><p>Review a prepared website request using sample data.</p></div>
      <ArrowRight size={18} />
    </Link>
  </div>
}
