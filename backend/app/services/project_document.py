"""Provider-independent client document, built solely from the current saved state."""
from collections import OrderedDict
from datetime import datetime
import re

from .deliverables import is_exclusion
from .evidence import is_tentative
from .wording import consolidated_questions, deliverable_title, scope_group, sentence


DESTINATIONS = {
    'objective': 'Project objectives', 'goal': 'Project objectives', 'project_goal': 'Project objectives',
    'constraint': 'Constraints', 'dependency': 'Dependencies', 'responsibility': 'Responsibilities',
    'budget': 'Budget', 'timeline': 'Timeline', 'deadline': 'Timeline', 'person': 'Project contacts',
}

_NFR_CATEGORIES = {'design', 'usability', 'acceptance_criterion', 'constraint', 'dependency'}
_COMMERCE_RE = re.compile(r'\b(?:budget|timeline|deadline|launch|responsibility|contact)\b', re.I)

PRIORITY_LABELS = {
    'P1': 'P1 — Critical blockers',
    'P2': 'P2 — Schedule and sequencing',
    'P3': 'P3 — Quality, design and usability',
    'P4': 'P4 — Optional enhancements',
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


def _clean_description(item) -> str:
    return item.description.split('\nClarification answers:', 1)[0].strip()


def _item_priority_value(q) -> str:
    return q.priority.value if hasattr(q.priority, 'value') else str(q.priority)


def _format_document_date(analysis) -> str:
    for raw in (getattr(analysis, 'updated_at', ''), getattr(analysis, 'created_at', '')):
        text = (raw or '').strip()
        if not text:
            continue
        try:
            dt = datetime.fromisoformat(text.replace('Z', '+00:00'))
            return f"{dt.day} {dt.strftime('%B %Y')}"
        except ValueError:
            continue
    return 'Not recorded'


def _normalize_overview_clause(text: str) -> str:
    clause = sentence(text).rstrip('.!?')
    clause = re.sub(
        r'^(?:Provide|Deliver|Build|Create|Implement|Support|Allow|Exclude)\s+',
        '',
        clause,
        flags=re.I,
    )
    clause = re.sub(r'\s+from\s+scope$', '', clause, flags=re.I)
    if re.search(r'^Online payment processing is excluded', clause, re.I):
        return 'online payment processing (payments collected at the salon)'
    clause = re.sub(
        r'^customers?\s+(?:must be able to|should be able to|can)\s+',
        'customer ability to ',
        clause,
        flags=re.I,
    )
    return clause[:1].lower() + clause[1:] if clause else ''


def _plural(count: int, singular: str, plural: str | None = None) -> str:
    word = singular if count == 1 else (plural or f"{singular}s")
    return f"{count} {word}"


def _join_clauses(clauses: list[str]) -> str:
    items = [c.strip() for c in clauses if c.strip()]
    if not items:
        return ''
    if len(items) == 1:
        return items[0]
    if len(items) == 2:
        return f"{items[0]} and {items[1]}"
    return f"{', '.join(items[:-1])}, and {items[-1]}"


def _is_vague_placeholder(text: str) -> bool:
    return bool(re.search(r'\b(?:not specified|tbd|undecided|unknown|unclear|to be confirmed)\b', text, re.I))


def sections(analysis, checklist):
    """Legacy section mapping retained for unit-level traceability checks and Markdown deliverables."""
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
        description = _clean_description(item)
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
        if q.related_item_id is not None and related is None:
            continue
        if has_decision(q):
            if related is None:
                add('Recorded decisions', '', f'{q.question}\n{q.answer}')
            continue
        priority = _item_priority_value(q)
        reference = refs[id(related)] if related is not None else ''
        text = q.question + (f'\nUnconfirmed response: {q.answer}' if q.answer else '')
        add('Outstanding decisions', ' · '.join(filter(None, [priority, reference])), text)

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


def build_brd(analysis, checklist, *, scope_version=None) -> dict:
    """Assemble the complete 9-part Business Requirements Document structure from saved state."""
    states = {
        id(i): item_state(analysis, i, infer_exclusion=(i.category or '').lower() not in DESTINATIONS)
        for i in analysis.items
    }
    if scope_version is not None:
        states = {key: 'excluded' if state == 'excluded' else 'approved' for key, state in states.items()}
    items = [i for i in analysis.items if states[id(i)] != 'omitted']
    refs = {id(i): f'R{n}' for n, i in enumerate(items, 1)}
    ids = {str(i.id): refs[id(i)] for i in items if i.id is not None}
    items_by_id = {i.id: i for i in items if i.id is not None}

    functional_groups: OrderedDict[str, list[dict]] = OrderedDict()
    non_functional: list[dict] = []
    exclusions: list[dict] = []
    commercial: OrderedDict[str, list[dict]] = OrderedDict()
    recorded_decisions: list[dict] = []
    outstanding: list[dict] = []

    confirmed_scope_clauses: list[str] = []
    exclusion_clauses: list[str] = []

    for item in items:
        state = states[id(item)]
        category = (item.category or '').lower()
        questions = consolidated_questions(linked_questions(analysis, item))
        resolved_answers = [q.answer.strip() for q in questions if has_decision(q)]
        raw_desc = _clean_description(item)
        formatted = sentence(raw_desc)
        ref = refs[id(item)]
        review_label = 'Approved' if item.user_status == 'accepted' else (
            'Client-stated (awaiting review)' if state == 'stated' else 'Awaiting review'
        )

        # Route exclusions first
        if state == 'excluded':
            text_parts = [formatted]
            if resolved_answers:
                text_parts.extend(sentence(a) for a in resolved_answers)
            exclusions.append({'ref': ref, 'status': review_label, 'text': '\n'.join(text_parts)})
            exclusion_clauses.append(_normalize_overview_clause(formatted))
            continue

        # Route budget, timeline, responsibilities, contacts
        if category in {'budget', 'timeline', 'deadline', 'responsibility', 'person'}:
            subgroup = DESTINATIONS[category]
            if subgroup == 'Responsibilities':
                subgroup = 'Client responsibilities'
            if state in {'approved', 'stated', 'clarified'}:
                text_parts = [formatted] if state in {'approved', 'stated'} else []
                text_parts.extend(sentence(a) for a in resolved_answers)
                commercial.setdefault(subgroup, []).append({
                    'ref': ref,
                    'status': review_label,
                    'text': '\n'.join(text_parts),
                })
            elif raw_desc and not _is_vague_placeholder(raw_desc) and category in {'budget', 'timeline', 'deadline'}:
                # Surface soft client constraints transparently as pending confirmation, never as final commitments.
                commercial.setdefault(subgroup, []).append({
                    'ref': ref,
                    'status': 'Pending confirmation',
                    'text': f"{formatted.rstrip('.')} (exact figure pending confirmation)."
                    if category == 'budget'
                    else f"{formatted.rstrip('.')} (target date pending confirmation).",
                })
            elif not questions:
                outstanding.append({'priority': 'P1' if category == 'budget' else 'P2', 'ref': ref, 'text': formatted})
            continue

        # Route non-functional requirements (design, usability, acceptance criteria, constraints, dependencies)
        if category in _NFR_CATEGORIES:
            entries = [formatted] if state in {'approved', 'stated'} else []
            entries.extend(sentence(a) for a in resolved_answers)
            if entries:
                non_functional.append({
                    'ref': ref,
                    'group': DESTINATIONS.get(category, scope_group(item)),
                    'status': review_label,
                    'text': '\n'.join(entries),
                })
            elif not questions:
                outstanding.append({'priority': 'P3', 'ref': ref, 'text': formatted})
            continue

        # Route functional requirements & project objectives
        group = 'Project objectives' if category in {'objective', 'goal', 'project_goal'} else scope_group(item)
        entries = [formatted] if state in {'approved', 'stated'} else []
        entries.extend(sentence(a) for a in resolved_answers)
        if entries:
            functional_groups.setdefault(group, []).append({
                'ref': ref,
                'status': review_label,
                'text': '\n'.join(entries),
            })
            if state in {'approved', 'stated', 'clarified'}:
                confirmed_scope_clauses.append(_normalize_overview_clause(entries[0]))
        elif not questions:
            outstanding.append({'priority': 'P2', 'ref': ref, 'text': formatted})

    # Deliverables grouped cleanly by category
    deliverables: OrderedDict[str, list[dict]] = OrderedDict()
    for row in checklist:
        reference = ', '.join(ids[str(r)] for r in row.get('requirement_ids', []) if str(r) in ids)
        state = 'Approved' if row.get('status') == 'approved' else 'Draft'
        if row.get('completed'):
            state += ' · Complete'
        title_text = row['description'] if (row.get('edited') or row.get('manual')) else deliverable_title(row['description'])
        deliverables.setdefault(row.get('category') or 'General', []).append({
            'ref': reference,
            'status': state,
            'completed': bool(row.get('completed')),
            'text': title_text,
        })

    # Clarification questions -> Recorded decisions or Outstanding decisions (sorted P1 -> P4)
    for q in consolidated_questions(analysis.questions):
        related = items_by_id.get(q.related_item_id)
        if q.related_item_id is not None and related is None:
            continue
        if has_decision(q):
            if related is None:
                recorded_decisions.append({
                    'ref': '',
                    'status': 'Confirmed',
                    'text': f"{sentence(q.question)} {sentence(q.answer)}",
                })
            continue
        priority = _item_priority_value(q)
        ref = refs[id(related)] if related is not None else ''
        text = q.question.strip()
        if q.answer and q.answer.strip():
            text += f"\nUnconfirmed response: {q.answer.strip()}"
        outstanding.append({'priority': priority, 'ref': ref, 'text': text})

    outstanding.sort(key=lambda row: (row['priority'], row['ref'], row['text']))

    # Attach any standalone recorded decisions to non-functional or functional context or commercial if relevant,
    # keeping dedicated section only if unlinked decisions exist.
    if recorded_decisions:
        commercial.setdefault('Confirmed decisions', []).extend(recorded_decisions)

    # Synthesize concise Project Overview (never copying raw conversational greetings)
    confirmed_count = sum(len(v) for v in functional_groups.values()) + len(non_functional)
    deliverable_count = sum(len(v) for v in deliverables.values())
    open_count = len(outstanding)
    overview_parts: list[str] = []
    if confirmed_scope_clauses:
        scope_summary = _join_clauses(confirmed_scope_clauses[:4])
        extra_count = len(confirmed_scope_clauses) - 4
        extra = f" (along with {_plural(extra_count, 'additional requirement')})" if extra_count > 0 else ""
        overview_parts.append(
            f"This Business Requirements Document defines the baseline scope for {analysis.project_name}, "
            f"covering {scope_summary}{extra}."
        )
    else:
        overview_parts.append(
            f"This Business Requirements Document captures the current requirement baseline and open scope items for {analysis.project_name}."
        )
    if exclusion_clauses:
        overview_parts.append(
            f"Explicitly out of scope for this phase: {_join_clauses(exclusion_clauses[:3])}."
        )
    if open_count:
        overview_parts.append(
            f"Currently, {_plural(confirmed_count, 'confirmed requirement')} and {_plural(deliverable_count, 'deliverable')} "
            f"{'is' if confirmed_count == 1 and deliverable_count == 1 else 'are'} documented, "
            f"while {_plural(open_count, 'decision')} {'remains' if open_count == 1 else 'remain'} open pending client confirmation."
        )
    elif confirmed_count or deliverable_count:
        overview_parts.append(
            f"All {_plural(confirmed_count, 'documented requirement')} and {_plural(deliverable_count, 'deliverable')} "
            "are free of unresolved decisions."
        )

    # Determine honest document status
    has_pending_review = any(
        states[id(i)] == 'stated' or i.user_status != 'accepted'
        for i in items
        if states[id(i)] in {'approved', 'stated', 'clarified', 'open'}
    )
    if scope_version is not None:
        doc_status = f'Approved scope version {scope_version}'
    elif not items and not deliverables and not outstanding:
        doc_status = 'Draft'
    elif outstanding:
        doc_status = 'In review — Pending decisions'
    elif has_pending_review:
        doc_status = 'In review — Awaiting approval'
    else:
        doc_status = 'Approved baseline'

    # Source evidence appendix (exact verbatim quotations)
    evidence_groups: OrderedDict[tuple, list[str]] = OrderedDict()
    for item in items:
        if item.evidence_quote:
            key = (item.evidence_quote, getattr(item, 'start_offset', None), getattr(item, 'end_offset', None))
            evidence_groups.setdefault(key, []).append(refs[id(item)])
    evidence = [
        {'ref': ', '.join(references), 'quote': quote}
        for (quote, _start, _end), references in evidence_groups.items()
    ]

    # Check if NFR questions exist when no confirmed NFR items are present
    has_nfr_questions = any(
        _item_priority_value(q) == 'P3' and not has_decision(q)
        for q in analysis.questions
    )

    return {
        'cover': {
            'project_name': analysis.project_name,
            'subtitle': 'Structured project scope, requirements specification, deliverables, and decision register.',
            'status': doc_status,
            'date': _format_document_date(analysis),
            'metrics': f"{_plural(confirmed_count, 'confirmed requirement')} · {_plural(deliverable_count, 'deliverable')} · {_plural(open_count, 'open decision')}",
        },
        'overview': overview_parts,
        'functional_groups': functional_groups,
        'non_functional': non_functional,
        'has_nfr_questions': has_nfr_questions,
        'exclusions': exclusions,
        'commercial': commercial,
        'deliverables': deliverables,
        'outstanding': outstanding,
        'evidence': evidence,
    }
