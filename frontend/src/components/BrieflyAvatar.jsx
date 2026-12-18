import analysingPose from '../assets/briefly/analysing.png'
import confusedPose from '../assets/briefly/confused.png'
import idlePose from '../assets/briefly/idle.png'
import speakingPose from '../assets/briefly/speaking.png'
import successPose from '../assets/briefly/success.png'
import thinkingPose from '../assets/briefly/thinking.png'
import welcomePose from '../assets/briefly/welcome.png'

export const BRIEFLY_POSES = {
  welcome: welcomePose,
  speaking: speakingPose,
  thinking: thinkingPose,
  analysing: analysingPose,
  success: successPose,
  idle: idlePose,
  confused: confusedPose,
}

export const BRIEFLY_MOOD_LABELS = {
  welcome: 'Ready to help',
  speaking: 'Sharing insights',
  thinking: 'Thinking…',
  analysing: 'Analysing brief…',
  success: 'Looking sharp!',
  confused: 'Needs a closer look',
  idle: 'Resting nearby',
}

export const BRIEFLY_MOOD_ALT = {
  welcome: 'Briefly waving hello',
  speaking: 'Briefly smiling and explaining',
  thinking: 'Briefly thinking through a question',
  analysing: 'Briefly analysing project requirements on a laptop',
  success: 'Briefly celebrating a clear result',
  confused: 'Briefly looking puzzled',
  idle: 'Briefly resting peacefully',
}

let preloaded = false
export function preloadBrieflyPoses() {
  if (preloaded || typeof Image === 'undefined') return
  preloaded = true
  Object.values(BRIEFLY_POSES).forEach(src => {
    const img = new Image()
    img.src = src
  })
}

export default function BrieflyAvatar({
  mood = 'welcome',
  size = 44,
  className = '',
  decorative = false,
  glow = false,
}) {
  const safeMood = BRIEFLY_POSES[mood] ? mood : 'welcome'
  return (
    <span
      className={`briefly-avatar briefly-mood-${safeMood}${glow ? ' has-glow' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--briefly-size': `${size}px` }}
      aria-hidden={decorative || undefined}
    >
      <img
        src={BRIEFLY_POSES[safeMood]}
        alt={decorative ? '' : BRIEFLY_MOOD_ALT[safeMood]}
        draggable={false}
        width={size}
        height={size}
      />
    </span>
  )
}
