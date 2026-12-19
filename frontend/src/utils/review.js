export const classifications = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing information',
  suggested: 'Suggested',
}

export function orderedRequirements(items, filter = 'all') {
  return Object.keys(classifications)
    .filter(key => filter === 'all' || filter === key)
    .flatMap(key => items.filter(item => item.status === key))
}

export function nextPendingRequirement(items, reviewedId, filter) {
  const ordered = orderedRequirements(items)
  const current = ordered.findIndex(item => item.id === reviewedId)
  const start = current + 1
  const pending = [...ordered.slice(start), ...ordered.slice(0, start)]
    .filter(item => item.id !== reviewedId && item.user_status === 'pending')
  return pending.find(item => item.status === filter) ?? pending[0]
}

export const priorities = {
  P1: 'Critical blockers',
  P2: 'Timeline and scheduling',
  P3: 'Quality and acceptance criteria',
  P4: 'Optional improvements',
}

export const deliverableCategories = [
  'Implementation',
  'Design',
  'Integrations',
  'Content & Setup',
  'Quality assurance',
  'General',
]

const termReasons = {
  modern: 'People picture different visual styles when they describe something as modern.',
  simple: 'This can describe the layout, the number of features, or the effort it takes to use them.',
  'user-friendly': 'Ease of use depends on the audience, their device and the tasks they need to complete.',
  asap: 'Urgency alone gives the team no date to plan or estimate against.',
}

export function termReason(term) {
  return termReasons[term.toLowerCase()] ?? 'The client and the project team may interpret this expression differently. Agree on a concrete definition.'
}

export function evidenceRange(source, quote, start, end) {
  if (!quote || !source) return null
  if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start) {
    const chars = Array.from(source)
    if (end <= chars.length && chars.slice(start, end).join('') === quote) {
      const offset = chars.slice(0, start).join('').length
      return [offset, offset + quote.length]
    }
    if (end <= source.length && source.slice(start, end) === quote) return [start, end]
  }
  // A repeated quote without valid offsets cannot identify a specific passage.
  const first = source.indexOf(quote)
  return first !== -1 && source.indexOf(quote, first + 1) === -1 ? [first, first + quote.length] : null
}

export function vagueRange(source, { term, context, start_offset, end_offset }) {
  if (Number.isInteger(start_offset) && Number.isInteger(end_offset)) {
    const range = evidenceRange(source, term, start_offset, end_offset)
    if (range) return range
  }
  const passage = evidenceRange(source, context)
  if (!term) return passage
  const text = passage ? context : source
  const local = evidenceRange(text, term) ?? evidenceRange(text.toLowerCase(), term.toLowerCase())
  // Case folding can change the length of a Unicode string. Verify the original slice.
  if (!local || text.slice(...local).toLowerCase() !== term.toLowerCase()) return passage
  const offset = passage?.[0] ?? 0
  return [offset + local[0], offset + local[1]]
}

