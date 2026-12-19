import { EXAMPLE_ID, isExampleSource, makeExample } from '../data/example'
import { newId } from '../utils/id'
import { checklistMarkdown, demoMarkdown, generateLocalDeliverables, isAmbiguousAnswer, pdfFilename } from '../utils/review'
import { changeNotes, mockPrefix, readNotes, readStored, writeStored } from './storage'
import { clearAuth, getStoredOwner, getStoredToken, notifySessionChanged } from './session'

export const mockMode = import.meta.env.VITE_DATA_MODE === 'mock'
export const baseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')
const isMock = id => mockMode || id === EXAMPLE_ID
const exampleKey = id => mockPrefix + (getStoredOwner() || "public") + "." + id
const recordKey = id => id === EXAMPLE_ID && !mockMode ? exampleKey(id) : mockPrefix + id
const scope = id => mockMode ? "mock" : isMock(id) ? recordKey(id) : baseUrl
const pathId = encodeURIComponent
let submittedAnalysis = null

export async function apiFetch(path, options = {}) {
  const publicAuth = ['/api/auth/login', '/api/auth/register', '/api/auth/demo'].includes(path)
  const token = publicAuth ? '' : getStoredToken()
  const response = await fetch(baseUrl + path, { ...options, headers: { ...options.headers, ...(token && { Authorization: "Bearer " + token }) } })
  if (response.status === 401 && token && !path.startsWith('/api/auth/') && clearAuth(token)) {
    notifySessionChanged()
  }
  return response
}

