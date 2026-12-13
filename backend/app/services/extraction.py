import re
from unicodedata import normalize

from ..enums import ItemStatus, QuestionPriority
from ..models import Analysis, ClarificationQuestion, ExtractedItem, VagueTerm
from ..schemas.analysis import AnalysisRequest
from ..schemas.extraction import DraftItem, DraftVagueTerm, GeminiExtraction
from .evidence import Evidence, EvidenceIndex, is_tentative
from .scope import (
    QuestionCandidate, add_estimate_quantity, add_scope_gaps, missing_is_essential,
    missing_question_is_essential, requests_estimate,
)
from .vagueness import find_subjective_phrases, subjective_phrase_key


_UNSET_DETAILS = r"(?:known|set|agreed|decided|confirmed|specified|provided|defined|finali[sz]ed|scheduled)"
_UNSET = (
    r"(?:tbd|tbc|tba|undecided|unknown|pending|"
    r"(?:to be|yet to be) (?:confirmed|announced|decided|determined|scoped|scheduled|agreed)|"
    rf"not (?:yet )?{_UNSET_DETAILS})"
)
_FIELD = r"[\w][\w \-–—]{0,40}?"
_OPEN_VALUE = re.compile(
    rf"(?:^\s*{_UNSET}\s*[.!?]?\s*$"
    rf"|\b{_FIELD}\s*(?:is|are|remains?|stays?|:|=|-|–|—)\s*(?:still\s+|currently\s+)?{_UNSET}\b"
    rf"|\b{_FIELD}\s+(?:isn['’]t|aren['’]t)\s+(?:yet\s+)?{_UNSET_DETAILS}\b"
    rf"|\b{_FIELD}\s+(?:hasn['’]t|haven['’]t|has not|have not)\s+(?:yet )?(?:been )?"
    rf"{_UNSET_DETAILS}\b)", re.I,
)
_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
_NUMERIC_TOKEN = re.compile(r"\d(?:[\d.,]*\d)?")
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
_GAP_SUFFIX = re.compile(r"\s+(?:(?:is|are) )?(?:missing|unspecified|not (?:provided|specified))$", re.I)
_PROPOSED_SOLUTION = re.compile(
    r"^(?:(?:we|the (?:system|site|app)) (?:must|should) |"
    r"(?:implement|install|build|enable|integrate|add) (?!to\b))", re.I,
)
_GENERIC_QUESTION = re.compile(
    r"(?:(?:can|could|would) you (?:please )?|please )?(?:clarify(?: (?:this|that|the scope))?|"
    r"(?:give|provide|share) (?:some |any )?(?:more )?(?:details|information))"
)
_PLACEHOLDER_VALUE = re.compile(
    r"(?:important|needed|necessary|required|relevant|available|set|defined|confirmed|"
    r"agreed|flexible|fixed|unclear|unknown|undecided|pending|tbd|tbc|tba|"
    r"to be (?:discussed|confirmed|decided)|as discussed|not (?:sure|known|decided|clear)|"
    r"none specified|not specified)", re.I,
)
_SUGGESTION_LEAD = re.compile(
    r"^(?:(?:consider|optionally|also|add|build|create|implement|include|offer|provide|"
    r"support|use|enable|integrate|introduce|allow)\b[\s:,-]*)+", re.I,
)
_SUGGESTION_STOP_WORDS = {
    "a", "an", "the", "and", "or", "for", "to", "with", "from", "of", "in", "on", "by",
    "consider", "optionally", "optional", "also", "new", "add", "build", "create",
    "implement", "include", "offer", "provide", "support", "use", "enable", "integrate",
    "introduce", "allow",
}
_EXCLUSION = re.compile(
    r"\b(?:do not|don['’]t|never|avoid|exclude|skip|omit|leave out|without|no)\s+"
    r"(?:(?:include|add|build|create|develop|implement|use|provide|support|offer|need|want)\s+)?"
    r"(?:for\s+)?(?P<term>[^.!?;,\r\n]+)",
    re.I,
)
_EXCLUSION_SUFFIX = re.compile(
    r"(?P<term>[^.!?;,\r\n]+?)\s+(?:is|are|should be)?\s*"
    r"(?:out of scope|not in scope|excluded|not required|not wanted|not needed)\b",
    re.I,
)
_EXCLUSION_FILLER = {
    "add", "build", "create", "develop", "implement", "include", "need", "offer",
    "provide", "support", "use", "want", "any", "to",
}
_REVISION_CUE = re.compile(
    r"\b(?:actually|instead|rather than|no longer|not anymore|scratch that|"
    r"replace|replaced|switch to|switched to|change to|changed to)\b",
    re.I,
)
_REVISION_FILLER = {
    "actually", "instead", "rather", "than", "longer", "anymore", "scratch",
    "replace", "replaced", "switch", "switched", "change", "changed", "from", "to",
}
_WORD_EQUIVALENTS = {
    "preserve": "keep", "retain": "keep", "maintain": "keep",
    "create": "add", "build": "add", "implement": "add", "include": "add",
    "offer": "add", "provide": "add", "introduce": "add",
    "arrange": "arranged",
}


