import pixelLogo from '../assets/briefready-pixel-logo.png'

/** Shared, transparent pixel logo used by the landing page and application shell. */
export function BriefMark({ className = '' }) {
  return <img className={className} src={pixelLogo} alt="BriefReady" />
}

export default function BrandLogo({ compact = false, className = '' }) {
  return (
    <span className={['brand-lockup', compact && 'compact', className].filter(Boolean).join(' ')}>
      <img className="brand-logo-image" src={pixelLogo} alt="BriefReady" />
    </span>
  )
}