export async function request(path, { method = 'GET', body, file, signal, markdown = false } = {}) {
  let response
  try {
    response = await apiFetch(path, {
      method, signal,
      headers: { Accept: markdown ? 'text/markdown, text/plain, application/json' : 'application/json', ...(file && { 'Content-Type': 'application/octet-stream' }), ...(body && { 'Content-Type': 'application/json' }) },
      body: file || (body ? JSON.stringify(body) : undefined),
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
    const error = new Error(typeof detail === 'string' ? detail : `The analysis service returned an error (${response.status}). Please try again.`)
    error.status = response.status
    throw error
  }
  return data
}

function getMock(id) {
  const record = readStored(recordKey(id))
  if (record) return record
  if (id === EXAMPLE_ID) {
    const example = makeExample()
    example.checklist = generateLocalDeliverables(example)
    return example
  }
  throw new Error('This brief could not be found in this browser.')
}

function listMockStored() {
  return Object.keys(localStorage)
    .filter(key => key.startsWith(mockPrefix) && key !== mockPrefix + EXAMPLE_ID)
    .map(readStored)
    .filter(Boolean)
}

export async function createAnalysis({ project_name, source_text, project_type, analysis_depth, files = [] }, signal, onProgress) {
  const trimmedName = project_name.trim()
  if (!mockMode) {
    const token = getStoredToken()
    const sources = source_text.trim() ? [source_text] : []
    for (const [index, file] of files.entries()) {
      if (token !== getStoredToken()) throw new DOMException('The session changed.', 'AbortError')
      onProgress?.(`Reading attachment ${index + 1} of ${files.length}…`)
      try {
        const { text } = await request(`/api/attachments/extract?filename=${encodeURIComponent(file.name)}`, {
          method: 'POST', file, signal,
        })
        if (typeof text !== 'string' || !text.trim()) throw new Error('No readable text was returned.')
        sources.push(`[Attachment ${index + 1}: ${file.name.replace(/[\r\n]/g, ' ')}]\n${text}`)
      } catch (error) {
        if (error.name === 'AbortError' || error.status === 401) throw error
        const failure = new Error(`${file.name}: ${error.status === 413 ? 'The file exceeds the upload size limit.' : error.message}`)
        failure.status = error.status
        throw failure
      }
    }
    if (token !== getStoredToken()) throw new DOMException('The session changed.', 'AbortError')
    onProgress?.('Analysing request…')
    if (files.length) source_text = sources.join('\n\n')
    const data = await request('/api/analyse', {
      method: 'POST', signal,
      body: {
        project_name: trimmedName, source_text,
        ...(project_type && { project_type }),
        ...(analysis_depth && analysis_depth !== 'quick' && { analysis_depth }),
      },
    })
    if (token !== getStoredToken()) throw new DOMException('The session changed.', 'AbortError')
    if (!data?.analysis_id) throw new Error('The analysis service did not return a brief ID.')
    // POST already contains the review data. Hand it to the next view in memory.
    submittedAnalysis = { token, data: { ...data, source_text } }
    return data.analysis_id
  }
  const duplicate = listMockStored().find(
    entry => entry.project_name?.trim() === trimmedName
      && entry.source_text?.trim() === source_text.trim()
      && (entry.project_type || 'Website') === (project_type || 'Website'),
  )
  if (duplicate) return duplicate.analysis_id
  const id = newId()
  const data = isExampleSource(source_text)
    ? { ...makeExample(id, trimmedName, source_text), project_type: project_type || 'Website' }
    : {
        analysis_id: id, project_name: trimmedName, project_type: project_type || 'Website',
        source_text, demo_kind: 'draft', items: [], vague_terms: [], questions: [], checklist: [],
      }
  data.checklist = generateLocalDeliverables(data)
  const now = new Date().toISOString()
  writeStored(recordKey(id), { ...data, created_at: now, updated_at: now })
  return id
}

export async function listAnalyses(signal) {
  if (!mockMode) {
    const data = await request('/api/analyses?limit=100', { signal })
    const rows = Array.isArray(data) ? data : data?.analyses
    if (!Array.isArray(rows)) throw new Error('The analysis service returned an unreadable brief list.')
    if (rows.length === 100) {
      for (let offset = 100; ; offset += 100) {
        const page = await request(`/api/analyses?limit=100&offset=${offset}`, { signal })
        rows.push(...page)
        if (page.length < 100) break
      }
    }
    return rows
  }
  return listMockStored().sort((a, b) => (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || ''))
}

export async function getAnalysis(id, signal) {
  let analysis
  if (isMock(id)) analysis = getMock(id)
  else if (submittedAnalysis?.token === getStoredToken() && submittedAnalysis.data.analysis_id === id) {
    analysis = submittedAnalysis.data
    submittedAnalysis = null
  } else analysis = await request(`/api/analyses/${pathId(id)}`, { signal })
  if (!analysis?.analysis_id || typeof analysis.source_text !== 'string' ||
      !['items', 'vague_terms', 'questions'].every(key => Array.isArray(analysis[key]))) {
    throw new Error('The analysis service returned an incomplete brief.')
  }
  const legacy = readNotes(scope(id), id)
  const migrationKey = 'briefready.checklist-migrated.' + id
  if (!isMock(id) && !readStored(migrationKey) && legacy.manual.length) {
    const saved = analysis.checklist || []
    const savedIds = new Set(saved.map(task => task.id))
    const manual = legacy.manual.filter(task => !savedIds.has(task.id)).map(task => ({
      ...task,
      category: 'General',
      requirement_ids: [],
      manual: true,
      completed: Boolean(legacy.completed[task.id]),
      status: 'approved',
    }))
    if (manual.length) analysis = await updateProject(id, { checklist: [...saved, ...manual] })
    writeStored(migrationKey, true)
  }
  return { analysis, notes: { ...legacy, tasks: analysis.checklist ?? [] } }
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
    const existing = analysis[collection].find(entry => entry.id === record.id)
    const updated = { ...existing, ...patch }
    if (collection === 'items' && patch.description !== undefined && !existing.original_description) {
      updated.original_description = existing.description
    }
    const rows = analysis[collection].map(entry => entry.id === record.id ? updated : entry)
    const nextState = { ...analysis, [collection]: rows, updated_at: new Date().toISOString() }
    if (collection === 'questions') {
      const prevAnswer = existing.answer || ''
      const prevResolution = existing.resolution || 'open'
      updated.answer = (updated.answer || '').trim()
      if (updated.resolution === 'resolved') {
        if (!updated.answer || !/[a-zA-Z0-9]/.test(updated.answer)) {
          throw new Error('An answer is required to resolve a question')
        }
        if (isAmbiguousAnswer(updated.answer)) {
          updated.resolution = 'open'
        }
      }
      updated.history = [...(record.history || []), { answer: updated.answer, resolution: updated.resolution || 'open', at: new Date().toISOString() }]
      const updatedQuestions = rows
      if (updated.answer !== prevAnswer || (updated.resolution || 'open') !== prevResolution) {
        nextState.items = analysis.items.map(item => {
          if (item.id !== updated.related_item_id || item.user_status === 'rejected') return item
          return { ...item, user_status: 'pending' }
        })
      }
      nextState.questions = updatedQuestions
    }
    nextState.checklist = generateLocalDeliverables(nextState)
    writeStored(recordKey(id), nextState)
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
  // Newer API versions include the persisted checklist; retain local fallback for older servers.
  const hasChecklist = /^## (?:Deliverables(?:[ \t]*\/[^\r\n]*|[ \t]+checklist)|Deliverable checklist)[ \t]*\r?$/im.test(markdown)
  if (hasChecklist) return markdown
  return markdown.trimEnd() + '\n\n' + checklistMarkdown(analysis, notes, 'Deliverables checklist') + '\n'
}

export async function updateProject(id, patch) {
  if (isMock(id)) {
    const current = getMock(id)
    const data = { ...current, ...patch, updated_at: new Date().toISOString() }
    if (patch.checklist && patch.dismissed_deliverables === undefined) {
      const prevNonManual = (current.checklist || []).filter(row => !row.manual)
      const nextIds = new Set(patch.checklist.map(row => row.id))
      const existingDismissed = (current.dismissed_deliverables || []).filter(entry => !nextIds.has(entry.id))
      const knownIds = new Set(existingDismissed.map(entry => entry.id))
      for (const prior of prevNonManual) {
        if (!nextIds.has(prior.id) && !knownIds.has(prior.id)) {
          existingDismissed.push({ id: prior.id, requirement_ids: prior.requirement_ids || [], description: prior.description || '' })
          knownIds.add(prior.id)
        }
      }
      data.dismissed_deliverables = existingDismissed
    }
    writeStored(recordKey(id), data)
    return data
  }
  return request(`/api/analyses/${pathId(id)}`, { method: 'PATCH', body: patch })
}

export async function deleteAnalysis(id) {
  if (isMock(id)) localStorage.removeItem(recordKey(id))
  else await request(`/api/analyses/${pathId(id)}`, { method: 'DELETE' })
}

export async function generateDeliverables(id, { resetDismissed = false } = {}) {
  if (isMock(id)) {
    const current = getMock(id)
    const source = resetDismissed ? { ...current, dismissed_deliverables: [] } : current
    const checklist = generateLocalDeliverables(source)
    return updateProject(id, { checklist, ...(resetDismissed ? { dismissed_deliverables: [] } : {}) })
  }
  return request(`/api/analyses/${pathId(id)}/deliverables`, {
    method: 'POST',
    ...(resetDismissed ? { body: { reset_dismissed: true } } : {}),
  })
}

export async function downloadPdf({ analysis_id: id, project_name: projectName }, scopeVersion) {
  const local = isMock(id) ? getMock(id) : null
  const versionQuery = scopeVersion == null ? '' : `?scope_version=${pathId(scopeVersion)}`
  const path = local ? '/api/example/export.pdf' : `/api/analyses/${pathId(id)}/export.pdf${versionQuery}`
  const response = await apiFetch(path, local
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(local) }
    : { cache: 'no-store' })
  if (!response.ok) throw new Error('Could not generate the PDF. Check the analysis service and try again.')
  const pdf = await response.blob()
  if ((await pdf.slice(0, 5).text()) !== '%PDF-') {
    throw new Error('The analysis service returned an invalid PDF.')
  }
  const filename = response.headers.get('content-disposition')?.match(/filename="([\w-]+\.pdf)"/i)?.[1]
  return { blob: pdf, filename: filename || pdfFilename(local?.project_name ?? projectName) }
}

export async function savePdf(analysis, scopeVersion) {
  const { blob, filename } = await downloadPdf(analysis, scopeVersion)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function getScopeVersions(id, signal) {
  if (isMock(id)) throw new Error('Scope Time Machine is available for saved projects.')
  return request(`/api/analyses/${pathId(id)}/scope/versions`, { signal })
}

export async function getLatestScope(id, signal) {
  if (isMock(id)) throw new Error('Scope Time Machine is available for saved projects.')
  return request(`/api/analyses/${pathId(id)}/scope/versions/latest`, { signal })
}

export async function getScopeVersion(id, version, signal) {
  return request(`/api/analyses/${pathId(id)}/scope/versions/${pathId(version)}`, { signal })
}

export async function publishScopeBaseline(id) {
  if (isMock(id)) throw new Error('Scope Time Machine is available for saved projects.')
  return request(`/api/analyses/${pathId(id)}/scope/versions`, { method: 'POST' })
}

export async function listScopeSubmissions(id, signal) {
  if (isMock(id)) throw new Error('Scope Time Machine is available for saved projects.')
  return request(`/api/analyses/${pathId(id)}/scope/submissions`, { signal })
}

export async function getScopeSubmission(id, submissionId, signal) {
  if (isMock(id)) throw new Error('Scope Time Machine is available for saved projects.')
  return request(`/api/analyses/${pathId(id)}/scope/submissions/${pathId(submissionId)}`, { signal })
}

export async function submitScopeMessage(id, sourceText, signal) {
  if (isMock(id)) throw new Error('Scope Time Machine is available for saved projects.')
  return request(`/api/analyses/${pathId(id)}/scope/submissions`, {
    method: 'POST', body: { source_text: sourceText }, signal,
  })
}

export async function reviewScopeChange(id, submissionId, changeId, decision, expectedVersion) {
  if (isMock(id)) throw new Error('Scope Time Machine is available for saved projects.')
  return request(`/api/analyses/${pathId(id)}/scope/submissions/${pathId(submissionId)}/changes/${pathId(changeId)}`, {
    method: 'PATCH', body: { decision, expected_version: expectedVersion },
  })
}

const simulationPath = (id, questionId) => `/api/analyses/${pathId(id)}/simulations/${pathId(questionId)}`

export function getSimulationCandidates(id, signal) {
  return request(`/api/analyses/${pathId(id)}/simulations`, { signal })
}

export function getSimulation(id, questionId, saved, signal) {
  const path = simulationPath(id, questionId)
  return request(saved ? path : path + '/generate', { method: saved ? 'GET' : 'POST', signal })
}

export function updateSimulation(id, questionId, body) {
  return request(simulationPath(id, questionId), { method: 'PATCH', body })
}

const criteriaPath = id => `/api/analyses/${pathId(id)}/definition-of-done/criteria`

export async function listAcceptanceCriteria(id, signal) {
  const rows = []
  for (let offset = 0; ; offset += 100) {
    const page = await request(`${criteriaPath(id)}?limit=100&offset=${offset}`, { signal })
    rows.push(...page)
    if (page.length < 100) return rows
  }
}

export function generateAcceptanceCriteria(id, requirementId, version, revisePrevious = false) {
  return request(criteriaPath(id) + '/generate', {
    method: 'POST', body: { requirement_id: requirementId, expected_scope_version: version, ...(revisePrevious && { revise_previous: true }) },
  })
}

export function updateAcceptanceCriterion(id, criterion, action, fields = {}) {
  return request(`${criteriaPath(id)}/${pathId(criterion.id)}`, {
    method: 'PATCH', body: { action, expected_revision: criterion.revision, ...fields },
  })
}

export function attachCriterionEvidence(id, criterion, fields) {
  return request(`${criteriaPath(id)}/${pathId(criterion.id)}/evidence`, {
    method: 'POST', body: { expected_revision: criterion.revision, ...fields },
  })
}

export function askProjectAssistant(analysisId, question, signal) {
  return request(`/api/analyses/${pathId(analysisId)}/assistant`, {
    method: 'POST', body: { question }, signal,
  })
}
