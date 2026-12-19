import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, Download, FileDown, FileText, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useResource } from '../hooks/useResource'
import { exportAnalysis, savePdf } from '../services/api'
import { markdownFilename, pdfFilename } from '../utils/review'
import { ErrorMessage, Loading } from './States'
import StateIcon from './StateIcon'

export default function ExportDialog({ analysis, notes, onClose }) {
  const { isAuthenticated, mockMode } = useAuth()
  const { pathname, search } = useLocation()
  const dialog = useRef(null)
  const preview = useRef(null)
  const [notice, setNotice] = useState('')
  const [copyError, setCopyError] = useState('')
  const [pdfBusy, setPdfBusy] = useState(false)

  const load = useCallback(signal => exportAnalysis(analysis, notes, signal), [analysis, notes])
  const { data: markdown, loading, error, retry } = useResource(load)

  useEffect(() => {
    const node = dialog.current
    const trigger = document.activeElement
    node.showModal()
    return () => {
      node.close()
      trigger?.focus()
    }
  }, [])

  async function pdf() {
    setPdfBusy(true)
    setNotice('Preparing PDF…')
    setCopyError('')
    try {
      await savePdf(analysis)
      setNotice('PDF downloaded.')
    } catch (err) {
      setCopyError(err.message)
      setNotice('')
    } finally {
      setPdfBusy(false)
    }
  }

  async function copy() {
    setCopyError('')
    setNotice('')
    try {
      await navigator.clipboard.writeText(markdown)
    } catch {
      preview.current?.focus()
      preview.current?.select()
      let copied = false
      try { copied = document.execCommand('copy') } catch { /* manual copy fallback */ }
      if (!copied) {
        setCopyError('Copy the selected Markdown using your device’s copy command.')
        return
      }
    }
    setNotice('Markdown copied.')
  }

  function downloadMd() {
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = markdownFilename(analysis.project_name)
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice('Markdown downloaded.')
  }

  return (
    <dialog
      ref={dialog}
      className="export-dialog"
      aria-labelledby="export-title"
      onCancel={event => { event.preventDefault(); onClose() }}
    >
      <div className="panel-heading">
        <div className="icon-heading">
          <span className="icon-tile"><FileDown size={18} /></span>
          <h2 id="export-title">Export brief</h2>
        </div>
        <button type="button" className="square-button quiet" aria-label="Close export" onClick={onClose}>
          <X size={19} />
        </button>
      </div>

      <div className="export-body">
        <section className="export-primary-card">
          <div className="export-primary-info">
            <div className="export-primary-head">
              <FileText size={18} />
              <h3>PDF Document</h3>
              <span className="count">{pdfFilename(analysis.project_name)}</span>
            </div>
            <p>
              Print-ready brief containing executive summary, objectives, approved requirements, scope &amp; exclusions, resolved and unresolved clarifications, budget &amp; timeline, categorised deliverables, and source evidence.
            </p>
          </div>
          {isAuthenticated || mockMode ? <button type="button" className="button primary" disabled={pdfBusy}
            data-progress aria-busy={pdfBusy} onClick={pdf}>
            <Download size={16} />{pdfBusy ? 'Generating PDF…' : 'Download PDF'}
          </button> : <Link className="button primary" to={`/login?next=${encodeURIComponent(pathname + search)}`}>
            Sign in to download PDF
          </Link>}
        </section>

        <section className="export-secondary-card">
          <div className="export-secondary-head">
            <div>
              <h3>Markdown (optional)</h3>
              <p className="small-text">Plain-text brief for docs, wikis, or issue trackers.</p>
            </div>
            <div className="inline-actions">
              <button type="button" className="button secondary small" disabled={!markdown} onClick={copy}>
                <StateIcon active={notice === 'Markdown copied.'} inactive={Copy} selected={Check} size={14} />Copy Markdown
              </button>
              <button type="button" className="button secondary small" disabled={!markdown} onClick={downloadMd}>
                <Download size={14} />Download .md
              </button>
            </div>
          </div>
          {loading && <Loading>Preparing Markdown…</Loading>}
          {error && <ErrorMessage message={error} retry={retry} />}
          {markdown && (
            <>
              <label className="sr-only" htmlFor="markdown-preview">Markdown preview</label>
              <textarea
                className="markdown-preview"
                id="markdown-preview"
                ref={preview}
                readOnly
                value={markdown}
                spellCheck={false}
              />
            </>
          )}
        </section>

        {copyError && <ErrorMessage message={copyError} />}
      </div>

      <div className="export-actions">
        <span className="small-text" role="status">
          <span key={notice} className={notice && !pdfBusy ? 'motion-confirm confirmation-text' : undefined}>{notice}</span>
        </span>
        <button type="button" className="button secondary" onClick={onClose}>Done</button>
      </div>
    </dialog>
  )
}
