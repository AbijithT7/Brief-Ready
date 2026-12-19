import { useEffect } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import BriefComposer from '../components/BriefComposer'
import BrieflyCallout from '../components/BrieflyCallout'
import PixelHeading from '../components/PixelHeading'
import { EXAMPLE_ID } from '../data/example'
import { useBriefly } from '../context/BrieflyContext'

export default function NewBrief({ draft, setDraft }) {
  const { isDemo } = useAuth()
  const { setPageContext, clearPageContext } = useBriefly()
  useEffect(() => {
    setPageContext({ page: 'new', draft, analysis: null, activeSection: '', jumpHandlers: null })
    return () => clearPageContext('new')
  }, [draft, setPageContext, clearPageContext])
  return (
    <div className="page-stack narrow-stack">
      <Link to="/workspace" className="back-link"><ArrowLeft size={15} />Back to workspace</Link>
      <div className="page-title-row">
        <div>
          <h1><PixelHeading>Start with a message</PixelHeading></h1>
          <p>Paste your client’s email, chat log, or project notes to extract requirements and clarifications.</p>
        </div>
        <Link to={`/analyses/${EXAMPLE_ID}`} className="button secondary">
          See an example brief<ArrowUpRight size={15} />
        </Link>
      </div>
      {isDemo ? (
        <section className="panel demo-limits-panel" aria-labelledby="demo-limits-title">
          <h2 id="demo-limits-title">Demo account</h2>
          <p>
            Demo accounts can explore the sample projects in your workspace. Sign out to create a personal
            account and analyse new client messages.
          </p>
          <div className="inline-actions">
            <Link to="/workspace" className="button primary">Explore demo workspace</Link>
            <Link to="/library" className="button secondary">Open sample library</Link>
          </div>
        </section>
      ) : (
        <>
          <BriefComposer draft={draft} setDraft={setDraft} autoFocusField />
          <BrieflyCallout compact mood="speaking" title="Check your message with Abira"
            body="Ask what details might be missing before you analyse the request." />
        </>
      )}
    </div>
  )
}
