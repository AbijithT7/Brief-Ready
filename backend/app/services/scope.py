"""Recover an omitted estimating decision from explicitly agreed per-unit work."""

import re

from ..enums import ItemStatus
from ..models import ExtractedItem
from ..schemas.extraction import DraftQuestion
from .evidence import Evidence, EvidenceIndex


QuestionCandidate = tuple[DraftQuestion, ExtractedItem | None]

_STATEMENT_START = r"(?:^|(?<=[.!?;:\n]))[ \t]*"
_ESTIMATE = re.compile(
    _STATEMENT_START + r"(?:(?:(?:please|can you|could you) )?(?:quote|estimate|price) "
    r"(?:a |an |the |this\b|for\b|our |us\b)|"
    r"(?:(?:we|i) (?:need|want)|(?:please )?(?:send|give) (?:us|me)) "
    r"(?:a|an) (?:fixed[- ]price|quote|estimate|quotation)\b)", re.I,
)
_UNITS = {"listing": "listings", "entry": "entries", "record": "records", "row": "rows",
          "page": "pages", "document": "documents", "file": "files", "image": "images"}
_UNIT = "|".join(_UNITS)
_RECORD_UNITS = {"listing", "entry", "record", "row"}
_MANUAL_WORK = r"(?:manual(?:ly)? (?:review(?:ed)?|check(?:ed)?|edit(?:ed)?|proofread(?:ing)?)|proofread(?:ing)?)"
_PER_UNIT = re.compile(
    _STATEMENT_START + rf"(?P<work>(?:each|every) (?P<subject>{_UNIT}) (?:needs|requires|must be) "
    rf"(?:a |to be )?{_MANUAL_WORK}|(?:please )?{_MANUAL_WORK} (?:each|every) (?P<object>{_UNIT}))"
    r"(?=[ \t]*(?:[.!]|\r?$))", re.I | re.M,
)
_SIZE = re.compile(r"\b(?:how many|number of|counts?|counted|quantity|volume|total|size)\b", re.I)
_SEPARATE_WORK = re.compile(
    r"\b(?:ourselves|in[- ]house|already (?:proofread|reviewed|checked|edited)|"
    r"(?:skip|exclude|drop) (?:the )?(?:manual |proofreading|review))\b", re.I,
)
_POSSIBLE_QUANTITY = re.compile(
    r"\d+(?:[.,]\d+)*|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|"
    r"thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|"
    r"sixty|seventy|eighty|ninety|hundreds?|thousands?|millions?|dozens?|several|a few)\b", re.I,
)
_BUDGET_CONTEXT = re.compile(r"\b(?:budget|cost|price|pricing|spend|funding|invoice|fee|quote|estimate)\w*\b", re.I)
_SCHEDULE_CONTEXT = re.compile(
    r"\b(?:date|deadline|timeline|schedule|milestone|launch|release|ship|deliver|due|week|month|"
    r"day|soon|asap|by|before|after|go[- ]live)\b", re.I,
)
_CURRENCY_AMOUNT = re.compile(r"(?:[$£€₹¥]\s*\d|\b(?:USD|GBP|EUR|INR|CAD|AUD)\b)", re.I)
_ESTIMATE_BUDGET = re.compile(r"\b(?:budget|funding|spending (?:cap|limit)|cost ceiling)\b", re.I)
_ESTIMATE_DATE = re.compile(
    r"\b(?:deadline|due|target date|timeline|launch|schedule|asap)\b|"
    r"\b(?:by|before|on|in)\s+(?:\d|next\b|this\b|(?:mon|tues|wednes|thurs|fri|satur|sun)day\b)",
    re.I,
)
_ACCEPTANCE_CONTEXT = re.compile(
    r"\b(?:accept(?:ance)?|sign[- ]?off|approval|qa|quality|test(?:ing|ed)?|criteria|metric|"
    r"pass(?:es|ed)?|check(?:ed|list)?|review)\b", re.I,
)
_QUANTITY_CONTEXT = re.compile(r"\b(?:how many|number|quantity|count|volume|size)\b", re.I)
_TOKEN = re.compile(r"[a-z0-9]+", re.I)
_STOP_WORDS = {
    "the", "and", "for", "with", "from", "that", "this", "our", "your", "their",
    "project", "required", "requirement", "missing", "specified", "provided", "target",
    "information", "details", "date", "deadline", "timeline", "budget", "cost", "price",
    "estimate", "quote", "range", "number", "count", "quantity", "total",
}
_CONTACT_FORM = re.compile(r"\b(?:contact|enquiry|inquiry|feedback|support|volunteer)\s+forms?\b", re.I)
_CONTACT_DESTINATION = re.compile(
    r"\b(?:recipient|destination|inbox|email(?: address)?|receive|submissions? (?:go|are sent))\b", re.I,
)
_NAMED_DESTINATION = re.compile(
    r"\b(?:send|deliver|route|connect|forward)\b[^.!?\n]{0,50}\b(?:to|into)\s+(?-i:[A-Z])[\w-]+", re.I,
)
_INTEGRATION_TARGET = re.compile(
    r"\bintegrat(?:e|es|ion|ions)\b[^.!?\n]{0,50}\b(?:with|into)\s+"
    r"(?:(?:our|the|their|your|existing|current|internal|other|legacy)\s+){0,3}"
    r"(?:systems?|tools?|platforms?|software|services?)\b", re.I,
)
_INTEGRATION_TOPIC = re.compile(r"\b(?:integrat|connect|systems?|platforms?|software)\w*\b", re.I)