def _text_key(text: str) -> str:
    return " ".join(re.findall(r"[\w+#$£€₹¥%<>]+", normalize("NFKC", text).casefold()))


def _decision_key(label: str) -> str:
    name = _QUESTION_PREFIX.sub("", _text_key(label))
    name = re.sub(r"\b(?:due date|deadline)\b", "date", name)
    return re.sub(r"\b(?:budget (?:cap|ceiling)|spending (?:cap|limit|ceiling))\b", "budget limit", name)


def _topic_key(label: str) -> str:
    name = _GAP_SUFFIX.sub("", _decision_key(label))
    return re.sub(r"^(?:(?:the|our|project) )+", "", name)


def _named_field(quote: str) -> str:
    """Only match an explicitly named subject, keeping phase and deliverable qualifiers."""
    parts = re.split(r"\s*[:=]\s*|\s+(?:is|are)\s+", quote.strip(), flags=re.I)
    if len(parts) < 2 or not parts[-1] or re.search(r"\b(?:for|per|excluding)\b", parts[-1], re.I):
        return ""
    return _topic_key(parts[-2])


def _has_open_language(text: str) -> bool:
    """Questions, hedges and explicit placeholders are unresolved client statements."""
    return "?" in text or is_tentative(text) or bool(_OPEN_VALUE.search(text))


def _named_value(quote: str) -> str:
    match = re.search(r"(?::|=|\s+(?:is|are)\s+)\s*(?P<value>\S.*?)\s*$", quote.strip(), re.I)
    return match["value"].rstrip(" .!?") if match else ""


def _answers_named_field(quote: str) -> bool:
    value = _named_value(quote)
    return bool(value) and not _has_open_language(value) and not _PLACEHOLDER_VALUE.fullmatch(value)


def _content_words(text: str) -> set[str]:
    words = _text_key(_SUGGESTION_LEAD.sub("", text)).split()
    return {_WORD_EQUIVALENTS.get(word, word) for word in words} - _SUGGESTION_STOP_WORDS


def _excluded_terms(source: EvidenceIndex) -> list[set[str]]:
    exclusions = []
    for pattern in (_EXCLUSION, _EXCLUSION_SUFFIX):
        for match in pattern.finditer(source.source):
            evidence = Evidence(match.group(), match.start(), match.end())
            if source.is_directive(evidence):
                continue
            for term in re.split(r"\b(?:and|or)\b", match["term"], flags=re.I):
                words = _content_words(term) - _EXCLUSION_FILLER
                if words:
                    exclusions.append(words)
    return exclusions


def _superseded_records(
    records: list[DraftItem], anchors: list[Evidence | None], source: EvidenceIndex,
) -> set[int]:
    superseded = set()
    for later_index, later_anchor in enumerate(anchors):
        if later_anchor is None:
            continue
        statement = source.statement_context(later_anchor)
        if (records[later_index].status != "confirmed"
                or _has_open_language(statement.quote)
                or not _REVISION_CUE.search(statement.quote)):
            continue
        later_words = _content_words(later_anchor.quote) - _REVISION_FILLER
        for earlier_index, earlier_anchor in enumerate(anchors):
            if (earlier_anchor is None or earlier_anchor.start >= later_anchor.start
                    or records[earlier_index].category != records[later_index].category):
                continue
            earlier_words = _content_words(earlier_anchor.quote) - _REVISION_FILLER
            if earlier_words & later_words:
                superseded.add(earlier_index)
    return superseded


