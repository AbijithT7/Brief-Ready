export default function ReviewProgress({ reviewed, total }) {
  if (!total) return null
  return (
    <div className="dashboard-row-progress">
      <span className="dashboard-row-bar" role="progressbar" aria-label="Requirement review"
        aria-valuemin={0} aria-valuemax={total} aria-valuenow={reviewed}>
        <span style={{ width: `${(reviewed / total) * 100}%` }} />
      </span>
      <span className="dashboard-row-fraction">{reviewed}/{total} reviewed</span>
    </div>
  )
}
