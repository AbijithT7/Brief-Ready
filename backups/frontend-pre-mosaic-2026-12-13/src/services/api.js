import { EXAMPLE_ID, isExampleSource, makeExample } from '../data/example'
import { newId } from '../utils/id'
import { checklistMarkdown, demoMarkdown } from '../utils/review'
import { changeNotes, mockPrefix, readNotes, readStored, writeStored } from './storage'

export const mockMode = import.meta.env.VITE_DATA_MODE !== 'api'
const baseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')
const isMock = id => mockMode || id === EXAMPLE_ID
const scope = id => isMock(id) ? 'mock' : baseUrl
const pathId = encodeURIComponent
let submittedAnalysis = null

async function request(path, { method = 'GET', body, signal, markdown = false } = {}) {
  let response
  try {
    response = await fetch(baseUrl + path, {
      method, signal,
      headers: { Accept: markdown ? 'text/markdown, text/plain, application/json' : 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Could not reach the analysis service. Check your connection and try again.')
  }
  const text = await response.text()
  const isJson = response.headers.get('content-type')?.includes('json')
  let data = text
  if (text && isJson) {
    try { data = JSON.parse(text) } catch { throw new Error('The analysis service returned an unreadable response.') }
  }
  if (!response.ok) {
    const detail = Array.isArray(data?.detail) ? data.detail.map(entry => entry.msg).join(' ') : data?.detail
    throw new Error(typeof detail === 'string' ? detail : `The analysis service returned an error (${response.status}). Please try again.`)
  }
  return data
}

function getMock(id) {
  const record = readStored(mockPrefix + id)
  if (record) return record
  if (id === EXAMPLE_ID) return makeExample()
  throw new Error('This brief could not be found in this browser.')
}

export async function createAnalysis({ project_name, source_text }, signal) {
  if (!mockMode) {
    const data = await request('/api/analyse', { method: 'POST', body: { project_name, source_text }, signal })
    if (!data?.analysis_id) throw new Error('The analysis service did not return a brief ID.')
    // POST already contains the review data. Hand it to the next view in memory.
    submittedAnalysis = { ...data, source_text }
    return data.analysis_id
  }
  const id = newId()
  const data = isExampleSource(source_text) ? makeExample(id, project_name, source_text) : {
    analysis_id: id, project_name, source_text, demo_kind: 'draft', items: [], vague_terms: [], questions: [],
  }
  writeStored(mockPrefix + id, { ...data, created_at: new Date().toISOString() })
  return id
}

export async function listAnalyses(signal) {
  if (!mockMode) {
    const data = await request('/api/analyses', { signal })
    const rows = Array.isArray(data) ? data : data?.analyses
    if (!Array.isArray(rows)) throw new Error('The analysis service returned an unreadable brief list.')
    return rows
  }
  return Object.keys(localStorage).filter(key => key.startsWith(mockPrefix) && key !== mockPrefix + EXAMPLE_ID)
    .map(readStored).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function getAnalysis(id, signal) {
  let analysis
  if (isMock(id)) analysis = getMock(id)
  else if (submittedAnalysis?.analysis_id === id) {
    analysis = submittedAnalysis
    submittedAnalysis = null
  } else analysis = await request(`/api/analyses/${pathId(id)}`, { signal })
  if (!analysis?.analysis_id || typeof analysis.source_text !== 'string' ||
      !['items', 'vague_terms', 'questions'].every(key => Array.isArray(analysis[key]))) {
    throw new Error('The analysis service returned an incomplete brief.')
  }
  return { analysis, notes: readNotes(scope(id), id) }
}

export function updateNotes(id, transform) {
  return changeNotes(scope(id), id, transform)
}

export async function updateRecord(id, collection, record, patch) {
  // The API allows edits but its item response does not require an original-description field.
  if (collection === 'items' && patch.description !== undefined) {
    updateNotes(id, notes => ({
      ...notes,
      originals: { ...notes.originals, [record.id]: notes.originals[record.id] ?? record.original_description ?? record.description },
    }))
  }
  if (isMock(id)) {
    const analysis = getMock(id)
    const updated = { ...analysis[collection].find(entry => entry.id === record.id), ...patch }
    const rows = analysis[collection].map(entry => entry.id === record.id ? updated : entry)
    writeStored(mockPrefix + id, { ...analysis, [collection]: rows })
    return updated
  }
  const result = await request(`/api/${collection}/${pathId(record.id)}`, { method: 'PATCH', body: patch })
  return { ...record, ...patch, ...(result?.id === record.id ? result : {}) }
}

export async function exportAnalysis(analysis, notes, signal) {
  if (isMock(analysis.analysis_id)) return demoMarkdown(analysis, notes)
  const data = await request(`/api/analyses/${pathId(analysis.analysis_id)}/export`, { signal, markdown: true })
  const markdown = typeof data === 'string' ? data : data?.markdown
  if (!markdown?.trim()) throw new Error('The analysis service returned an empty export.')
  // Checklist completion and manual items are browser-owned under the current contract.
  const hasChecklist = /^## Deliverables checklist[ \t]*\r?$/im.test(markdown)
  if (hasChecklist && !notes.manual.length && !Object.keys(notes.completed).length) return markdown
  const heading = hasChecklist ? 'Checklist progress in this browser' : 'Deliverables checklist'
  return markdown.trimEnd() + '\n\n' + checklistMarkdown(analysis, notes, heading) + '\n'
}
