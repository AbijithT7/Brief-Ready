import { Sparkles } from 'lucide-react'
import { useBriefly } from '../context/BrieflyContext'
import BrieflyAvatar from './BrieflyAvatar'

export default function BrieflyCallout({
  mood,
  title = 'Briefly',
  body,
  actionLabel = 'Ask Briefly',
  onAction,
  compact = false,
}) {
  const { openAssistant, mood: liveMood } = useBriefly()
  const activeMood = mood || liveMood || 'welcome'

  function handleClick() {
    if (onAction) onAction()
    else openAssistant()
  }

  return (
    <div className={`briefly-callout${compact ? ' is-compact' : ''}`}>
      <div className="briefly-callout-mascot">
        <BrieflyAvatar mood={activeMood} size={compact ? 48 : 58} glow decorative />
      </div>
      <div className="briefly-callout-copy">
        <strong>{title}</strong>
        <p>{body}</p>
      </div>
      {actionLabel && (
        <button type="button" className="button secondary small briefly-callout-btn" onClick={handleClick}>
          <Sparkles size={14} />
          {actionLabel}
        </button>
      )}
    </div>
  )
}
