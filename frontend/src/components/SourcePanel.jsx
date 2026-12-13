import { useEffect, useRef } from 'react'
import { AlignLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Link2, Quote } from 'lucide-react'
import PixelHeading from './PixelHeading'

export default function SourcePanel({ source, range, hint, index, total, onStep, expanded, onToggle }) {
  const body = useRef(null)
  const mark = useRef(null)
  const start = range?.[0]
  const end = range?.[1]

  useEffect(() => {
    if (!mark.current || !body.current) return
    const target = mark.current.getBoundingClientRect()
    const box = body.current.getBoundingClientRect()
    if (target.top < box.top || target.bottom > box.bottom) {
      body.current.scrollTop += target.top - box.top - 20
    }
  }, [start, end, expanded])

  return (
    <aside className="panel source-panel" data-expanded={expanded} id="source-panel" aria-labelledby="source-title" tabIndex={-1}>
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><AlignLeft size={18} /></span>
          <h2 id="source-title"><PixelHeading>Original request</PixelHeading></h2>
        </div>
        <button type="button" className="text-button source-disclosure" aria-expanded={expanded} aria-controls="full-source" onClick={onToggle}>
          {expanded ? <>Collapse <ChevronUp size={15} /></> : <>Read full text <ChevronDown size={15} /></>}
        </button>
      </div>
      {!expanded && (
        <div className="source-preview">
          {range ? <><Quote size={14} /><span><mark>{source.slice(start, end)}</mark></span></> : <span>{hint}</span>}
        </div>
      )}
      <div className="source-full" id="full-source">
        <div className="source-body" ref={body}>
          {range ? <>{source.slice(0, start)}<mark ref={mark}>{source.slice(start, end)}</mark>{source.slice(end)}</> : source || 'No source message supplied.'}
        </div>
        <div className={'source-hint ' + (range ? 'linked' : '')}><Link2 size={15} /><span>{hint}</span></div>
      </div>
      {total > 0 && (
        <div className="source-navigation">
          <span>{index < 0 ? `${total} requirements` : `Requirement ${index + 1} of ${total}`}</span>
          <div className="flex gap-2">
            <button type="button" className="square-button" disabled={index <= 0} aria-label="Previous requirement" onClick={() => onStep(-1)}>
              <ChevronLeft size={17} />
            </button>
            <button type="button" className="square-button" disabled={index >= total - 1} aria-label="Next requirement" onClick={() => onStep(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      )}
    </aside>
  )
}