def requests_estimate(text: str) -> bool:
    return _ESTIMATE.search(text) is not None


def _tokens(text: str) -> set[str]:
    return {token.casefold() for token in _TOKEN.findall(text) if token.casefold() not in _STOP_WORDS}


def _related(left: str, right: str) -> bool:
    if left == right:
        return True
    return len(left) >= 5 and len(right) >= 5 and left[:5] == right[:5]


def _shares_subject(description: str, source: str) -> bool:
    wanted = _tokens(description)
    if not wanted:
        return False
    available = _tokens(source)
    return any(_related(word, other) for word in wanted for other in available)


def missing_is_essential(item: ExtractedItem, source_text: str) -> bool:
    """Keep missing rows that the confirmed scope can actually need."""
    if item.status != ItemStatus.missing:
        return True
    if item.category == "budget":
        return True
    if item.category in {"deadline", "timeline"}:
        return True
    if item.category == "acceptance_criterion":
        return bool(_ACCEPTANCE_CONTEXT.search(source_text))
    if requests_estimate(source_text) and _QUANTITY_CONTEXT.search(item.description):
        return True
    if item.category == "dependency":
        return _shares_subject(item.description, source_text)
    # Do not keep speculative provider-invented gaps outside the estimate,
    # schedule, acceptance or explicit dependency paths.
    return False


def missing_question_is_essential(item: ExtractedItem, source_text: str) -> bool:
    """Avoid asking for a gap that is neither estimate- nor delivery-critical."""
    if item.status != ItemStatus.missing:
        return True
    if item.category == "budget":
        return requests_estimate(source_text) or bool(_BUDGET_CONTEXT.search(source_text))
    if item.category in {"deadline", "timeline"}:
        return requests_estimate(source_text) or bool(_SCHEDULE_CONTEXT.search(source_text))
    if item.category == "acceptance_criterion":
        return bool(_ACCEPTANCE_CONTEXT.search(source_text))
    if requests_estimate(source_text) and _QUANTITY_CONTEXT.search(item.description):
        return True
    if item.category == "dependency":
        return _shares_subject(item.description, source_text)
    return False


def _covered(items: list[ExtractedItem], candidates: list[QuestionCandidate], pattern: re.Pattern[str]) -> bool:
    for item in items:
        if item.status == ItemStatus.missing and pattern.search(item.description):
            return True
    for question, _ in candidates:
        if pattern.search(question.question) or pattern.search(question.decision):
            return True
    return False


def _confirmed_match(source: EvidenceIndex, items: list[ExtractedItem], match: re.Match[str]) -> bool:
    evidence = Evidence(match.group(), *match.span())
    if source.is_directive(evidence):
        return False
    return any(
        item.status in {ItemStatus.confirmed, ItemStatus.unclear}
        and item.start_offset is not None and item.end_offset is not None
        and item.start_offset < match.end() and match.start() < item.end_offset
        for item in items
    )


