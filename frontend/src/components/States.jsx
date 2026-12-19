import { CircleAlert, FolderOpen, LoaderCircle } from 'lucide-react'

export function EmptyState({ icon: Icon = FolderOpen, title, children, action }) {
  return <div className="empty-state">
    <span className="empty-icon"><Icon size={24} /></span>
    <h3>{title}</h3>
    {children && <p>{children}</p>}
    {action}
  </div>
}

export function Loading({ children = 'Loading brief…' }) {
  return <div className="loading-state" role="status"><LoaderCircle className="spin" size={19} />{children}</div>
}

export function ProjectListSkeleton({ label }) {
  return (
    <div className="dashboard-skeleton" role="status">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map(row => (
        <div key={row} className="dashboard-skeleton-row" aria-hidden="true">
          <div className="skeleton-main">
            <span className="skeleton-line skeleton-title" />
            <span className="skeleton-line skeleton-meta" />
          </div>
          <span className="skeleton-pill" />
        </div>
      ))}
    </div>
  )
}

export function ErrorMessage({ message, retry }) {
  return <div className="error-message" role="alert">
    <CircleAlert size={17} /><span>{message}</span>
    {retry && <button type="button" className="text-button" onClick={retry}>Try again</button>}
  </div>
}
