"""Provider-independent client document, built solely from the current saved state."""
from collections import OrderedDict

from .deliverables import is_exclusion
from .evidence import is_tentative
from .wording import consolidated_questions, scope_group, sentence


DESTINATIONS = {
    'objective': 'Project objectives', 'goal': 'Project objectives', 'project_goal': 'Project objectives',
    'constraint': 'Constraints', 'dependency': 'Dependencies', 'responsibility': 'Responsibilities',
    'budget': 'Budget', 'timeline': 'Timeline', 'deadline': 'Timeline', 'person': 'Project contacts',
}


def has_decision(question):
    return question.resolution == 'resolved' and bool((question.answer or '').strip())


def linked_questions(analysis, item):
    return [q for q in analysis.questions if
            (item.id is not None and q.related_item_id == item.id)
            or getattr(q, 'related_item', None) is item]


def item_state(analysis, item, *, infer_exclusion=True):
    if item.user_status == 'rejected' or item.status == 'suggested':
        return 'omitted'
    if infer_exclusion and is_exclusion(item):
        return 'excluded'
    if item.status == 'confirmed' and item.evidence_quote and not is_tentative(item.evidence_quote):
        return 'approved' if item.user_status == 'accepted' else 'stated'
    questions = consolidated_questions(linked_questions(analysis, item))
    if questions and all(has_decision(q) for q in questions):
        return 'clarified'
    return 'open'

def sections(analysis, checklist):
    states = {
        id(i): item_state(analysis, i, infer_exclusion=(i.category or '').lower() not in DESTINATIONS)
        for i in analysis.items
    }
    items = [i for i in analysis.items if states[id(i)] != 'omitted']
    refs = {id(i): f'R{n}' for n, i in enumerate(items, 1)}
    ids = {str(i.id): refs[id(i)] for i in items if i.id is not None}
    items_by_id = {i.id: i for i in items if i.id is not None}
    grouped = OrderedDict()
    def add(heading, label, text):
        grouped.setdefault(heading, []).append((label, text))

    for item in items:
        state = states[id(item)]
        category = (item.category or '').lower()
        questions = consolidated_questions(linked_questions(analysis, item))
        decisions = [f'{q.question}\n{q.answer}' for q in questions if has_decision(q)]
        heading = DESTINATIONS.get(category, 'Functional requirements / ' + scope_group(item))
        status = 'Approved' if item.user_status == 'accepted' else 'Awaiting review'
        if state == 'excluded':
            heading = 'Exclusions'
        if state == 'stated':
            status = 'Client-stated; awaiting review'
        description = item.description.split('\nClarification answers:', 1)[0].strip()
        if heading.startswith('Functional requirements /'):
            description = sentence(description)
        entries = [description] if state in {'approved', 'stated', 'excluded'} else []
        entries.extend(decisions)
        if entries:
            add(heading, f'{refs[id(item)]} · {status}', '\n'.join(entries))
        elif not questions:
            add('Outstanding decisions', refs[id(item)], description)

    for row in checklist:
        reference = ', '.join(ids[str(r)] for r in row.get('requirement_ids', []) if str(r) in ids)
        state = 'Approved' if row.get('status') == 'approved' else 'Draft'
        if row.get('completed'):
            state += ' · Complete'
        add('Deliverables / ' + (row.get('category') or 'General'),
            state + (' · ' + reference if reference else ''), row['description'])

    for q in consolidated_questions(analysis.questions):
        related = items_by_id.get(q.related_item_id)
        # Rejected scope and its questions do not reappear in a client brief.
        if q.related_item_id is not None and related is None:
            continue
        if has_decision(q):
            if related is None:
                add('Recorded decisions', '', f'{q.question}\n{q.answer}')
            continue
        priority = q.priority.value if hasattr(q.priority, 'value') else str(q.priority)
        reference = refs[id(related)] if related is not None else ''
        text = q.question + (f'\nUnconfirmed response: {q.answer}' if q.answer else '')
        add('Outstanding decisions', ' · '.join(filter(None, [priority, reference])), text)

    # Order by document purpose, keeping related categories adjacent.
    order = ['Project objectives']
    order += [key for key in grouped if key.startswith('Functional requirements /')]
    order += ['Exclusions', 'Constraints', 'Dependencies', 'Responsibilities', 'Project contacts', 'Budget', 'Timeline']
    order += [key for key in grouped if key.startswith('Deliverables /')]
    order += ['Recorded decisions', 'Outstanding decisions']
    for heading in order:
        if heading in grouped:
            yield heading, grouped[heading]
    evidence_groups = OrderedDict()
    for item in items:
        if item.evidence_quote:
            key = (item.evidence_quote, getattr(item, 'start_offset', None), getattr(item, 'end_offset', None))
            evidence_groups.setdefault(key, []).append(refs[id(item)])
    evidence = [(', '.join(references), quote) for (quote, start, end), references in evidence_groups.items()]
    if evidence:
        yield 'Appendix · Source evidence', evidence
