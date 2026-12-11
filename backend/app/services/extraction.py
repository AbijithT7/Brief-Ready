import re
from unicodedata import normalize

from ..enums import ItemStatus
from ..models import Analysis, ClarificationQuestion, ExtractedItem, VagueTerm
from ..schemas.analysis import AnalysisRequest
from ..schemas.extraction import DraftItem, DraftQuestion, DraftVagueTerm, GeminiExtraction
from .evidence import Evidence, EvidenceIndex
from .vagueness import find_subjective_phrases, subjective_phrase_key


_OPEN_VALUE = re.compile(
    r"(?:^|\b(?:budget|cost|cap|date|deadline|timeline|schedule)\s*(?:is|:|=)?\s*)"
    r"(?:tbd|undecided|to be (?:confirmed|decided|determined)|not yet (?:set|agreed))\b", re.I,
)
_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
_YEAR = re.compile(r"(?<![\w$£€₹¥])[12]\d{3}\b")
_DATE_CONTEXT = re.compile(
    r"\b(?:years?|dates?|deadline|q[1-4])\b|\b(?:in|by|before|after)\s+[12]\d{3}\b|"
    r"\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|"
    r"aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?=[.,\s]+\d)|"
    r"\b\d{1,2}\s+[a-z]{3,9}[,\s]+[12]\d{3}\b|\d[-/]\d", re.I,
)
_TOPIC_LABELS = {"launch date", "delivery date", "target date", "budget ceiling", "budget range"}
_QUESTION_PREFIX = re.compile(
    r"^(?:(?:what|when|which) (?:is|are)|(?:can|could) you (?:confirm|specify|provide)) "
    r"(?:(?:our|the|your) )?"
)


def _text_key(text: str) -> str:
    return " ".join(re.findall(r"[\w+#$£€₹¥%<>]+", normalize("NFKC", text).casefold()))


def _decision_key(label: str) -> str:
    name = _QUESTION_PREFIX.sub("", _text_key(label))
    name = re.sub(r"\b(?:due date|deadline)\b", "date", name)
    return re.sub(r"\b(?:budget (?:cap|ceiling)|spending (?:cap|limit|ceiling))\b", "budget limit", name)


def _unsupported_year(text: str, reference: str, *, temporal: bool = False) -> bool:
    return bool(temporal or _DATE_CONTEXT.search(text)) and not set(_YEAR.findall(text)).issubset(
        _YEAR.findall(reference)
    )


def _verified_item(
    draft: DraftItem, evidence: Evidence | None, conflicting: bool, source: EvidenceIndex,
) -> ExtractedItem | None:
    if evidence and source.is_directive(evidence):
        return None
    status = ItemStatus(draft.status)
    label = draft.category.replace("_", " ").capitalize()
    description = draft.missing_detail or draft.description or label
    if evidence and (conflicting or (
        draft.category in {"budget", "timeline", "deadline"} and _OPEN_VALUE.search(evidence.quote)
    )):
        status = ItemStatus.unclear
    if status == ItemStatus.missing:
        evidence = None
        if not set(_NUMBER.findall(description)).issubset(_NUMBER.findall(source.source)):
            description = f"{label} not specified."
    elif evidence is None:
        # Retain the contract's unverified review row without publishing an invented claim.
        status = ItemStatus.unclear
        if _text_key(description) not in _TOPIC_LABELS | {label.casefold()}:
            description = f"{label} to verify."
    else:
        # Construct the client fact from the original span. A verified quote alone
        # does not verify a model paraphrase, particularly its polarity or numbers.
        description = evidence.quote
    return ExtractedItem(
        category=draft.category,
        original_description=description,
        status=status,
        evidence_quote=evidence.quote if evidence else None,
        start_offset=evidence.start if evidence else None,
        end_offset=evidence.end if evidence else None,
    )


def _verified_vague_terms(drafts: list[DraftVagueTerm], source: EvidenceIndex) -> list[VagueTerm]:
    if not drafts:
        return []
    candidates = find_subjective_phrases(source.source)
    terms: dict[int, VagueTerm] = {}
    for draft in drafts:
        key = subjective_phrase_key(draft.term)
        matches = candidates.get(key)
        if not matches:
            continue
        context = source.find(draft.context, whole_tokens=True)
        if context is None or source.is_directive(context):
            continue
        if len(matches) > 1 and subjective_phrase_key(context.quote) == key:
            continue  # With multiple occurrences, the bare term cannot identify a context.
        if _unsupported_year(draft.question, context.quote):
            continue
        for term in matches:
            if term.start < context.start:
                continue
            if term.end <= context.end and term.start not in terms:
                terms[term.start] = VagueTerm(
                    term=term.quote, context=context.quote, question=draft.question
                )
            break
    return [terms[start] for start in sorted(terms)]


