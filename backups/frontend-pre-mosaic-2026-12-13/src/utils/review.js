export const classifications = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing information',
  suggested: 'Suggested',
}

export const priorities = {
  P1: 'Critical blockers',
  P2: 'Timeline and scheduling',
  P3: 'Quality and acceptance criteria',
  P4: 'Optional improvements',
}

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

export function vagueRange(source, { term, context }) {
  const passage = evidenceRange(source, context)
  if (!term) return passage
  const text = passage ? context : source
  const local = evidenceRange(text, term) ?? evidenceRange(text.toLowerCase(), term.toLowerCase())
  // Case folding can change the length of a Unicode string. Verify the original slice.
  if (!local || text.slice(...local).toLowerCase() !== term.toLowerCase()) return passage
  const offset = passage?.[0] ?? 0
  return [offset + local[0], offset + local[1]]
}

export function checklistItems(analysis, notes) {
  return [
    ...analysis.items.filter(item => item.category.toLowerCase() === 'deliverable' && item.user_status !== 'rejected'),
    ...notes.manual.map(item => ({ ...item, manual: true })),
  ].map(item => ({ ...item, completed: Boolean(notes.completed[item.id]) }))
}

export function checklistMarkdown(analysis, notes, heading = 'Deliverables checklist') {
  const rows = checklistItems(analysis, notes).filter(item => item.manual || item.user_status === 'accepted')
  return [`## ${heading}`, '', ...(
    rows.length ? rows.map(item => `- [${item.completed ? 'x' : ' '}] ${item.description}`) : ['No approved deliverables or manual checklist items.']
  )].join('\n')
}

export function demoMarkdown(analysis, notes) {
  const lines = [`# ${analysis.project_name}`, '', analysis.demo_kind === 'example'
    ? '> Example brief based on authored mock data.' : '> Custom draft. This request has not been analysed.', '']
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
  lines.push('## Accepted client questions', '')
  const questions = analysis.questions.filter(q => q.user_status === 'accepted').sort((a, b) => a.priority.localeCompare(b.priority))
  lines.push(...(questions.length ? questions.map(q => `- **${q.priority}** — ${q.question}`) : ['No questions accepted yet.']))
  lines.push('', checklistMarkdown(analysis, notes))
  if (analysis.demo_kind === 'draft') lines.push('', '## Original client request', '', analysis.source_text)
  return lines.join('\n') + '\n'
}

export function markdownFilename(name) {
  const stem = name.trim().normalize().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return `${stem || 'project-brief'}.md`
}