def _reconcile_gaps(items: list[ExtractedItem | None]) -> None:
    stated: dict[tuple[str, str], set[ExtractedItem]] = {}
    for item in items:
        if item is not None and item.evidence_quote:
            field = _named_field(item.evidence_quote)
            if field:
                stated.setdefault((item.category, field), set()).add(item)

    gaps: dict[tuple[str, str], ExtractedItem] = {}
    for index, item in enumerate(items):
        if item is None or item.status != ItemStatus.missing:
            continue
        key = (item.category, _topic_key(item.description))
        matches = stated.get(key, set())
        if matches:
            # Only an unambiguous open decision can inherit the gap's question.
            mentioned = next(iter(matches)) if len(matches) == 1 else None
            items[index] = mentioned if mentioned is not None and mentioned.status == ItemStatus.unclear else None
        else:
            items[index] = gaps.setdefault(key, item)


def _unsupported_year(text: str, reference: str, *, temporal: bool = False) -> bool:
    return bool(temporal or _DATE_CONTEXT.search(text)) and not set(_YEAR.findall(text)).issubset(
        _YEAR.findall(reference)
    )


def _unsupported_numbers(text: str, reference: str, *, exclude_years: bool = False) -> bool:
    """Reject model-written values that are not grounded in the cited evidence."""
    if exclude_years:
        text = _YEAR.sub(" ", text)
    key = lambda value: {re.sub(r"[.,]", "", token) for token in _NUMERIC_TOKEN.findall(value)}
    return not key(text).issubset(key(reference))


def _verified_item(
    draft: DraftItem, evidence: Evidence | None, conflicting: bool, source: EvidenceIndex,
) -> ExtractedItem | None:
    if evidence and source.is_directive(evidence):
        return None
    status = ItemStatus(draft.status)
    label = draft.category.replace("_", " ").capitalize()
    description = draft.missing_detail or draft.description or label
    if evidence:
        same_decision = status == ItemStatus.confirmed or _named_field(evidence.quote) == _topic_key(description)
        if status == ItemStatus.missing and same_decision and _answers_named_field(evidence.quote):
            # Recover only a quote that supplies an answer, not one that merely names the topic.
            status = ItemStatus.confirmed
        if conflicting or _has_open_language(evidence.quote):
            status = ItemStatus.unclear
    if status == ItemStatus.missing:
        evidence = None
        if _PROPOSED_SOLUTION.match(description.strip()):
            return None
        if _unsupported_numbers(description, source.source):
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


def _verified_items(
    draft: DraftItem, evidence: Evidence | None, conflicting: bool, source: EvidenceIndex,
) -> list[ExtractedItem]:
    item = _verified_item(draft, evidence, conflicting, source)
    if item is None or evidence is None or conflicting or item.status == ItemStatus.missing:
        return [] if item is None else [item]

    statements = source.statements(evidence)
    flags = [_has_open_language(span.quote) for span in statements]
    if len(statements) < 2 or not any(flags) or all(flags):
        return [item]

    split = []
    for span, provisional in zip(statements, flags, strict=True):
        statement = draft.model_copy(update={"status": "unclear" if provisional else "confirmed"})
        verified = _verified_item(statement, span, False, source)
        if verified is not None:
            if provisional:
                verified.original_description = _open_summary(verified.original_description, evidence.quote)
            else:
                verified.original_description = _confirmed_summary(verified.original_description)
            split.append(verified)
    return split or [item]


def _confirmed_summary(statement: str) -> str:
    """Turn a confirmed imperative handover into a concise requirement label."""
    match = re.fullmatch(
        r"\s*(?:(?:i|we)\s+(?:want|would like|need)\s+to\s+)?accept\s+(.+?)\s*[.!?]?\s*",
        statement, re.I,
    )
    if match is None:
        return statement
    subject = match.group(1).strip()
    verb = "are" if subject.casefold().endswith("s") else "is"
    return f"{subject[:1].upper()}{subject[1:]} {verb} required."


def _open_summary(statement: str, context: str) -> str:
    """Make a provisional preference explicit without presenting it as agreed."""
    match = re.fullmatch(
        r"\s*(.+?)\s+(?:would be|is|seems?|sounds?) (?:preferable|preferred|better|ideal)\s*[.!?]?\s*",
        statement, re.I,
    )
    if match is None:
        return statement
    subject = match.group(1).strip()
    noun = "payment provider" if re.search(r"\bpayments?\b", context, re.I) else "option"
    return f"{subject[:1].upper()}{subject[1:]} is the preferred {noun}, pending confirmation."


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
        if _unsupported_year(draft.question, context.quote) or _unsupported_numbers(
            draft.question, context.quote
        ):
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