def _questions(
    draft: GeminiExtraction, items: list[ExtractedItem | None], source: EvidenceIndex,
    conflict_groups: dict[ExtractedItem, frozenset[Evidence]],
) -> list[ClarificationQuestion]:
    candidates: list[tuple[DraftQuestion, ExtractedItem | None]] = [
        (question, item)
        for record, item in zip(draft.items, items, strict=True)
        if item is not None
        for question in record.questions
    ]
    for general in draft.questions:
        index = general.related_item_index
        if index is None or items[index] is not None:
            candidates.append((general, items[index] if index is not None else None))

    questions: list[ClarificationQuestion] = []
    seen: dict[tuple[ExtractedItem | frozenset[Evidence] | None, str], ClarificationQuestion] = {}
    linked: set[str] = set()
    # Prefer the specific item over a second, general version of the same question.
    for question, item in sorted(candidates, key=lambda pair: pair[1] is None):
        wording = question.question
        group = conflict_groups.get(item) if item is not None else None
        reference = source.source if item is None else item.evidence_quote or ""
        if group:
            reference = " ".join(span.quote for span in group)
        temporal = item is not None and item.category in {"deadline", "timeline"}
        if _unsupported_year(wording, reference, temporal=temporal):
            if not temporal or _YEAR.search(reference):
                continue
            wording = "Which year applies to the stated date?" if reference else "What is the target date?"
        text = _text_key(wording)
        decision = _decision_key(question.decision)
        if item is None and (text in linked or decision in linked):
            continue
        # Two milestones can ask identically worded questions. Only verified
        # competing alternatives share decisions across different source items.
        scope = group or item
        existing = seen.get((scope, decision)) or seen.get((scope, text))
        if existing is None:
            existing = ClarificationQuestion(
                question=wording, priority=question.priority, related_item=item,
            )
            questions.append(existing)
        elif question.priority.value < existing.priority.value:
            existing.priority = question.priority
            existing.question = wording
            existing.related_item = item
        seen[scope, decision] = seen[scope, text] = existing
        if item is not None:
            linked.update((decision, text))
    return questions


def _conflicts(
    records: list[DraftItem], anchors: list[Evidence | None], source: EvidenceIndex,
) -> dict[tuple[str, Evidence], frozenset[Evidence]]:
    conflicts: dict[tuple[str, Evidence], frozenset[Evidence]] = {}
    for item, first in zip(records, anchors, strict=True):
        if first and item.conflicting_evidence_quote:
            other = source.find_claim(item.conflicting_evidence_quote)
            if not other or other == first or source.is_directive(first) or source.is_directive(other):
                continue
            group = frozenset((first, other)).union(
                conflicts.get((item.category, first), ()), conflicts.get((item.category, other), ()),
            )
            for span in group:
                conflicts[item.category, span] = group
    return conflicts


def build_analysis(request: AnalysisRequest, draft: GeminiExtraction) -> Analysis:
    source = EvidenceIndex(request.source_text)
    anchors = [source.find_claim(item.evidence_quote) for item in draft.items]
    conflicts = _conflicts(draft.items, anchors, source)
    items: list[ExtractedItem | None] = []
    saved_spans: dict[tuple[str, Evidence], ExtractedItem] = {}
    conflict_groups = {}
    for record, anchor in zip(draft.items, anchors, strict=True):
        context = source.claim_context(anchor) if anchor else None
        group = conflicts.get((record.category, anchor)) if anchor else None
        item = _verified_item(record, context, bool(group), source)
        if item is not None and item.evidence_quote and context is not None:
            # Two alternative values in one clause can display the same original
            # wording. Keep one row and retain both drafts' question links.
            saved = saved_spans.setdefault((record.category, context), item)
            if item.status == ItemStatus.unclear:
                saved.status = ItemStatus.unclear
            item = saved
            if group:
                conflict_groups[item] = group
        items.append(item)

    suggestions = []
    stated = {_text_key(item.description) for item in draft.items if item.description}
    source_words = f" {_text_key(source.source)} "
    for suggestion in draft.suggestions:
        key = _text_key(suggestion.description)
        proposal = key.removeprefix("consider ").removeprefix("optionally ")
        temporal = suggestion.category in {"deadline", "timeline"}
        if key in stated or proposal in stated or f" {proposal} " in source_words:
            continue
        if _unsupported_year(suggestion.description, source.source, temporal=temporal):
            continue
        suggestions.append(ExtractedItem(
            category=suggestion.category, original_description=suggestion.description,
            status=ItemStatus.suggested,
        ))
        stated.add(key)
    return Analysis(
        project_name=request.project_name,
        source_text=request.source_text,
        items=list(dict.fromkeys(item for item in items if item is not None)) + suggestions,
        vague_terms=_verified_vague_terms(draft.vague_terms, source),
        questions=_questions(draft, items, source, conflict_groups),
    )