const AMBIGUOUS_WORDS = /\b(?:maybe|perhaps|unsure|tbd|tba|tbc|not sure|don['’]?t know|undecided|pending|probably|possibly|approximately|roughly|around|soon|later|eventually|depends|flexible|not yet|unclear|whatever)\b/i
const SUBJECTIVE_WORDS = /\b(?:modern|premium|minimalist|luxurious|luxury|elevated|polished|sleek|user[- ]friendly|fast(?: loading)?|quick(?: loading)?|loads fast|snappy|high performance|performant|lightweight|simple|asap|intuitive|easy to use|as soon as possible|seamless|easy to navigate|scalable|secure|professional|high quality|responsive|affordable|flexible|robust|smooth(?: animations?| transitions?)?|animations?|mobile(?: friendliness|[- ]friendly|[- ]first))\b/i

export function isAmbiguousAnswer(answer) {
  const text = String(answer || '').trim()
  if (!text) return true
  const words = text.split(/\s+/)
  const hasDigit = /\d/.test(text)
  if (words.length < 2 && !hasDigit) return true
  if (text.includes('?')) return true
  return AMBIGUOUS_WORDS.test(text) || SUBJECTIVE_WORDS.test(text)
}

const ELIGIBLE_CATEGORIES = new Set([
  'requirement', 'deliverable', 'feature', 'acceptance_criterion', 'design', 'usability',
])

const EXCLUSION_PHRASE = /\b(?:out of scope|not in scope|excluded|not required|not needed|not wanted|do not|don['’]t|without|no longer|never include|skip|omit)\b|(?:^|[.;]\s*)no\s+(?:payments?|accounts?|logins?|blog|cms|integrations?)\b/i

export function isExclusionItem(item) {
  const cat = (item.category || '').toLowerCase()
  return cat === 'exclusion' || cat === 'out_of_scope' || EXCLUSION_PHRASE.test(item.description || '')
}

export function deliverableStatusForItem(analysis, item) {
  if (!item || item.user_status === 'rejected') return null
  if (!ELIGIBLE_CATEGORIES.has((item.category || '').toLowerCase())) return null
  if (isExclusionItem(item)) return null
  const linked = (analysis.questions || []).filter(q => q.related_item_id === item.id)
  if (linked.some(q => q.resolution !== 'resolved')) return null
  if (item.user_status === 'accepted') {
    if (['missing', 'suggested', 'unclear'].includes(item.status) && !linked.length) return null
    return 'approved'
  }
  if (item.status === 'confirmed' && item.evidence_quote && item.user_status === 'pending') {
    return 'draft'
  }
  return null
}

export function isItemEligibleForDeliverable(analysis, item) {
  return deliverableStatusForItem(analysis, item) !== null
}

const LEAD_REQUEST = /^(?:please\s+)?(?:(?:we|i|they|client)\s+(?:need|want|would like|must have|require)\s+(?:you\s+to\s+|to\s+)?|(?:the\s+(?:site|app|system|portal|platform|team)\s+(?:must|should|needs\s+to|will)\s+))/i
const BROAD_FRAMING = /^(?:(?:agree on|confirm|clarify|decide on|determine|define(?:\s+what)?|set|establish)\s+(?:a |an |the )?)/i
const ACTION_VERB = /^(?:add|build|configure|create|deliver|design|develop|enable|implement|integrate|launch|migrate|publish|refine|set up|setup|ship|support|test|verify|write)\b/i
const VERB_PREFIX = /^(add|build|configure|create|deliver|design|develop|enable|implement|integrate|publish|support|test|verify)\s+/i

function splitCompound(text) {
  const cleaned = String(text || '').split('\nClarification answers:')[0].trim().replace(LEAD_REQUEST, '').trim()
  const clauses = cleaned.split(/[;\n]+|(?<=[.!])\s+/)
  const parts = []
  for (const rawClause of clauses) {
    const clause = rawClause.replace(/^[ .]+|[ .]+$/g, '')
    if (!clause) continue
    const withMatch = clause.match(/^(.+?)\s+with\s+(.+)$/i)
    let subClauses
    if (withMatch && (withMatch[2].includes(',') || /\band\b/i.test(withMatch[2]))) {
      subClauses = [withMatch[1].trim(), ...withMatch[2].trim().split(/\s*,\s*|\s+(?:and|plus|as well as)\s+/i)]
    } else {
      subClauses = clause.split(/\s*,\s*(?:and\s+)?|\s+(?:and|plus|as well as)\s+(?=(?:a |an |the |add |build |create |implement |design |provide |integrate |test |deliver |configure |support |enable |publish |[a-z]+ing\b|[a-z]+ (?:booking|form|gallery|pricing|prices|confirmations?|notifications?|dashboard|search|checkout|calendar|portal|editor)))/i)
    }
    let leadVerb = null
    subClauses.forEach((rawSub, idx) => {
      let sub = rawSub.replace(/^[ .]+|[ .]+$/g, '')
      if (!sub) return
      if (idx === 0) {
        const m = sub.match(VERB_PREFIX)
        if (m) leadVerb = m[1]
      } else if (leadVerb && !ACTION_VERB.test(sub) && !BROAD_FRAMING.test(sub)) {
        sub = `${leadVerb} ${sub}`
      }
      parts.push(sub)
    })
  }
  return parts
}

function formatAction(part, item, clarifications) {
  const fragment = part.replace(/^[ .]+|[ .]+$/g, '')
  const broad = fragment.match(BROAD_FRAMING)
  const cat = (item.category || '').toLowerCase()
  let action
  if (broad) {
    const subject = fragment.slice(broad[0].length).replace(/^[ .]+|[ .]+$/g, '')
      .replace(/\s+should\s+(?:feel|work|look)\s+like$/i, '').trim()
    if (['design', 'usability'].includes(cat) || /design|visual|layout|mobile|phone|ux/i.test(subject)) {
      action = `Finalise and implement ${subject}`
    } else if (cat === 'acceptance_criterion') {
      action = `Verify ${subject}`
    } else {
      action = `Implement ${subject}`
    }
  } else if (ACTION_VERB.test(fragment)) {
    action = fragment.charAt(0).toUpperCase() + fragment.slice(1)
  } else {
    const verb = cat === 'acceptance_criterion' ? 'Verify'
      : /\b(?:email|notification|confirmations?|webhook|sync|integration|analytics|domain|hosting)\b/i.test(fragment) ? 'Configure'
      : 'Implement'
    const lowered = fragment.length > 1 && fragment.slice(0, 2) !== fragment.slice(0, 2).toUpperCase()
      ? fragment.charAt(0).toLowerCase() + fragment.slice(1)
      : fragment
    action = `${verb} ${lowered}`
  }
  if (clarifications.length) {
    const notes = clarifications.map(c => c.trim().replace(/\.+$/, '')).filter(Boolean).join('; ')
    if (notes) action = `${action} — ${notes}`
  }
  return action
}

function categoriseDeliverable(action, item) {
  const cat = (item.category || '').toLowerCase()
  if (['design', 'usability'].includes(cat) || /\b(?:design|layout|brand|visual|theme|typography|mobile|phone|responsive|ui|ux)\b/i.test(action)) {
    return 'Design'
  }
  if (cat === 'acceptance_criterion' || /\b(?:test|verify|accessib|performance|qa|audit|check)\b/i.test(action)) {
    return 'Quality assurance'
  }
  if (/\b(?:integrat|api|email|notification|confirmation|webhook|crm|sync|payment|stripe|calendar)\b/i.test(action)) {
    return 'Integrations'
  }
  if (cat === 'content' || /\b(?:copy|content|photo|photography|asset|migration|import|csv|domain|hosting|seo)\b/i.test(action)) {
    return 'Content & Setup'
  }
  return 'Implementation'
}

export function generateLocalDeliverables(analysis) {
  const old = new Map((analysis.checklist || []).map(row => [row.id, row]))
  const dismissed = analysis.dismissed_deliverables || []
  const dismissedIds = new Set(dismissed.map(entry => typeof entry === 'string' ? entry : entry?.id).filter(Boolean))
  const activeReqIds = new Set(
    (analysis.checklist || []).filter(row => !row.manual).flatMap(row => row.requirement_ids || []),
  )
  const dismissedReqIds = new Set(
    dismissed.flatMap(entry => entry?.requirement_ids || []).filter(rid => !activeReqIds.has(rid)),
  )
  const rows = new Map()
  for (const item of analysis.items || []) {
    if (dismissedReqIds.has(item.id)) continue
    const status = deliverableStatusForItem(analysis, item)
    if (!status) continue
    const clarifications = (analysis.questions || [])
      .filter(q => q.related_item_id === item.id && q.resolution === 'resolved' && q.answer?.trim())
      .map(q => q.answer)
    for (const part of splitCompound(item.description)) {
      const action = formatAction(part, item, clarifications)
      const category = categoriseDeliverable(action, item)
      const dedupeKey = action.toLowerCase().replace(/\W+/g, ' ').trim()
      if (!dedupeKey) continue
      const baseKey = part.toLowerCase().replace(/\W+/g, ' ').trim()
      const taskId = `gen:${baseKey}`
      if (dismissedIds.has(taskId)) continue
      if (rows.has(dedupeKey)) {
        const existing = rows.get(dedupeKey)
        if (!existing.requirement_ids.includes(item.id)) existing.requirement_ids.push(item.id)
        if (status === 'draft') existing.status = 'draft'
        continue
      }
      const prev = old.get(taskId)
      if (prev && dismissedIds.has(prev.id)) continue
      const row = {
        id: taskId,
        description: prev?.edited ? prev.description : action,
        category: prev?.edited ? (prev.category || category) : category,
        requirement_ids: [item.id],
        completed: Boolean(prev?.completed),
        manual: false,
        edited: Boolean(prev?.edited),
        status,
      }
      rows.set(dedupeKey, row)
    }
  }
  const manual = [...old.values()].filter(row => row.manual).map(row => ({ ...row, status: row.status || 'approved' }))
  return [...rows.values(), ...manual]
}

export function checklistItems(analysis, notes) {
  const source = notes?.tasks ?? analysis?.checklist
  if (source && !analysis.demo_kind) return source
  if (source) {
    return source
      .filter(task => task.manual || (
        task.requirement_ids?.length > 0 && task.requirement_ids.every(id => {
          const item = analysis.items.find(i => i.id === id)
          return isItemEligibleForDeliverable(analysis, item)
        })
      ))
      .map(task => {
        if (task.manual) return { ...task, status: task.status || 'approved' }
        const statuses = task.requirement_ids.map(id => deliverableStatusForItem(analysis, analysis.items.find(i => i.id === id)))
        return { ...task, status: statuses.some(s => s === 'draft') ? 'draft' : 'approved' }
      })
  }
  return [...(notes?.manual || []).map(item => ({ ...item, manual: true, status: 'approved', completed: Boolean(notes?.completed?.[item.id]) }))]
}

export function checklistMarkdown(analysis, notes, heading = 'Deliverables checklist') {
  const rows = checklistItems(analysis, notes)
  if (!rows.length) {
    return `## ${heading}\n\nNo approved deliverables or manual checklist items.`
  }
  const categories = [...new Set(rows.map(r => r.category || 'General'))]
  return categories.map(cat => {
    const items = rows.filter(r => (r.category || 'General') === cat)
    return [`## Deliverables / ${cat}`, '', ...items.map(item => `- [${item.completed ? 'x' : ' '}] ${item.description}`)].join('\n')
  }).join('\n\n')
}

export function demoMarkdown(analysis, notes) {
  const lines = [
    `# ${analysis.project_name}`,
    '',
    `Project type: ${analysis.project_type || 'Website'}`,
    '',
    analysis.demo_kind === 'example'
      ? '> Example brief based on authored mock data.'
      : '> Custom draft. This request has not been analysed.',
    '',
  ]
  const accepted = analysis.items.filter(item => item.user_status === 'accepted')
  if (!accepted.length) lines.push('## Requirements', '', 'No requirements accepted yet.', '')
  for (const [status, label] of Object.entries(classifications)) {
    const group = accepted.filter(item => item.status === status)
    if (!group.length) continue
    lines.push(`## ${label}`, '')
    for (const item of group) {
      lines.push(`- ${item.description}`)
      if (evidenceRange(analysis.source_text, item.evidence_quote, item.start_offset, item.end_offset)) {
        lines.push('', ...item.evidence_quote.split(/\r?\n/).map(line => `  > ${line}`))
      }
    }
    lines.push('')
  }
  if (analysis.vague_terms.length) {
    lines.push('## Vague terms to clarify', '')
    for (const { term, question } of analysis.vague_terms) lines.push(`- **${term}** — ${question}`)
    lines.push('')
  }
  lines.push('## Clarification questions', '')
  const questions = [...analysis.questions].sort((a, b) => a.priority.localeCompare(b.priority))
  lines.push(...(questions.length ? questions.map(q => `- **${q.priority}** (${q.resolution || 'open'}) — ${q.question}`) : ['No questions recorded.']))
  const resolved = questions.filter(q => q.resolution === 'resolved')
  if (resolved.length) {
    lines.push('', '## Resolved clarification answers', '', ...resolved.map(q => `- ${q.question} Answer: ${q.answer}`))
  }
  lines.push('', checklistMarkdown(analysis, notes))
  if (analysis.demo_kind === 'draft') lines.push('', '## Original client request', '', analysis.source_text)
  return lines.join('\n') + '\n'
}

export function markdownFilename(name) {
  const stem = name.trim().normalize().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return `${stem || 'project-brief'}.md`
}

export function pdfFilename(name) {
  return markdownFilename(name).replace(/\.md$/, '.pdf')
}
