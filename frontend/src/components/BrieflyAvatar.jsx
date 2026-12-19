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
  welcome: 'Abira waving hello',
  speaking: 'Abira smiling and explaining',
  thinking: 'Abira thinking through a question',
  analysing: 'Abira analysing project requirements on a laptop',
  success: 'Abira celebrating a clear result',
  confused: 'Abira looking puzzled',
  idle: 'Abira resting peacefully',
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
  tourGuide = false,
  greeting = false,
}) {
  const safeMood = BRIEFLY_POSES[mood] ? mood : 'welcome'

  return (
    <span
      className={`briefly-avatar briefly-mood-${safeMood}${glow ? ' has-glow' : ''}${tourGuide ? ' is-tour-guide' : ''}${greeting ? ' is-greeting' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--briefly-size': `${size}px` }}
      aria-hidden={decorative || undefined}
      data-mood={safeMood}
      data-greeting={greeting || tourGuide ? 'true' : undefined}
    >
      <img
        className="briefly-avatar-fallback"
        src={BRIEFLY_POSES[safeMood]}
        alt={decorative ? '' : BRIEFLY_MOOD_ALT[safeMood]}
        draggable={false}
        width={size}
        height={size}
      />
    </span>
  )
}
