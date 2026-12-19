export default function StateIcon({ active, inactive: Inactive, selected: Selected, size = 16 }) {
  return (
    <span className="state-icon" data-active={active} aria-hidden="true" style={{ '--state-icon-size': `${size}px` }}>
      <Inactive size={size} />
      <Selected size={size} />
    </span>
  )
}
