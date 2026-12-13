import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import BriefComposer from '../components/BriefComposer'
import PixelHeading from '../components/PixelHeading'
import { EXAMPLE_ID } from '../data/example'

export default function NewBrief({ draft, setDraft }) {
  return (
    <div className="page-stack narrow-stack">
      <Link to="/" className="back-link"><ArrowLeft size={15} />Back to overview</Link>
      <div className="page-title-row">
        <div>
          <h1><PixelHeading>Start with a message</PixelHeading></h1>
          <p>Paste your client’s email, chat log, or project notes to extract requirements and clarifications.</p>
        </div>
        <Link to={`/analyses/${EXAMPLE_ID}`} className="button secondary">
          See an example brief<ArrowUpRight size={15} />
        </Link>
      </div>
      <BriefComposer draft={draft} setDraft={setDraft} autoFocusField />
    </div>
  )
}