def _fallback_question(
    item: ExtractedItem, source: EvidenceIndex, priority: QuestionPriority | None,
    conflict: frozenset[Evidence] | None,
) -> ClarificationQuestion | None:
    missing = item.status == ItemStatus.missing
    if not missing and (item.status != ItemStatus.unclear or not item.evidence_quote):
        return None
    if missing and not missing_question_is_essential(item, source.source):
        return None
    topic = _GAP_SUFFIX.sub("", " ".join(item.description.split()).rstrip("."))
    if conflict:
        alternatives = " or ".join(f"“{span.quote}”" for span in sorted(conflict, key=lambda span: span.start))
        wording = f"Which should we use for the {item.category.replace('_', ' ')} decision, {alternatives}?"
        impact = QuestionPriority.P1
    elif item.category == "budget":
        # A cost question needs an estimating decision or a budget the client actually raised.
        if missing and priority is None and not requests_estimate(source.source):
            return None
        wording = (f"What amount or range should we plan for “{topic}”?" if missing
                   else "What spending limit, if any, has been approved for this work?")
        impact = QuestionPriority.P1
    elif item.category in {"deadline", "timeline"}:
        wording = (f"What date or time window should we use for “{topic}”?" if missing
                   else f"What timing can we commit to for the milestone described as “{topic}”?")
        impact = QuestionPriority.P2
    elif missing:
        wording = topic if topic.endswith("?") else f"What should the brief specify for “{topic}”?"
        impact = QuestionPriority.P3 if item.category == "acceptance_criterion" else QuestionPriority.P1
    elif is_tentative(item.evidence_quote):
        wording = f"Should we include “{topic}” in the agreed scope or leave it as an option?"
        impact = QuestionPriority.P4
    elif _OPEN_VALUE.search(item.evidence_quote):
        wording = f"What value should we use for “{topic}”?"
        impact = QuestionPriority.P1 if requests_estimate(source.source) else QuestionPriority.P2
    elif item.category == "dependency":
        wording = f"Which prerequisite must be available to carry out “{topic}”?"
        impact = QuestionPriority.P2
    else:
        return None
    return ClarificationQuestion(question=wording, priority=min(priority or impact, impact), related_item=item)


def _question_target(items: list[ExtractedItem | None]) -> ExtractedItem | None:
    present = [item for item in items if item is not None]
    return next((item for item in present if item.status == ItemStatus.unclear), present[0] if present else None)


def _question_candidates(
    draft: GeminiExtraction, item_groups: list[list[ExtractedItem | None]],
) -> list[QuestionCandidate]:
    candidates = []
    for record, group in zip(draft.items, item_groups, strict=True):
        item = _question_target(group)
        if item is not None:
            candidates.extend((question, item) for question in record.questions)
    for general in draft.questions:
        index = general.related_item_index
        if index is None:
            candidates.append((general, None))
        else:
            item = _question_target(item_groups[index])
            if item is not None:
                candidates.append((general, item))
    return candidates