def add_scope_gaps(
    source: EvidenceIndex, items: list[ExtractedItem], candidates: list[QuestionCandidate],
) -> None:
    """Recover only gaps that the confirmed scope makes unavoidable."""
    estimate_contexts = [
        source.statement_context(Evidence(item.evidence_quote, item.start_offset, item.end_offset))
        for item in items
        if item.status == ItemStatus.confirmed and item.evidence_quote
        and item.category in {"deliverable", "feature", "requirement"}
    ]
    if any(
        not source.is_directive(Evidence(match.group(), *match.span()))
        for context in estimate_contexts for match in _ESTIMATE.finditer(source.source, context.start, context.end)
    ):
        estimate_inputs = (
            ({"budget"}, "budget", "Budget range for the estimate",
             "What budget range should the estimate target?", "blocker", (_ESTIMATE_BUDGET, _CURRENCY_AMOUNT)),
            ({"deadline", "timeline"}, "deadline", "Target delivery date",
             "What delivery date should the estimate assume?", "schedule", (_ESTIMATE_DATE,)),
        )
        for categories, category, decision, question, impact, patterns in estimate_inputs:
            if any(item.category in categories for item in items):
                continue
            if any(
                not source.is_directive(Evidence(match.group(), *match.span()))
                for pattern in patterns for match in pattern.finditer(source.source)
            ):
                continue
            if any(pattern.search(draft.decision) or pattern.search(draft.question)
                   for draft, _ in candidates for pattern in patterns):
                continue
            gap = ExtractedItem(category=category, original_description=decision, status=ItemStatus.missing)
            items.append(gap)
            candidates.append((DraftQuestion(question=question, decision=decision, impact=impact), gap))

    contact = _CONTACT_FORM.search(source.source)
    if (contact and _confirmed_match(source, items, contact)
            and not _CONTACT_DESTINATION.search(source.source)
            and not re.search(r"\b[\w.+-]+@[\w.-]+\.\w+\b", source.source)
            and not _NAMED_DESTINATION.search(source.source)
            and not _covered(items, candidates, _CONTACT_DESTINATION)):
        gap = ExtractedItem(
            category="dependency", original_description="Form submission recipient", status=ItemStatus.missing,
        )
        items.append(gap)
        candidates.append((DraftQuestion(
            question="Which email address or inbox should receive the form submissions?",
            decision="form submission recipient", impact="blocker",
        ), gap))

    integration = _INTEGRATION_TARGET.search(source.source)
    if (integration and _confirmed_match(source, items, integration)
            and not _covered(items, candidates, _INTEGRATION_TOPIC)):
        gap = ExtractedItem(
            category="dependency", original_description="Integration target systems", status=ItemStatus.missing,
        )
        items.append(gap)
        candidates.append((DraftQuestion(
            question="Which systems must this integration connect to?",
            decision="integration target systems", impact="blocker",
        ), gap))


def _priced_units(source: EvidenceIndex, items: list[ExtractedItem]) -> dict[str, set[ExtractedItem]]:
    units: dict[str, set[ExtractedItem]] = {}
    offset = 0
    for line in source.source.splitlines(keepends=True):
        start = offset
        offset += len(line)
        # Require the price request in the same turn as the per-unit instruction.
        if not any(not source.is_directive(Evidence(m.group(), start + m.start(), start + m.end()))
                   for m in _ESTIMATE.finditer(line)):
            continue
        for match in _PER_UNIT.finditer(line):
            unit = (match["subject"] or match["object"]).lower()
            for item in items:
                if (item.status == ItemStatus.confirmed and item.evidence_quote
                        and item.start_offset < start + match.end("work")
                        and start + match.start("work") < item.end_offset):
                    units.setdefault(unit, set()).add(item)
    return units


def add_estimate_quantity(
    source: EvidenceIndex, items: list[ExtractedItem], candidates: list[QuestionCandidate],
) -> None:
    if _SIZE.search(source.source) or _SEPARATE_WORK.search(source.source):
        return
    units = _priced_units(source, items)
    if len(units) != 1:
        return
    unit, = units
    plural = _UNITS[unit]
    aliases = _RECORD_UNITS if unit in _RECORD_UNITS else {unit}
    nouns = "|".join(form for noun in sorted(aliases) for form in (noun, _UNITS[noun]))
    subject = rf"\b(?:{nouns})\b"
    quantity_topic = re.compile(
        rf"\b(?:how many|(?:number|quantity|count|volume) of|total) "
        rf"(?:(?!(?:of|per|for|in|are|is|do|will|each|every)\b)[\w-]+ ){{0,2}}{subject}|"
        rf"{subject} (?:count|quantity|volume|total)\b", re.I,
    )
    # A count can be a bare reply in a later turn. Only discount numbers clearly
    # accounted for by another decision, such as the client's budget or deadline.
    unrelated = [item for item in items if item.evidence_quote and not re.search(subject, item.evidence_quote, re.I)
                 and item.category in {"budget", "deadline", "timeline"}]
    for value in _POSSIBLE_QUANTITY.finditer(source.source):
        if not any(item.start_offset <= value.start() and value.end() <= item.end_offset for item in unrelated):
            return

    gaps = [item for item in items if item.status == ItemStatus.missing and quantity_topic.search(item.description)]
    if len(gaps) > 1:
        return  # Distinct phases or subsets need contextual analysis.
    decision = f"Number of {plural} for the estimate"
    if gaps:
        gap = gaps[0]
    else:
        gap = ExtractedItem(category="requirement", original_description=decision, status=ItemStatus.missing)
        items.append(gap)

    for index, (question, parent) in enumerate(candidates):
        if parent is not gap and parent is not None and parent not in units[unit]:
            continue
        if quantity_topic.search(question.question) or quantity_topic.search(question.decision):
            candidates[index] = (question.model_copy(update={"decision": decision, "impact": "blocker"}), gap)
    # The regular decision deduplicator prefers an existing, more specific question.
    candidates.append((DraftQuestion(
        question=f"How many {plural} should we include in the estimate?", decision=decision, impact="blocker",
    ), gap))
