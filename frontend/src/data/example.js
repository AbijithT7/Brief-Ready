import { newId } from '../utils/id'

export const EXAMPLE_ID = '8011cd70-64e1-4300-8000-000000000001'
export const EXAMPLE_NAME = 'Forma Studio website'
export const EXAMPLE_SOURCE = [
  'Hi! We’re refreshing the website for Forma, our architecture studio.',
  'We need a project gallery and a contact form for new enquiries. Our team will supply the photography and written copy.',
  'The design should feel modern and simple. It needs to be user-friendly on phones so prospective clients can browse our work on the go.',
  'We’d love to launch ASAP, ideally in time for our next exhibition.',
].join('\n\n')

// Authored fixtures for this exact message. Offsets are Unicode code points, as in Python.
const itemSpecs = [
  ['deliverable', 'Build a gallery of the studio’s projects.', 'confirmed', 'a project gallery'],
  ['deliverable', 'Create a contact form for new enquiries.', 'confirmed', 'a contact form for new enquiries'],
  ['content', 'The studio will provide the photography and written copy.', 'confirmed', 'Our team will supply the photography and written copy.'],
  ['design', 'Agree on a visual direction for the new site.', 'unclear', 'The design should feel modern and simple.'],
  ['usability', 'Define what browsing on a phone should feel like.', 'unclear', 'user-friendly on phones'],
  ['timeline', 'Set a launch date ahead of the exhibition.', 'unclear', 'ASAP, ideally in time for our next exhibition'],
  ['budget', 'Confirm the budget available for the website.', 'missing', null],
  ['deliverable', 'Consider a content editor so the studio can add future projects.', 'suggested', null],
]

const vagueSpecs = [
  ['modern', 'The design should feel modern and simple.', 'Which two or three websites best reflect the visual style you want?'],
  ['simple', 'The design should feel modern and simple.', 'Which features and navigation choices should we keep to a minimum?'],
  ['user-friendly', 'It needs to be user-friendly on phones', 'What should someone be able to do on a phone without assistance?'],
  ['ASAP', 'We’d love to launch ASAP, ideally in time for our next exhibition.', 'What calendar date do we need to launch by?'],
]

const questionSpecs = [
  ['P1', 'What budget range has been approved for this website?', 6],
  ['P2', 'When does the exhibition open, and how much time should we allow for review?', 5],
  ['P3', 'What should a prospective client be able to do on a phone for you to approve the site?', 4],
  ['P4', 'Would the studio like to publish new projects without a developer?', 7],
]

function fixtureId(type, index) {
  return `8011cd70-64e1-4300-${type}-${String(index + 1).padStart(12, '0')}`
}

export function isExampleSource(source) {
  return source.trim().replaceAll('\r\n', '\n') === EXAMPLE_SOURCE
}

export function makeExample(id = EXAMPLE_ID, name = EXAMPLE_NAME, source = EXAMPLE_SOURCE) {
  const items = itemSpecs.map(([category, description, status, evidence_quote], index) => {
    const start = evidence_quote ? Array.from(source.slice(0, source.indexOf(evidence_quote))).length : null
    return {
      id: id === EXAMPLE_ID ? fixtureId('8100', index) : newId(), category, description, status, evidence_quote,
      start_offset: start, end_offset: evidence_quote ? start + Array.from(evidence_quote).length : null,
      user_status: 'pending',
    }
  })
  return {
    analysis_id: id, project_name: name, source_text: source, items, demo_kind: 'example',
    vague_terms: vagueSpecs.map(([term, context, question]) => ({ term, context, question })),
    questions: questionSpecs.map(([priority, question, itemIndex], index) => ({
      id: id === EXAMPLE_ID ? fixtureId('8200', index) : newId(),
      priority, question, related_item_id: items[itemIndex].id, user_status: 'pending',
    })),
  }
}
