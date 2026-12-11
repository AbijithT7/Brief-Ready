import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, Download, FileDown, X } from 'lucide-react'
import { useResource } from '../hooks/useResource'
import { exportAnalysis } from '../services/api'
import { markdownFilename } from '../utils/review'
import { ErrorMessage, Loading } from './States'

export default function ExportDialog({ analysis, notes, onClose }) {
  const dialog = useRef(null)
  const preview = useRef(null)
  const [notice, setNotice] = useState('')
  const [copyError, setCopyError] = useState('')
  const load = useCallback(signal => exportAnalysis(analysis, notes, signal), [analysis, notes])
  const { data: markdown, loading, error, retry } = useResource(load)
  useEffect(() => {
    const node = dialog.current
    const trigger = document.activeElement
    node.showModal()
    return () => { node.close(); trigger?.focus() }
  }, [])
  async function copy() {
    setCopyError('')
    setNotice('')
    try {
      await navigator.clipboard.writeText(markdown)
    } catch {
      preview.current?.focus()
      preview.current?.select()
      let copied = false
      try { copied = document.execCommand('copy') } catch { /* The selected preview also supports manual copying. */ }
      if (!copied) {
        setCopyError('Copy the selected Markdown using your device’s copy command.')
        return
      }
    }
    setNotice('Markdown copied.')
  }
  function download() {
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
  return <dialog ref={dialog} className="export-dialog" aria-labelledby="export-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="panel-heading"><div className="icon-heading"><span className="icon-tile blue"><FileDown size={20} /></span><h2 id="export-title">Export brief</h2></div>
      <button className="square-button quiet" aria-label="Close export" onClick={onClose}><X size={19} /></button></div>
    <div className="export-body">
      <p>{analysis.demo_kind
        ? 'The brief includes accepted requirements and questions, vague terms, and accepted or manually added deliverables.'
        : 'Download the Markdown from the analysis service with your local checklist progress.'}</p>
      {loading && <Loading>Preparing Markdown…</Loading>}
      {error && <ErrorMessage message={error} retry={retry} />}
      {markdown && <><label className="sr-only" htmlFor="markdown-preview">Markdown preview</label>
        <textarea className="markdown-preview" id="markdown-preview" ref={preview} readOnly value={markdown} spellCheck={false} /></>}
      {copyError && <ErrorMessage message={copyError} />}
    </div>
    <div className="export-actions"><span className="small-text" role="status">{notice}</span>
      <button className="button secondary" disabled={!markdown} onClick={copy}>{notice === 'Markdown copied.' ? <Check size={15} /> : <Copy size={15} />}Copy Markdown</button>
      <button className="button primary" disabled={!markdown} onClick={download}><Download size={16} />Download .md</button>
    </div>
  </dialog>
}