def _questions(
    candidates: list[QuestionCandidate], items: list[ExtractedItem], source: EvidenceIndex,
    conflict_groups: dict[ExtractedItem, frozenset[Evidence]],
) -> list[ClarificationQuestion]:
    open_topics: dict[str, set[ExtractedItem]] = {}
    for item in items:
        if item.status in {ItemStatus.missing, ItemStatus.unclear}:
            topic = _topic_key(item.description) if item.status == ItemStatus.missing else _named_field(item.description)
            if topic:
                open_topics.setdefault(topic, set()).add(item)

    questions: list[ClarificationQuestion] = []
    seen: dict[tuple[ExtractedItem | frozenset[Evidence] | None, str], ClarificationQuestion] = {}
    linked: set[str] = set()
    generic: dict[ExtractedItem, QuestionPriority] = {}
    addressed = set()
    # Prefer the specific item over a second, general version of the same question.
    for question, item in sorted(candidates, key=lambda pair: pair[1] is None):
        if item is not None and not missing_question_is_essential(item, source.source):
            continue
        if item is None or item.status == ItemStatus.confirmed:
            matches = open_topics.get(_topic_key(question.decision), set())
            if len(matches) == 1:
                item, = matches
        wording = question.question
        if _GENERIC_QUESTION.fullmatch(_text_key(wording)):
            if item is not None:
                generic[item] = question.priority
            continue
        group = conflict_groups.get(item) if item is not None else None
        reference = source.source if item is None else item.evidence_quote or ""
        if group:
            reference = " ".join(span.quote for span in group)
        temporal = item is not None and item.category in {"deadline", "timeline"}
        if _unsupported_year(wording, reference, temporal=temporal):
            if _unsupported_numbers(wording, reference, exclude_years=True) or not temporal or _YEAR.search(reference):
                continue
            wording = "Which year applies to the stated date?" if reference else "What is the target date?"
        elif _unsupported_numbers(wording, reference):
            continue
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
            addressed.add(scope)
    for item in items:
        conflict = conflict_groups.get(item)
        scope = conflict or item
        if scope not in addressed:
            fallback = _fallback_question(item, source, generic.get(item), conflict)
            if fallback is not None:
                questions.append(fallback)
                addressed.add(scope)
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
    superseded = _superseded_records(draft.items, anchors, source)
    conflicts = _conflicts(draft.items, anchors, source)
    item_groups: list[list[ExtractedItem | None]] = []
    saved_spans: dict[tuple[str, Evidence], ExtractedItem] = {}
    conflict_groups = {}
    for index, (record, anchor) in enumerate(zip(draft.items, anchors, strict=True)):
        if index in superseded:
            item_groups.append([])
            continue
        context = source.claim_context(anchor) if anchor else None
        group = conflicts.get((record.category, anchor)) if anchor else None
        verified = _verified_items(record, context, bool(group), source)
        record_items: list[ExtractedItem | None] = []
        for item in verified:
            if item.status == ItemStatus.missing and not missing_is_essential(item, source.source):
                continue
            if item.evidence_quote and context is not None:
                # Two alternative values in one clause can display the same original
                # wording. Keep one row and retain both drafts' question links.
                span = Evidence(item.evidence_quote, item.start_offset, item.end_offset)
                saved = saved_spans.setdefault((record.category, span), item)
                if item.status == ItemStatus.unclear:
                    saved.status = ItemStatus.unclear
                item = saved
                if group:
                    conflict_groups[item] = group
            record_items.append(item)
        item_groups.append(record_items)

    sizes = [len(group) for group in item_groups]
    items: list[ExtractedItem | None] = [item for group in item_groups for item in group]
    _reconcile_gaps(items)
    offset = 0
    item_groups = []
    for size in sizes:
        item_groups.append(items[offset:offset + size])
        offset += size
    candidates = _question_candidates(draft, item_groups)
    review_items = list(dict.fromkeys(item for item in items if item is not None))
    add_estimate_quantity(source, review_items, candidates)
    add_scope_gaps(source, review_items, candidates)

    suggestions = []
    stated = {
        _text_key(item.description)
        for index, item in enumerate(draft.items)
        if index not in superseded and item.description
    }
    stated_words = [_content_words(item.description) for item in review_items]
    source_words = _content_words(source.source)
    exclusions = _excluded_terms(source)
    for suggestion in draft.suggestions:
        key = _text_key(suggestion.description)
        proposal = key.removeprefix("consider ").removeprefix("optionally ")
        proposal_words = _content_words(proposal)
        temporal = suggestion.category in {"deadline", "timeline"}
        if (key in stated or proposal in stated or (proposal_words and proposal_words <= source_words)
                or any(excluded <= proposal_words for excluded in exclusions)
                or any(proposal_words and proposal_words <= words for words in stated_words)):
            continue
        if _unsupported_year(suggestion.description, source.source, temporal=temporal):
            continue
        suggestions.append(ExtractedItem(
            category=suggestion.category, original_description=suggestion.description,
            status=ItemStatus.suggested,
        ))
        stated.add(key)
        stated_words.append(proposal_words)
    return Analysis(
        project_name=request.project_name,
        source_text=request.source_text,
        items=review_items + suggestions,
        vague_terms=_verified_vague_terms(draft.vague_terms, source),
        questions=_questions(candidates, review_items, source, conflict_groups),
    )
