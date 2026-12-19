import re
from unicodedata import normalize
from uuid import uuid4

from ..enums import ItemStatus, QuestionPriority
from ..models import Analysis, ClarificationQuestion, ExtractedItem, VagueTerm
from ..schemas.analysis import AnalysisRequest
from ..schemas.extraction import DraftItem, DraftVagueTerm, GeminiExtraction, ScopeExtraction
from .deliverables import generate as generate_deliverables, is_exclusion
from .evidence import _CONDITION, _NEW_CLAUSE, Evidence, EvidenceIndex, is_directive_text, is_tentative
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
_FIELD_SEPARATOR = re.compile(r"(?<!\d):|:(?!\d)|=|\s+(?:is|are)\s+", re.I)
_PROPOSED_SOLUTION = re.compile(
    r"^(?:(?:we|the (?:system|site|app)) (?:must|should) |"
    r"(?:implement|install|build|enable|integrate|add) (?!to\b))", re.I,
)
_GENERIC_QUESTION = re.compile(
    r"(?:(?:can|could|would) you (?:please )?|please )?(?:clarify(?: (?:this|that|the scope))?|"
    r"(?:give|provide|share) (?:some |any )?(?:more )?(?:details|information))"
    r"|what (?:are the acceptance criteria|should we know)"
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
    r"\b(?:actually|instead|rather than|no longer|not anymore|scratch that|forget that|disregard that|"
    r"replace|replaced|replacing|switch(?:ed|ing)?\s+(?:from|to)|chang(?:e|ed|ing)\s+(?:from|to)|"
    r"mov(?:e|ed|ing)\s+(?:from|to)|swap(?:ped|ping)?)\b",
    re.I,
)
_STRONG_REVISION_CUE = re.compile(
    r"\b(?:instead|rather than|no longer|not anymore|scratch that|forget that|disregard that|"
    r"replace|replaced|replacing|switch(?:ed|ing)?\s+(?:from|to)|chang(?:e|ed|ing)\s+(?:from|to)|"
    r"mov(?:e|ed|ing)\s+(?:from|to)|swap(?:ped|ping)?)\b",
    re.I,
)
_ADDITIVE_CUE = re.compile(
    r"\b(?:also|as well|too|plus|in addition|another|along with|add|include)\b",
    re.I,
)
_VAGUE_REPLACEMENT = re.compile(
    r"\b(?:something else|another (?:one|option|provider|tool|service|platform|system|vendor|way|choice)|"
    r"a different (?:one|option|provider|tool|service|platform|system|vendor|way)|"
    r"different (?:provider|tool|option)|other (?:option|provider))\b",
    re.I,
)
_BINARY_REPLACEMENT_PATTERNS = (
    re.compile(r"\breplac(?:e|ed|ing)\s+(?P<old>.+?)\s+(?:with|by)\s+(?P<new>.+?)(?:[.!?;\n]|$)", re.I),
    re.compile(r"\bswitch(?:ed|ing)?\s+from\s+(?P<old>.+?)\s+to\s+(?P<new>.+?)(?:[.!?;\n]|$)", re.I),
    re.compile(r"\bchang(?:e|ed|ing)\s+from\s+(?P<old>.+?)\s+to\s+(?P<new>.+?)(?:[.!?;\n]|$)", re.I),
    re.compile(r"\bmov(?:e|ed|ing)\s+from\s+(?P<old>.+?)\s+to\s+(?P<new>.+?)(?:[.!?;\n]|$)", re.I),
    re.compile(r"\bswap(?:ped|ping)?\s+(?P<old>.+?)\s+(?:for|with|to)\s+(?P<new>.+?)(?:[.!?;\n]|$)", re.I),
    re.compile(r"(?P<new>.+?)\s+(?:instead of|rather than)\s+(?P<old>.+?)(?:[.!?;\n]|$)", re.I),
)
_EXCLUSION_REVISION_CUE = re.compile(
    r"\b(?:actually|instead|no longer|not anymore|scratch|forget|drop|remove|skip|omit|exclude)\b",
    re.I,
)
_EXCLUSIVE_DOMAINS = {
    "payment_provider": {
        "stripe", "razorpay", "paypal", "square", "braintree", "adyen",
        "paytm", "cashfree", "mollie", "klarna", "paddle",
    },
    "cms": {
        "wordpress", "webflow", "shopify", "wix", "squarespace", "drupal",
        "ghost", "contentful", "sanity", "strapi",
    },
    "auth_provider": {"auth0", "cognito", "okta", "clerk"},
    "hosting": {"vercel", "netlify", "heroku", "aws", "gcp", "azure", "render", "railway"},
    "database": {"postgresql", "postgres", "mysql", "sqlite", "mongodb", "dynamodb", "firestore"},
    "email_service": {"sendgrid", "mailgun", "postmark", "ses", "resend", "mailchimp"},
}
_CONCRETE_VISUAL_OR_CONFIG_SUBJECTS = {
    "logo", "header", "footer", "font", "palette", "theme", "calendar", "gallery",
    "checkout", "domain", "currency", "timezone", "language", "headline", "tagline",
}
_COLOR_MODIFIERS = {
    "red", "blue", "green", "yellow", "black", "white", "navy", "gold",
    "silver", "orange", "purple", "pink", "grey", "gray", "dark", "light",
}
_GENERIC_TERMINOLOGY = {
    "page", "pages", "site", "website", "app", "application", "system", "portal",
    "platform", "tool", "tools", "service", "services", "feature", "features",
    "requirement", "requirements", "deliverable", "deliverables", "section", "sections",
    "module", "modules", "component", "components", "screen", "screens", "view", "views",
    "form", "forms", "item", "items", "thing", "things", "option", "options",
    "part", "parts", "work", "project", "data", "user", "users", "client", "clients",
    "admin", "support", "design", "content", "text", "copy", "info", "information",
    "detail", "details", "process", "flow", "workflow", "list", "integration",
    "integrations", "layout", "experience", "interface", "capability", "capabilities",
    "provider", "providers", "payment", "payments", "use", "make", "set", "keep",
}
_QUALIFIER_WORDS = {
    "pilot", "rollout", "mvp", "beta", "alpha", "phase", "subscription", "subscriptions",
    "donation", "donations", "recurring", "one-time", "wholesale", "retail",
    "mobile", "desktop", "admin", "customer", "customers", "internal", "public",
}
_REVISION_FILLER = {
    "actually", "instead", "rather", "than", "longer", "anymore", "scratch", "forget",
    "disregard", "replace", "replaced", "replacing", "switch", "switched", "switching",
    "change", "changed", "changing", "move", "moved", "moving", "swap", "swapped",
    "swapping", "from", "to", "with", "by", "that", "let", "lets", "we", "use", "it",
}
_WORD_EQUIVALENTS = {
    "preserve": "keep", "retain": "keep", "maintain": "keep",
    "create": "add", "build": "add", "implement": "add", "include": "add",
    "offer": "add", "provide": "add", "introduce": "add",
    "arrange": "arranged",
}
_PRESERVATION_REQUEST = re.compile(
    r"^\s*(?:please\s+)?(?:keep|retain|preserve|maintain|reuse|re-use)\b", re.I,
)
_DATA_OPERATION_REQUEST = re.compile(
    r"^\s*(?:please\s+)?(?:import|migrate|sync|synchroni[sz]e|export|upload|load|ingest|"
    r"backfill|convert|transfer|process)\b", re.I,
)
_DELIVERABLE_REQUEST = re.compile(
    r"^\s*(?:please\s+)?(?:design|deliver|produce|prepare|build|create|migrate|move|transfer)\b",
    re.I,
)
_OPTIONAL_CAPABILITY_REQUEST = re.compile(
    r"^\s*(?:maybe|perhaps|ideally|preferably|possibly)\s+"
    r"(?:add|include|support|enable|offer|integrate|allow|introduce)\b", re.I,
)
_EXPLICIT_EXCLUSION_REQUEST = re.compile(
    r"^\s*(?:please\s+)?(?:do not|don't|never|exclude|omit|skip)\b", re.I,
)
_SPEAKER_PREFIX = re.compile(r"^\s*[A-Z][A-Za-z .'()\-]{0,30}:\s+")
_DEFINITION_CUE = re.compile(r"\bby\s+(?P<term>[^.!?;\r\n]{1,40}?)\s+we\s+mean\b", re.I)
_SCOPE_MODIFICATION = re.compile(
    r"\b(?:change|update|adjust|reduce|increase|shorten|extend|move|raise|lower|revise|shift|push)\s+"
    r"(?P<target>[^.!?;,]+?)\s+(?:to|from|by)\s+\S", re.I,
)
_SCOPE_REMOVAL = re.compile(r"\b(?:remove|drop|no longer need|no longer include)\s+([^.!?;,]+)", re.I)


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
    parts = _FIELD_SEPARATOR.split(quote.strip())
    if len(parts) < 2 or not parts[-1].strip() or re.search(r"\b(?:for|per|excluding)\b", parts[-1], re.I):
        return ""
    return _topic_key(parts[-2])


def _has_open_language(text: str) -> bool:
    """Questions, hedges and explicit placeholders are unresolved client statements."""
    return "?" in text or is_tentative(text) or bool(_OPEN_VALUE.search(text))


def _normalize_category(category: str, quote: str) -> str:
    """Apply classification rules that should not depend on provider wording."""
    text = quote.strip()
    if not text:
        return category
    excluded = bool(_EXPLICIT_EXCLUSION_REQUEST.search(text)) or bool(
        re.search(r"\bout of scope\b", text, re.I)
    )
    if excluded and category not in {"deadline", "timeline", "budget"}:
        return "exclusion"
    if category in {"requirement", "objective", "preference", "feature", "deliverable", "content",
                    "design", "usability"} and _PRESERVATION_REQUEST.search(text):
        return "constraint"
    if category == "content" and _DATA_OPERATION_REQUEST.search(text):
        return "requirement"
    if category in {"requirement", "feature", "content", "objective"} and _DELIVERABLE_REQUEST.search(text):
        return "deliverable"
    if category in {"requirement", "preference", "objective"} and _OPTIONAL_CAPABILITY_REQUEST.search(text):
        return "feature"
    return category


def _soft_vagueness_only(text: str) -> bool:
    """True when a subjective term is the only unresolved aspect of a firm request."""
    candidates = find_subjective_phrases(text)
    if not candidates:
        return False
    concepts = {_VAGUE_CONCEPT_GROUP.get(key, key) for key in candidates}
    return not concepts.intersection({"timeline", "budget"})


def _is_definition_statement(text: str) -> bool:
    return bool(_DEFINITION_CUE.search(text) and _METRIC_QUANTIFIER.search(text))


def _named_value(quote: str) -> str:
    parts = _FIELD_SEPARATOR.split(quote.strip())
    return parts[-1].strip().rstrip(" .!?") if len(parts) > 1 else ""


def _answers_named_field(quote: str) -> bool:
    value = _named_value(quote)
    return bool(value) and not _has_open_language(value) and not _PLACEHOLDER_VALUE.fullmatch(value)


def _content_words(text: str) -> set[str]:
    words = _text_key(_SUGGESTION_LEAD.sub("", text)).split()
    return {_WORD_EQUIVALENTS.get(word, word) for word in words} - _SUGGESTION_STOP_WORDS


def _exclusion_spans(source: EvidenceIndex) -> list[tuple[set[str], Evidence]]:
    exclusions = []
    for pattern in (_EXCLUSION, _EXCLUSION_SUFFIX):
        for match in pattern.finditer(source.source):
            evidence = Evidence(match.group(), match.start(), match.end())
            if source.is_directive(evidence):
                continue
            for term in re.split(r"\b(?:and|or)\b", match["term"], flags=re.I):
                words = _content_words(term) - _EXCLUSION_FILLER
                if words:
                    exclusions.append((words, evidence))
    return exclusions


def _extract_binary_replacement(text: str) -> tuple[str, str] | None:
    """Return (old_target, new_target) when a statement names both sides of a replacement."""
    for pattern in _BINARY_REPLACEMENT_PATTERNS:
        match = pattern.search(text)
        if match:
            old = match.group("old").strip(" .!?;,")
            new = match.group("new").strip(" .!?;,")
            if old and new:
                return old, new
    return None


def _is_revision_statement(statement_text: str) -> bool:
    """Distinguish real revisions from additive 'actually, also...' statements."""
    if _STRONG_REVISION_CUE.search(statement_text):
        return True
    if re.search(r"\bactually\b", statement_text, re.I):
        return not _ADDITIVE_CUE.search(statement_text)
    return False


def _distinctive_tokens(text: str) -> set[str]:
    words = _content_words(text) - _REVISION_FILLER - _EXCLUSION_FILLER
    return words - _GENERIC_TERMINOLOGY


def _domain_hits(text: str) -> dict[str, set[str]]:
    tokens = set(re.findall(r"[a-z0-9][a-z0-9._-]*", normalize("NFKC", text).casefold()))
    hits: dict[str, set[str]] = {}
    for domain, entities in _EXCLUSIVE_DOMAINS.items():
        matched = tokens & entities
        if matched:
            hits[domain] = matched
    return hits


def _qualifiers(text: str) -> set[str]:
    tokens = set(re.findall(r"[a-z0-9-]+", normalize("NFKC", text).casefold()))
    return tokens & _QUALIFIER_WORDS


def _qualifiers_compatible(left: str, right: str) -> bool:
    lq, rq = _qualifiers(left), _qualifiers(right)
    if not lq or not rq:
        return True
    return lq == rq


_ANAPHORIC_CLAUSE = re.compile(
    r"^\s*(?:it|that|this|they|which)\b|\b(?:we|i|you)\s+can\s+discuss\b", re.I,
)


def constraint_clause_category(text: str) -> str | None:
    """Identify an independent constraint/decision category for a single clause."""
    stripped = text.strip()
    if not stripped or _ANAPHORIC_CLAUSE.search(stripped):
        return None
    if is_exclusion_text(stripped) and (
        _EXPLICIT_EXCLUSION_REQUEST.search(stripped) or re.search(r"\bout of scope\b", stripped, re.I)
    ):
        return "exclusion"
    if re.search(r"\b(?:budget|spending\s+(?:cap|limit|ceiling)|price\s+cap|cost\s+cap)\b", stripped, re.I):
        return "budget"
    if re.search(r"\b(?:deadline|due\s+date|target\s+date|launch\s+date|delivery\s+date)\b", stripped, re.I) or (
        re.search(r"\b(?:timeline|schedule|launch|deliver|go live)\b", stripped, re.I)
        and _DATE_CONTEXT.search(stripped)
    ):
        return "deadline"
    if re.search(r"\b(?:timeline|schedule)\b", stripped, re.I) and re.search(
        r"\d|\b(?:weeks?|months?|days?|quarters?|q[1-4])\b", stripped, re.I,
    ):
        return "timeline"
    if _PRESERVATION_REQUEST.search(stripped) or re.search(
        r"\b(?:only\s+support|support\s+\w+\s+only)\b", stripped, re.I,
    ):
        return "constraint"
    return None


def split_independent_constraints(text: str) -> list[tuple[str, str, str]]:
    """Split a statement into [(clause, trailing_separator, category)] when 2+ independent constraints exist."""
    if not text or _CONDITION.search(text):
        return []
    boundaries = list(_NEW_CLAUSE.finditer(text))
    if not boundaries:
        return []
    parts: list[tuple[str, str, str]] = []
    cursor = 0
    for match in boundaries:
        clause = text[cursor:match.start()]
        sep = text[match.start():match.end()]
        cat = constraint_clause_category(clause)
        if cat is None:
            return []
        parts.append((clause, sep, cat))
        cursor = match.end()
    tail = text[cursor:]
    tail_cat = constraint_clause_category(tail)
    if tail_cat is None:
        return []
    parts.append((tail, "", tail_cat))
    if len({cat for _, _, cat in parts}) < 2:
        return []
    return parts


def _item_slot(item: ExtractedItem, text: str) -> tuple[str, str] | None:
    """Identify a single-value decision slot when one is unambiguously present."""
    parts = split_independent_constraints(text)
    if parts and item.category in {"budget", "deadline", "timeline"}:
        matching = [clause for clause, _, cat in parts if cat == item.category]
        if len(matching) == 1:
            text = matching[0]
    named = _named_field(text)
    if named:
        return ("named", named)
    hits = _domain_hits(text)
    if len(hits) == 1:
        domain, _ = next(iter(hits.items()))
        return ("domain", domain)
    if item.category == "budget" or (
        item.category not in {"deadline", "timeline"}
        and re.search(r"\b(?:budget|spending cap|spending limit|price cap|cost cap)\b", text, re.I)
    ):
        return ("slot", "budget")
    if item.category in {"deadline", "timeline"} and (
        _DATE_CONTEXT.search(text) or re.search(r"\b(?:launch|go live|ship|deliver|deadline|due|target date)\b", text, re.I)
    ):
        subject_words = _distinctive_tokens(text) - {"launch", "live", "go", "ship", "deliver", "deadline", "due", "target", "date", "by", "on", "in"}
        # Keep distinct deliverable deadlines separate (e.g., posters vs proofs).
        if not subject_words or any(w in _QUALIFIER_WORDS for w in subject_words):
            return ("slot", "deadline")
    words = _content_words(text) - _REVISION_FILLER
    subjects = words & _CONCRETE_VISUAL_OR_CONFIG_SUBJECTS
    if len(subjects) == 1:
        return ("subject", next(iter(subjects)))
    return None


def _slot_values_conflict(left: ExtractedItem, right: ExtractedItem) -> bool:
    left_text = left.evidence_quote or left.description
    right_text = right.evidence_quote or right.description
    if not _qualifiers_compatible(left_text, right_text):
        return False
    left_hits = _domain_hits(left_text)
    right_hits = _domain_hits(right_text)
    for domain in set(left_hits) & set(right_hits):
        if left_hits[domain] != right_hits[domain]:
            return True
    left_parts = split_independent_constraints(left_text)
    if left_parts and not split_independent_constraints(right_text):
        return any(
            _slot_values_conflict(
                ExtractedItem(category=cat, original_description=clause, status=left.status), right,
            )
            for clause, _, cat in left_parts
        )
    slot_l = _item_slot(left, left_text)
    slot_r = _item_slot(right, right_text)
    if slot_l and slot_l == slot_r:
        if slot_l[0] == "named":
            return _text_key(_named_value(left_text)) != _text_key(_named_value(right_text))
        if slot_l[0] == "subject":
            left_mods = (_content_words(left_text) - _REVISION_FILLER) & _COLOR_MODIFIERS
            right_mods = (_content_words(right_text) - _REVISION_FILLER) & _COLOR_MODIFIERS
            if left_mods and right_mods and left_mods != right_mods:
                return True
            left_nums = set(_NUMERIC_TOKEN.findall(left_text))
            right_nums = set(_NUMERIC_TOKEN.findall(right_text))
            if left_nums and right_nums and left_nums != right_nums:
                return True
            return False
        return _text_key(left_text) != _text_key(right_text)
    return False


def _matches_old_target(old_phrase: str, item_text: str) -> bool:
    old_key = _text_key(old_phrase)
    item_key = _text_key(item_text)
    if not old_key or not item_key:
        return False
    old_distinct = _distinctive_tokens(old_phrase)
    item_distinct = _distinctive_tokens(item_text)
    if old_distinct:
        return old_distinct.issubset(item_distinct)
    # Multi-word phrases made of generic words (e.g. "contact form") must match the full phrase.
    return len(old_key.split()) >= 2 and old_key in item_key


def _excluded_terms_in_text(text: str) -> list[set[str]]:
    terms: list[set[str]] = []
    for pattern in (_EXCLUSION, _EXCLUSION_SUFFIX):
        for match in pattern.finditer(text):
            for chunk in re.split(r"\b(?:and|or)\b", match["term"], flags=re.I):
                words = _content_words(chunk) - _EXCLUSION_FILLER - _REVISION_FILLER
                if words:
                    terms.append(words)
    return terms


def compare_scope_requirement(
    previous: ExtractedItem, proposed: ExtractedItem, statement: str,
) -> str | None:
    """Apply the extraction revision rules to a requirement from an approved version."""
    old = previous.description
    new = proposed.description
    if _text_key(old) == _text_key(new):
        return "unchanged"
    binary = _extract_binary_replacement(statement)
    if binary and not is_exclusion(previous) and _matches_old_target(binary[0], old):
        return "replaced"
    if is_exclusion_text(old) and not is_exclusion(proposed):
        if any(words and words <= _content_words(new) for words in _excluded_terms_in_text(old)):
            return "contradiction"
    removal = _SCOPE_REMOVAL.search(statement)
    exclusions = _excluded_terms_in_text(statement)
    if removal:
        exclusions.append(_distinctive_tokens(removal[1]))
    if not is_exclusion(previous):
        for words in exclusions:
            if words and words <= _content_words(old):
                if _distinctive_tokens(old) - words:
                    return "uncertain"  # The exclusion may only affect part of the requirement.
                if _EXCLUSION_REVISION_CUE.search(statement) or re.search(r"\bout of scope\b", statement, re.I):
                    return "removed"
                return "contradiction"
    modification = _SCOPE_MODIFICATION.search(statement)
    if modification and _matches_old_target(modification["target"], old):
        return "modified"
    # An explicit correction can change a count on the same requirement even when
    # the requirement has no named slot such as a budget or deadline.
    if _is_revision_statement(statement) and not binary:
        old_counts, new_counts = _NUMERIC_TOKEN.findall(old), _NUMERIC_TOKEN.findall(new)
        if len(old_counts) == len(new_counts) == 1 and old_counts != new_counts:
            old_pattern = _text_key(_NUMERIC_TOKEN.sub(" count ", old))
            new_pattern = _text_key(_NUMERIC_TOKEN.sub(" count ", new)).removeprefix("actually ")
            if old_pattern == new_pattern:
                return "modified"
    if _slot_values_conflict(previous, proposed):
        if _is_revision_statement(statement) and not binary:
            return "modified"
        if not _ADDITIVE_CUE.search(statement) and not re.search(r"\b(?:both|either)\b", statement, re.I):
            return "contradiction"
    return None


def has_scope_override(statement: str) -> bool:
    return bool(
        _extract_binary_replacement(statement) or _is_revision_statement(statement)
        or _EXCLUSION_REVISION_CUE.search(statement) or re.search(r"\bout of scope\b", statement, re.I)
    )


def requests_scope_revision(statement: str) -> bool:
    return bool(_is_revision_statement(statement) or _SCOPE_MODIFICATION.search(statement)
                or _SCOPE_REMOVAL.search(statement))


def _mark_conflict(
    items: list[ExtractedItem],
    conflict_groups: dict[ExtractedItem, frozenset[Evidence]],
    conflict_type: str,
) -> None:
    spans = frozenset(
        Evidence(it.evidence_quote, it.start_offset, it.end_offset)
        for it in items
        if it.evidence_quote and it.start_offset is not None and it.end_offset is not None
    )
    if len(spans) < 2:
        return
    merged = spans.union(*(conflict_groups.get(it, ()) for it in items))
    peers = [item for item, group in conflict_groups.items() if group & merged]
    merged = merged.union(*(conflict_groups[item] for item in peers))
    quotes = [span.quote for span in sorted(merged, key=lambda s: s.start)]
    for it in dict.fromkeys([*items, *peers]):
        it.status = ItemStatus.unclear
        conflict_groups[it] = merged
        it.revision_context = {
            "type": conflict_type,
            "related_quotes": [q for q in quotes if q != it.evidence_quote],
        }


def _omitted_superseded_quotes(
    later: ExtractedItem,
    later_slot: tuple[str, str] | None,
    source: EvidenceIndex,
) -> list[str] | None:
    """Recover earlier source statements in the same exclusive slot when the provider omitted them."""
    if later_slot is None or later.start_offset is None:
        return None
    prefix = source.source[:later.start_offset]
    if not prefix.strip():
        return None
    kind, name = later_slot
    later_text = later.evidence_quote or later.description
    matched_quotes: list[str] = []
    if kind == "domain":
        entities = _EXCLUSIVE_DOMAINS.get(name, set())
        later_hits = _domain_hits(later_text).get(name, set())
        other_entities = entities - later_hits
        if not other_entities:
            return None
        pattern = re.compile(r"\b(?:" + "|".join(re.escape(e) for e in sorted(other_entities)) + r")\b", re.I)
        for match in pattern.finditer(prefix):
            span = Evidence(match.group(), match.start(), match.end())
            if source.is_directive(span):
                continue
            stmt = source.statement_context(span).quote.strip()
            if stmt and stmt not in matched_quotes:
                matched_quotes.append(stmt)
    elif kind == "subject":
        later_mods = (_content_words(later_text) - _REVISION_FILLER) & _COLOR_MODIFIERS
        if not later_mods:
            return None
        pattern = re.compile(rf"\b{re.escape(name)}\b", re.I)
        for match in pattern.finditer(prefix):
            span = Evidence(match.group(), match.start(), match.end())
            if source.is_directive(span):
                continue
            stmt = source.statement_context(span).quote.strip()
            stmt_mods = (_content_words(stmt) - _REVISION_FILLER) & _COLOR_MODIFIERS
            if stmt_mods and stmt_mods != later_mods and stmt not in matched_quotes:
                matched_quotes.append(stmt)
    elif kind == "slot" and name == "budget":
        pattern = re.compile(r"\b(?:budget|spending cap|spending limit|price cap|cost cap)\b", re.I)
        for match in pattern.finditer(prefix):
            span = Evidence(match.group(), match.start(), match.end())
            if source.is_directive(span):
                continue
            stmt = source.statement_context(span).quote.strip()
            if stmt and _qualifiers_compatible(stmt, later_text) and stmt not in matched_quotes:
                matched_quotes.append(stmt)
    return matched_quotes or None


def _resolve_revisions_and_conflicts(
    items: list[ExtractedItem | None],
    source: EvidenceIndex,
    conflict_groups: dict[ExtractedItem, frozenset[Evidence]],
) -> set[ExtractedItem]:
    """Conservatively resolve explicit revisions, partial exclusions, contradictions, and uncertain changes."""
    ordered = sorted(
        (
            it for it in dict.fromkeys(items)
            if it is not None and it.evidence_quote and it.start_offset is not None and it.end_offset is not None
        ),
        key=lambda it: (it.start_offset, it.end_offset),
    )
    superseded: set[ExtractedItem] = set()
    revision_chains: dict[ExtractedItem, list[str]] = {}

    def record_supersession(winner: ExtractedItem, target: ExtractedItem, rev_type: str) -> None:
        superseded.add(target)
        prior_chain = revision_chains.get(target, [])
        chain = [*prior_chain, target.evidence_quote]
        existing = revision_chains.get(winner, [])
        for quote in chain:
            if quote and quote not in existing:
                existing.append(quote)
        revision_chains[winner] = existing
        winner.revision_context = {
            "type": rev_type,
            "superseded_quotes": list(existing),
        }

    for idx, later in enumerate(ordered):
        if later in superseded:
            continue
        later_span = Evidence(later.evidence_quote, later.start_offset, later.end_offset)
        stmt = source.statement_context(later_span)
        stmt_quote = stmt.quote
        active_earlier = [
            it for it in ordered[:idx]
            if it not in superseded and it.start_offset < later.start_offset
        ]

        # 1. Explicit exclusions & partial exclusions.
        if is_exclusion(later) or is_exclusion_text(later.evidence_quote):
            excluded_term_sets = _excluded_terms_in_text(later.evidence_quote) or _excluded_terms_in_text(stmt_quote)
            if not excluded_term_sets:
                continue
            has_rev_cue = bool(_EXCLUSION_REVISION_CUE.search(stmt_quote))
            tentative_excl = later.status == ItemStatus.unclear or _has_open_language(stmt_quote)
            for earlier in active_earlier:
                if is_exclusion(earlier):
                    continue
                earlier_words = _content_words(earlier.evidence_quote) - _EXCLUSION_FILLER - _REVISION_FILLER
                if not earlier_words:
                    continue
                for excluded_words in excluded_term_sets:
                    if not (earlier_words & excluded_words):
                        continue
                    if excluded_words <= earlier_words and earlier_words == excluded_words:
                        if has_rev_cue and not tentative_excl and later.status == ItemStatus.confirmed:
                            record_supersession(later, earlier, "exclusion_revision")
                        else:
                            _mark_conflict([earlier, later], conflict_groups, "contradiction")
                    elif excluded_words < earlier_words:
                        # Unsplit compound item containing both excluded and non-excluded work: never discard!
                        _mark_conflict([earlier, later], conflict_groups, "partial_exclusion_conflict")
                    break
            continue

        # 2. Explicit or ambiguous replacement / revision statements.
        binary = _extract_binary_replacement(later.evidence_quote) or _extract_binary_replacement(stmt_quote)
        is_revision = binary is not None or _is_revision_statement(stmt_quote)
        if is_revision:
            is_uncertain = (
                later.status == ItemStatus.unclear
                or _has_open_language(stmt_quote)
                or bool(_VAGUE_REPLACEMENT.search(stmt_quote))
            )
            candidates: list[ExtractedItem] = []
            later_slot = None
            if binary is not None:
                old_phrase, _new_phrase = binary
                candidates = [
                    it for it in active_earlier
                    if not is_exclusion(it) and _matches_old_target(old_phrase, it.evidence_quote)
                ]
            else:
                later_slot = _item_slot(later, later.evidence_quote) or _item_slot(later, stmt_quote)
                if later_slot is not None:
                    candidates = [
                        it for it in active_earlier
                        if not is_exclusion(it) and _slot_values_conflict(it, later)
                    ]

            if is_uncertain:
                later.status = ItemStatus.unclear
                if candidates:
                    _mark_conflict([*candidates, later], conflict_groups, "uncertain_revision")
                else:
                    later.revision_context = {"type": "uncertain_revision", "related_quotes": []}
                continue

            if len(candidates) == 1:
                record_supersession(later, candidates[0], "replacement")
            elif len(candidates) > 1:
                # Multiple distinct candidates without an explicit disambiguator: preserve and flag.
                distinct_quotes = {_text_key(c.evidence_quote) for c in candidates}
                if len(distinct_quotes) == 1:
                    for c in candidates:
                        record_supersession(later, c, "replacement")
                else:
                    _mark_conflict([*candidates, later], conflict_groups, "uncertain_revision")
            elif binary is not None:
                old_phrase, _ = binary
                prefix = Evidence(source.source[:stmt.start], 0, stmt.start)
                earlier_quotes = list(dict.fromkeys(
                    span.quote for span in source.statements(prefix)
                    if not source.is_directive(span) and not _has_open_language(span.quote)
                    and not is_exclusion_text(span.quote) and _matches_old_target(old_phrase, span.quote)
                    and re.search(r"\b(?:use|add|include|keep|implement|must|will|required)\b", span.quote, re.I)
                ))
                if len(earlier_quotes) == 1:
                    revision_chains[later] = earlier_quotes
                    later.revision_context = {"type": "replacement", "superseded_quotes": earlier_quotes}
                elif earlier_quotes:
                    later.status = ItemStatus.unclear
                    later.revision_context = {"type": "uncertain_revision", "related_quotes": earlier_quotes}
            else:
                omitted = _omitted_superseded_quotes(later, later_slot, source)
                if omitted and len(omitted) == 1:
                    later.revision_context = {
                        "type": "replacement",
                        "superseded_quotes": omitted,
                    }
                elif omitted and len(omitted) > 1:
                    later.status = ItemStatus.unclear
                    later.revision_context = {
                        "type": "uncertain_revision",
                        "related_quotes": omitted,
                    }
                elif re.search(r"\b(?:instead|scratch that|forget that|disregard that)\b", stmt_quote, re.I):
                    # Anaphoric "instead" with no identifiable target: preserve earlier items and flag this statement.
                    later.status = ItemStatus.unclear
                    later.revision_context = {"type": "uncertain_revision", "related_quotes": []}
            continue

        # 3. Contradictions between independent confirmed statements sharing an exclusive slot.
        if later.status != ItemStatus.confirmed or _has_open_language(stmt_quote):
            continue
        if _ADDITIVE_CUE.search(stmt_quote) or re.search(r"\b(?:both|either)\b", stmt_quote, re.I):
            continue
        for earlier in active_earlier:
            prior_contradiction = (earlier.revision_context or {}).get("type") == "contradiction"
            if (earlier.status != ItemStatus.confirmed and not prior_contradiction) or is_exclusion(earlier):
                continue
            earlier_stmt = source.statement_context(
                Evidence(earlier.evidence_quote, earlier.start_offset, earlier.end_offset)
            )
            if earlier_stmt == stmt:
                continue
            if _slot_values_conflict(earlier, later):
                _mark_conflict([earlier, later], conflict_groups, "contradiction")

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
    category = draft.category
    label = draft.category.replace("_", " ").capitalize()
    description = draft.missing_detail or draft.summary or draft.description or label
    if evidence:
        same_decision = status == ItemStatus.confirmed or _named_field(evidence.quote) == _topic_key(description)
        if status == ItemStatus.missing and same_decision and _answers_named_field(evidence.quote):
            # Recover only a quote that supplies an answer, not one that merely names the topic.
            status = ItemStatus.confirmed
        if conflicting or _has_open_language(evidence.quote):
            status = ItemStatus.unclear
        elif status == ItemStatus.unclear and draft.questions and _soft_vagueness_only(evidence.quote):
            # A firm request with a subjective adjective is confirmed work; the
            # adjective itself is tracked as a vague term.
            status = ItemStatus.confirmed
    if status == ItemStatus.missing:
        evidence = None
        if _PROPOSED_SOLUTION.match(description.strip()):
            return None
        if _unsupported_numbers(description, source.source):
            description = f"{label} not specified."
    elif evidence is None:
        # Never promote unverified content to confirmed, and never fabricate quotes or offsets.
        # Preserve meaningful summary context for human review.
        status = ItemStatus.unclear
        summary = draft.summary or draft.missing_detail or draft.description
        if summary and is_directive_text(summary):
            summary = None
        if not summary and draft.evidence_quote and draft.evidence_quote.strip():
            candidate_quote = draft.evidence_quote.strip()
            if not is_directive_text(candidate_quote):
                summary = candidate_quote
        if not summary and draft.questions:
            summary = draft.questions[0].decision
        description = summary.strip() if summary and summary.strip() else f"{label} (unverified — review required)."
    else:
        # Construct the client fact from the original span. A verified quote alone
        # does not verify a model paraphrase, particularly its polarity or numbers.
        description = evidence.quote
        category = _normalize_category(category, evidence.quote)
        field = _named_field(evidence.quote)
        if category in {"requirement", "constraint", "timeline"} and (
            re.search(r"\b(?:cutoff|deadline|due date|launch date|delivery date)$", field)
            and (_DATE_CONTEXT.search(evidence.quote) or re.search(r"\b\d{1,2}:\d{2}\b", _named_value(evidence.quote)))
        ):
            category = "deadline"
    return ExtractedItem(
        id=uuid4(),
        category=category,
        original_description=description,
        status=status,
        evidence_quote=evidence.quote if evidence else None,
        start_offset=evidence.start if evidence else None,
        end_offset=evidence.end if evidence else None,
    )


def _definition_split_items(
    draft: DraftItem, evidence: Evidence, source: EvidenceIndex,
) -> list[ExtractedItem] | None:
    """Separate a request sentence from a measurable definition sentence in the same quote."""
    statements = source.statements(evidence)
    definition_indices = {index for index, span in enumerate(statements) if _is_definition_statement(span.quote)}
    if len(statements) < 2 or not definition_indices:
        return None
    split: list[ExtractedItem] = []
    for index, span in enumerate(statements):
        if index in definition_indices:
            category = "acceptance_criterion"
            status = "unclear" if _has_open_language(span.quote) else "confirmed"
        else:
            category = _normalize_category(draft.category, span.quote)
            if category in {"feature", "acceptance_criterion"}:
                category = "requirement"
            if _EXPLICIT_EXCLUSION_REQUEST.search(span.quote) or re.search(r"\bout of scope\b", span.quote, re.I):
                category = "exclusion"
            elif _PRESERVATION_REQUEST.search(span.quote):
                category = "constraint"
            elif _DELIVERABLE_REQUEST.search(span.quote):
                category = "deliverable"
            elif _OPTIONAL_CAPABILITY_REQUEST.search(span.quote):
                category = "feature"
            status = "unclear" if _has_open_language(span.quote) else draft.status
            if status == "missing":
                status = "confirmed"
        verified = _verified_item(
            draft.model_copy(update={"category": category, "status": status}), span, False, source,
        )
        if verified is not None:
            split.append(verified)
    return split or None


def _constraint_split_items(
    draft: DraftItem, evidence: Evidence, source: EvidenceIndex,
) -> list[ExtractedItem] | None:
    """Split independent constraint clauses (e.g. budget and deadline) into separate verified items."""
    parts = split_independent_constraints(evidence.quote)
    if not parts:
        return None
    clauses = source.clauses(evidence)
    if len(clauses) != len(parts):
        return None
    split: list[ExtractedItem] = []
    for clause_span, (_, _, clause_cat) in zip(clauses, parts, strict=True):
        status = "unclear" if _has_open_language(clause_span.quote) else (
            "confirmed" if draft.status == "missing" else draft.status
        )
        verified = _verified_item(
            draft.model_copy(update={"category": clause_cat, "status": status}),
            clause_span, False, source,
        )
        if verified is not None:
            split.append(verified)
    return split or None


def _verified_items(
    draft: DraftItem, evidence: Evidence | None, conflicting: bool, source: EvidenceIndex,
) -> list[ExtractedItem]:
    item = _verified_item(draft, evidence, conflicting, source)
    if item is None or evidence is None or conflicting or item.status == ItemStatus.missing:
        return [] if item is None else [item]

    definition_items = _definition_split_items(draft, evidence, source)
    if definition_items is not None:
        return definition_items

    constraint_items = _constraint_split_items(draft, evidence, source)
    if constraint_items is not None:
        return constraint_items

    statements = source.statements(evidence)
    if draft.category in {"requirement", "feature", "deliverable", "design", "content", "preference"}:
        statements = [
            part for statement in statements for part in _split_feature_list(statement, source)
        ]
    flags = [_has_open_language(span.quote) for span in statements]
    coordinated = len(statements) > len(source.statements(evidence))
    independent_requests = draft.category in {"requirement", "feature", "deliverable"} and all(
        _FEATURE_LIST.match(span.quote) for span in statements
    )
    named_fields = {_named_field(span.quote) for span in statements}
    repeated_field = len(named_fields) == 1 and "" not in named_fields
    if len(statements) < 2 or (
        not coordinated and not independent_requests and not repeated_field and (not any(flags) or all(flags))
    ):
        return [item]

    split = []
    prior_open = False
    previous = None
    for span, provisional in zip(statements, flags, strict=True):
        new_request = bool(_REQUEST_ACTION.match(span.quote) or _FEATURE_LIST.match(span.quote))
        if previous and re.search(r"[.!?;\n]", previous.quote[-1:]):
            prior_open = False
        provisional = provisional or (coordinated and prior_open and not new_request)
        prior_open = provisional
        previous = span
        status = "unclear" if provisional else draft.status
        if any(flags) and not provisional and new_request:
            status = "confirmed"
        statement = draft.model_copy(update={"status": status})
        verified = _verified_item(statement, span, False, source)
        if verified is not None:
            if provisional:
                verified.original_description = _open_summary(verified.original_description, evidence.quote)
            else:
                verified.original_description = _confirmed_summary(verified.original_description)
            split.append(verified)
    return split or [item]


_REQUEST_ACTION = re.compile(
    r"^(?:(?:we|you) (?:need|want|must|should) (?:to )?)?"
    r"(?:build|add|include|implement|provide|support|enable|integrate|create|deliver|configure|"
    r"accept|design|develop|need)\b", re.I,
)
_FEATURE_LIST = re.compile(
    r"^(?:(?:please\s+)?(?:build|add|include|implement|provide|support|enable|integrate|create|"
    r"deliver|configure|accept|design|develop)|(?:we|you|i)\s+(?:need|want)(?:\s+to)?|"
    r"(?:the\s+)?(?:website|site|app|portal|system|platform)\s+(?:must|should|will)\s+(?:have|include|support))"
    r"\s+[^;\n]+",
    re.I,
)
_LIST_SEPARATOR = re.compile(r",\s*(?:(?:and|but)\s+)?|\s+(?:and|but)\s+", re.I)
_OPTIONAL_LIST = re.compile(r"^(?:maybe|perhaps|ideally|preferably)\s+(?:use|add|include|support)\s+", re.I)
_UNSPLITTABLE = re.compile(
    r"\b(?:if|unless|only|without|either|between|both|from|across|within|together|for each|"
    r"with (?:the )?(?:columns|fields|headers))\b|\d|[():]",
    re.I,
)


def _split_feature_list(span: Evidence, source: EvidenceIndex) -> list[Evidence]:
    """Split explicit lists while retaining every original character offset."""
    text = span.quote
    optional = _OPTIONAL_LIST.match(text)
    if not (optional or _FEATURE_LIST.match(text) or _REQUEST_ACTION.match(text)) or _UNSPLITTABLE.search(text):
        return [span]
    if is_exclusion_text(text):
        return [span]
    separators = list(_LIST_SEPARATOR.finditer(text))
    if not separators:
        return [span]
    # Bare pairs can name one capability ("terms and conditions"). Split pairs
    # only when the second phrase clearly starts a separate request or choice.
    if len(separators) == 1 and "," not in text:
        tail = text[separators[0].end():]
        if not (_REQUEST_ACTION.match(tail) or _has_open_language(tail)
                or re.match(r"(?:an?|the)\s+\w+", tail, re.I)):
            return [span]
    bounds = zip([0, *(m.end() for m in separators)], [*(m.start() for m in separators), len(text)])
    return [
        Evidence(source.source[span.start + left:span.start + right], span.start + left, span.start + right)
        for left, right in bounds if left < right
    ]


def is_exclusion_text(text: str) -> bool:
    return bool(re.search(r"\b(?:do not|don't|exclude|skip|omit|out of scope|not required|no)\b", text, re.I))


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


_METRIC_QUANTIFIER = re.compile(
    r"(?:\bby\s+[\w\s-]{1,25}\s+we\s+mean\b|\bwithin\s+\d+|\bunder\s+\d+|\bbelow\s+\d+|"
    r"\b(?:less|more)\s+than\s+\d+|\bp\d{2}\b|\d+\s*(?:ms|s|sec|seconds?|minutes?|px|%|fps|kb|mb|gb)\b|"
    r"\bwcag\s*(?:a|aa|aaa)?\b|\b\d+(?:\.\d+)?\s*(?:second|sec|ms)\b)",
    re.I,
)
_NEGATED_VAGUE = re.compile(
    r"\b(?:no|not|without|don['’]t\s+(?:want|need)|never|avoid|skip|exclude)\s+(?:any\s+)?$",
    re.I,
)
_VAGUE_CONCEPT_GROUP = {
    "modern": "visual_style",
    "premium": "visual_style",
    "elegant": "visual_style",
    "minimalist": "visual_style",
    "luxury": "visual_style",
    "luxurious": "visual_style",
    "elevated": "visual_style",
    "editorial": "visual_style",
    "polished": "visual_style",
    "sleek": "visual_style",
    "simple": "simplicity",
    "smooth animations": "motion",
    "smooth transitions": "motion",
    "animations": "motion",
    "smooth": "motion",
    "fast loading": "performance",
    "quick loading": "performance",
    "loads fast": "performance",
    "high performance": "performance",
    "performant": "performance",
    "lightweight": "performance",
    "snappy": "performance",
    "fast": "performance",
    "quick": "performance",
    "mobile friendliness": "mobile_ux",
    "mobile friendly": "mobile_ux",
    "mobile first": "mobile_ux",
    "responsive": "mobile_ux",
    "user friendly": "usability",
    "intuitive": "usability",
    "easy to use": "usability",
    "easy to navigate": "usability",
    "asap": "timeline",
    "as soon as possible": "timeline",
    "flexible budget": "budget",
    "flexible budgets": "budget",
    "professional photography": "photography",
    "high quality": "quality",
}

_VAGUE_REASONS = {
    "visual_style": "The visual direction has no reference design or agreed brand criteria.",
    "motion": "The interactions, timing and reduced-motion behavior are unspecified.",
    "performance": "There is no measurable target with agreed test conditions.",
    "mobile_ux": "The client has not specified which devices or user flows must be supported.",
    "timeline": "Urgency gives the team no date to plan against.",
    "budget": "There is no spending cap or agreed process for approving additional cost.",
    "photography": "The number of shots, style and responsibility for supplying them are unspecified.",
    "quality": "The brief does not state what the client will use to accept this work.",
}


def _targeted_vague_question(phrase_key: str, term_quote: str) -> str:
    concept = _VAGUE_CONCEPT_GROUP.get(phrase_key)
    if concept == "visual_style":
        return f"Which reference sites, brand guidelines, or layout examples define the “{term_quote}” aesthetic?"
    if concept == "motion":
        return f"Which page elements should use “{term_quote}”, what triggers them, and are reduced-motion limits required?"
    if concept == "performance":
        return f"What measurable page-load time or performance threshold defines “{term_quote}”?"
    if concept == "mobile_ux":
        return f"Which user flows and viewport breakpoints must “{term_quote}” support on phones?"
    if concept == "usability":
        return f"Which key tasks must users complete unaided for the experience to be “{term_quote}”?"
    if concept == "timeline":
        return "What exact calendar launch date or milestone deadline should we plan against?"
    if concept == "budget":
        return "What budget range should we estimate against, and who approves spending above it?"
    if concept == "photography":
        return "Who will supply the photography, and what shot list and visual references should they follow?"
    if concept == "simplicity":
        return "Which features, steps, or navigation choices should be kept to a minimum?"
    return f"What concrete criteria or measurable target should define “{term_quote}”?"


def _is_proper_noun_phrase(source_text: str, span: Evidence) -> bool:
    """Skip capitalized words embedded in multi-word proper nouns (e.g. Simple Mail Transfer Protocol)."""
    if not span.quote[:1].isupper() or span.quote.isupper():
        return False
    after = source_text[span.end:span.end + 24]
    before = source_text[max(0, span.start - 24):span.start]
    return bool(re.match(r"^\s+[A-Z][a-z]+", after) or re.search(r"[A-Z][a-z]+\s+$", before))


def _has_metric_definition(span: Evidence, source: EvidenceIndex) -> bool:
    pattern = re.compile(r"\bby\s+" + re.escape(span.quote) + r"\s+we\s+mean\b", re.I)
    for match in pattern.finditer(source.source):
        definition = source.statement_context(Evidence(match.group(), *match.span()))
        if not source.is_directive(definition) and _METRIC_QUANTIFIER.search(definition.quote):
            return True
    return False


def _verified_vague_terms(drafts: list[DraftVagueTerm], source: EvidenceIndex) -> list[VagueTerm]:
    candidates = find_subjective_phrases(source.source)
    terms: dict[int, VagueTerm] = {}
    covered_sentences: set[tuple[int, int]] = set()
    covered_concepts: set[tuple[tuple[int, int], str]] = set()

    for draft in drafts:
        key = subjective_phrase_key(draft.term)
        context = source.find(draft.context, whole_tokens=True)
        if context is None or source.is_directive(context):
            continue
        matches = candidates.get(key)
        if not matches:
            # Align an over-captured provider phrase ("modern look") to the
            # known subjective phrase it contains ("modern").
            contained = [
                (candidate_key, spans) for candidate_key, spans in candidates.items()
                if spans and re.search(
                    r"(?<!\w)" + re.escape(candidate_key) + r"(?!\w)", key, re.I,
                )
            ]
            if contained:
                key, candidate_spans = max(contained, key=lambda pair: len(pair[0]))
                matches = [
                    span for span in candidate_spans
                    if context.start <= span.start and span.end <= context.end
                ]
        if not matches:
            if not draft.reason or key in {"portal", "dashboard", "integrations", "systems"}:
                continue
            literal = re.compile(r"(?<!\w)" + re.escape(draft.term) + r"(?!\w)", re.I)
            matches = [
                Evidence(match.group(), context.start + match.start(), context.start + match.end())
                for match in literal.finditer(context.quote)
            ]
        sentence = source.statement_context(context)
        if len(matches) > 1 and subjective_phrase_key(context.quote) == key:
            continue  # With multiple occurrences, the bare term cannot identify a context.
        if re.search(r"\bby\s+" + re.escape(draft.term) + r"\s+we\s+mean\b", sentence.quote, re.I):
            continue
        if _unsupported_year(draft.question, context.quote) or _unsupported_numbers(
            draft.question, context.quote
        ):
            continue
        for term in matches:
            if term.start < context.start:
                continue
            if term.end <= context.end and term.start not in terms:
                if (_NEGATED_VAGUE.search(source.source[sentence.start:term.start])
                        or _has_metric_definition(term, source)):
                    continue
                concept = _VAGUE_CONCEPT_GROUP.get(key, key)
                terms[term.start] = VagueTerm(
                    term=term.quote, context=context.quote, question=draft.question,
                    start_offset=term.start, end_offset=term.end,
                    reason=draft.reason or _VAGUE_REASONS.get(concept),
                )
                covered_sentences.add((sentence.start, sentence.end))
                concept = _VAGUE_CONCEPT_GROUP.get(key, key)
                covered_concepts.add(((sentence.start, sentence.end), concept))
            break

    # Contextual fallback: detect unaddressed subjective phrases missed by the provider.
    all_matches = sorted(
        ((key, span) for key, spans in candidates.items() for span in spans),
        key=lambda pair: (pair[1].start, -(pair[1].end - pair[1].start)),
    )
    occupied_spans: list[tuple[int, int]] = [(s, s + len(t.term)) for s, t in terms.items()]
    for key, span in all_matches:
        if source.is_directive(span):
            continue
        if any(s < span.end and span.start < e for s, e in occupied_spans):
            continue
        if _is_proper_noun_phrase(source.source, span):
            continue
        sentence = source.statement_context(span)
        sent_key = (sentence.start, sentence.end)
        concept = _VAGUE_CONCEPT_GROUP.get(key, key)
        if (sent_key, concept) in covered_concepts:
            continue
        prefix = source.source[sentence.start:span.start]
        if _NEGATED_VAGUE.search(prefix):
            continue
        if _METRIC_QUANTIFIER.search(re.split(r"\band\b|\bbut\b", source.source[span.end:sentence.end], maxsplit=1)[0]):
            continue
        # Check definition statements anywhere in the brief ("By <term> we mean ... <metric>").
        if _has_metric_definition(span, source):
            continue
        # Avoid breaking sentences that the provider explicitly handled with a single combined term.
        if sent_key in covered_sentences and concept == "visual_style":
            continue
        ctx_quote = sentence.quote.strip()
        if not ctx_quote:
            continue
        terms[span.start] = VagueTerm(
            term=span.quote,
            context=ctx_quote,
            question=_targeted_vague_question(key, span.quote),
            start_offset=span.start, end_offset=span.end, reason=_VAGUE_REASONS.get(concept),
        )
        occupied_spans.append((span.start, span.end))
        covered_concepts.add((sent_key, concept))

    return [terms[start] for start in sorted(terms)]


def _fallback_question(
    item: ExtractedItem, source: EvidenceIndex, priority: QuestionPriority | None,
    conflict: frozenset[Evidence] | None,
) -> ClarificationQuestion | None:
    missing = item.status == ItemStatus.missing
    if not missing and item.status != ItemStatus.unclear:
        return None
    if missing and not missing_question_is_essential(item, source.source):
        return None
    topic = _GAP_SUFFIX.sub("", " ".join(item.description.split()).rstrip("."))
    if conflict:
        alternatives = " or ".join(f"“{span.quote}”" for span in sorted(conflict, key=lambda span: span.start))
        wording = f"Which should we use for the {item.category.replace('_', ' ')} decision, {alternatives}?"
        impact = QuestionPriority.P1
    elif not item.evidence_quote and not missing:
        wording = f"Can you confirm and provide details for “{topic}”?"
        impact = QuestionPriority.P2
    elif item.revision_context and item.revision_context.get("type") == "uncertain_revision":
        wording = f"Which requirement does “{topic}” replace or revise?"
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
    elif item.category == "preference":
        wording = f"Should {topic} be included in the initial scope?"
        impact = QuestionPriority.P4
    elif _OPEN_VALUE.search(item.evidence_quote):
        wording = f"What value should we use for “{topic}”?"
        impact = QuestionPriority.P1 if requests_estimate(source.source) else QuestionPriority.P2
    elif item.category == "dependency":
        wording = f"Which prerequisite must be available to carry out “{topic}”?"
        impact = QuestionPriority.P2
    elif _VAGUE_REPLACEMENT.search(item.evidence_quote):
        wording = f"Which specific replacement should be used for “{topic}”?"
        impact = QuestionPriority.P1
    else:
        return None
    return ClarificationQuestion(question=wording, priority=min(priority or impact, impact), related_item=item)


def _question_target(items: list[ExtractedItem | None], decision: str) -> ExtractedItem | None:
    present = [item for item in items if item is not None]
    if len(present) <= 1:
        return next(iter(present), None)
    words = _content_words(decision)
    ranked = sorted(
        [(len(words & _content_words(item.description)), item) for item in present],
        key=lambda pair: pair[0], reverse=True,
    )
    if ranked[0][0] > ranked[1][0]:
        return ranked[0][1]
    unresolved = [item for item in present if item.status == ItemStatus.unclear]
    return unresolved[0] if len(unresolved) == 1 else None


def _question_candidates(
    draft: GeminiExtraction, item_groups: list[list[ExtractedItem | None]],
) -> list[QuestionCandidate]:
    candidates = []
    for record, group in zip(draft.items, item_groups, strict=True):
        if any(item is not None for item in group):
            candidates.extend(
                (question, _question_target(group, question.decision + " " + question.question))
                for question in record.questions
            )
    for general in draft.questions:
        index = general.related_item_index
        if index is None:
            candidates.append((general, None))
        else:
            group = item_groups[index]
            if any(item is not None for item in group):
                candidates.append((general, _question_target(group, general.decision + " " + general.question)))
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
        reference = source.source if item is None or not item.evidence_quote else item.evidence_quote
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


def _recover_named_alternatives(
    items: list[ExtractedItem | None], source: EvidenceIndex,
) -> list[ExtractedItem]:
    """Recover explicitly labelled alternatives omitted from a single-valued decision."""
    existing = [item for item in items if item is not None and item.evidence_quote]
    fields = {
        _named_field(item.evidence_quote): item
        for item in existing if item.category in {"deadline", "timeline", "budget"}
        and not _is_revision_statement(item.evidence_quote)
    }
    fields.pop("", None)
    if not fields:
        return []
    seen = {(field, _text_key(_named_value(item.evidence_quote)))
            for item in existing if (field := _named_field(item.evidence_quote)) in fields}
    recovered = []
    for span in source.statements(Evidence(source.source, 0, len(source.source))):
        field = _named_field(span.quote)
        if field not in fields or source.is_directive(span) or not _answers_named_field(span.quote):
            continue
        key = (field, _text_key(_named_value(span.quote)))
        if key in seen or _is_revision_statement(span.quote):
            continue
        seen.add(key)
        recovered.append(ExtractedItem(
            id=uuid4(), category=fields[field].category, original_description=span.quote,
            status=ItemStatus.confirmed, evidence_quote=span.quote, start_offset=span.start, end_offset=span.end,
        ))
    return recovered


def _recover_structured_requests(
    items: list[ExtractedItem | None], source: EvidenceIndex,
) -> list[ExtractedItem]:
    """Recover omitted deliverable sentences and request/definition pairs."""
    existing = [
        item for item in items
        if item is not None and item.start_offset is not None and item.end_offset is not None
        and item.status in {ItemStatus.confirmed, ItemStatus.unclear}
    ]

    def covered(span: Evidence) -> bool:
        return any(
            item.start_offset is not None and item.end_offset is not None
            and item.start_offset < span.end and span.start < item.end_offset
            for item in existing
        )

    statements = source.statements(Evidence(source.source, 0, len(source.source)))
    recovered: list[ExtractedItem] = []

    def add(span: Evidence, category: str) -> None:
        if covered(span):
            return
        quote = span.quote
        item = ExtractedItem(
            id=uuid4(), category=category, original_description=quote,
            status=ItemStatus.confirmed, evidence_quote=quote,
            start_offset=span.start, end_offset=span.end,
        )
        recovered.append(item)
        existing.append(item)

    for index, span in enumerate(statements):
        if source.is_directive(span):
            continue
        quote = span.quote
        if not quote or "?" in quote or _has_open_language(quote) or _is_revision_statement(quote):
            continue
        if _is_definition_statement(quote):
            add(span, "acceptance_criterion")
            match = _DEFINITION_CUE.search(quote)
            term = (match.group("term") if match else "").strip()
            if term and index > 0:
                previous = statements[index - 1]
                if (
                    term.casefold() in previous.quote.casefold()
                    and not source.is_directive(previous)
                    and "?" not in previous.quote
                    and not _has_open_language(previous.quote)
                    and not _is_revision_statement(previous.quote)
                ):
                    add(previous, "requirement")
            continue
        detection = _SPEAKER_PREFIX.sub("", quote).strip()
        if not _DELIVERABLE_REQUEST.match(detection):
            continue
        if re.search(r"\b(?:quote|quotation|estimate|proposal|let me know|thank|thanks|hi|hello)\b", detection, re.I):
            continue
        if len(re.findall(r"[A-Za-z0-9]+", detection)) < 3:
            continue
        add(span, "deliverable")
    return recovered


def build_analysis(request: AnalysisRequest, draft: GeminiExtraction) -> Analysis:
    source = EvidenceIndex(request.source_text)
    anchors = [source.find_claim(item.evidence_quote) for item in draft.items]
    conflicts = _conflicts(draft.items, anchors, source)
    item_groups: list[list[ExtractedItem | None]] = []
    saved_spans: dict[tuple[str, Evidence], ExtractedItem] = {}
    conflict_groups = {}
    pending_model_conflicts: list[tuple[ExtractedItem, frozenset[Evidence]]] = []
    exclusions = _exclusion_spans(source)
    for index, (record, anchor) in enumerate(zip(draft.items, anchors, strict=True)):
        context = source.claim_context(anchor) if anchor else None
        group = conflicts.get((record.category, anchor)) if anchor else None
        verified = _verified_items(record, context, False, source)
        record_items: list[ExtractedItem | None] = []
        for item in verified:
            if item.status == ItemStatus.missing and not missing_is_essential(item, source.source):
                continue
            if item.evidence_quote and context is not None:
                # Two alternative values in one clause can display the same original
                # wording. Keep one row and retain both drafts' question links.
                span = Evidence(item.evidence_quote, item.start_offset, item.end_offset)
                saved = saved_spans.setdefault((item.category, span), item)
                if item.status == ItemStatus.unclear:
                    saved.status = ItemStatus.unclear
                item = saved
                if group:
                    pending_model_conflicts.append((item, group))
            record_items.append(item)
        item_groups.append(record_items)

    # Keep specific classifications and redirect links from duplicate generic rows.
    specific_by_span: dict[tuple[int, int], list[ExtractedItem]] = {}
    for (category, span), item in saved_spans.items():
        if category != "requirement":
            specific_by_span.setdefault((span.start, span.end), []).append(item)
    replacements = {}
    for (category, span), item in saved_spans.items():
        matches = specific_by_span.get((span.start, span.end), [])
        if category == "requirement" and len(matches) == 1:
            specific = matches[0]
            if item.status == ItemStatus.unclear:
                specific.status = ItemStatus.unclear
            replacements[item] = specific
    item_groups = [[replacements.get(item, item) for item in group] for group in item_groups]
    pending_model_conflicts = [(replacements.get(item, item), group) for item, group in pending_model_conflicts]

    sizes = [len(group) for group in item_groups]
    items: list[ExtractedItem | None] = [item for group in item_groups for item in group]
    items.extend(_recover_named_alternatives(items, source))
    items.extend(_recover_structured_requests(items, source))
    superseded_items = _resolve_revisions_and_conflicts(items, source, conflict_groups)
    superseded_spans = [
        (it.start_offset, it.end_offset)
        for it in superseded_items
        if it.start_offset is not None and it.end_offset is not None
    ]
    for item, group in pending_model_conflicts:
        if item in superseded_items:
            continue
        other_spans_superseded = all(
            any(s_start <= span.start and span.end <= s_end for s_start, s_end in superseded_spans)
            for span in group
            if not (item.start_offset is not None and item.start_offset <= span.start and span.end <= item.end_offset)
        )
        if superseded_spans and other_spans_superseded:
            continue
        item.status = ItemStatus.unclear
        conflict_groups[item] = group
        if isinstance(draft, ScopeExtraction) and not item.revision_context:
            item.revision_context = {
                "type": "contradiction",
                "related_quotes": [
                    span.quote for span in sorted(group, key=lambda span: span.start)
                    if span.quote != item.evidence_quote
                ],
            }
    if superseded_items:
        items = [None if item in superseded_items else item for item in items]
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
        _text_key(text)
        for item in draft.items
        for text in (item.summary, item.description)
        if text
    } | {
        _text_key(item.description)
        for item in review_items
    }
    stated_words = [_content_words(item.description) for item in review_items]
    source_words = _content_words(source.source)
    for suggestion in draft.suggestions:
        key = _text_key(suggestion.description)
        proposal = key.removeprefix("consider ").removeprefix("optionally ")
        proposal_words = _content_words(proposal)
        temporal = suggestion.category in {"deadline", "timeline"}
        if (key in stated or proposal in stated or (proposal_words and proposal_words <= source_words)
                or any(excluded <= proposal_words for excluded, _ in exclusions)
                or any(proposal_words and proposal_words <= words for words in stated_words)):
            continue
        if _unsupported_year(suggestion.description, source.source, temporal=temporal):
            continue
        suggestions.append(ExtractedItem(
            id=uuid4(),
            category=suggestion.category, original_description=suggestion.description,
            status=ItemStatus.suggested,
        ))
        stated.add(key)
        stated_words.append(proposal_words)
    vague_terms = _verified_vague_terms(draft.vague_terms, source)
    questions = _questions(candidates, review_items, source, conflict_groups)
    _ensure_vague_term_questions(vague_terms, review_items, questions, source)
    analysis = Analysis(
        analysis_id=uuid4(),
        project_name=request.project_name,
        project_type=request.project_type or "Website",
        source_text=request.source_text,
        items=review_items + suggestions,
        vague_terms=vague_terms,
        questions=questions,
    )
    analysis.checklist = generate_deliverables(analysis)
    return analysis


def _ensure_vague_term_questions(
    vague_terms: list[VagueTerm],
    items: list[ExtractedItem],
    questions: list[ClarificationQuestion],
    source: EvidenceIndex,
) -> None:
    """Guarantee every verified vague term is backed by a targeted clarification question without duplicates."""
    for term in vague_terms:
        term_key = subjective_phrase_key(term.term)
        concept = _VAGUE_CONCEPT_GROUP.get(term_key, term_key)
        matches = [
            item for item in items
            if item.start_offset is not None
            and item.start_offset <= term.start_offset < term.end_offset <= item.end_offset
            and item.status in {ItemStatus.confirmed, ItemStatus.unclear}
            and item.category != "exclusion"
        ]
        item = min(matches, key=lambda candidate: len(candidate.evidence_quote), default=None)
        wording = _text_key(term.question)
        question = next((
            q for q in questions
            if _text_key(q.question) == wording
            or (item is not None and q.related_item is item
                and term_key in subjective_phrase_key(q.question))
        ), None)
        if question is None:
            priority = {
                "budget": QuestionPriority.P1,
                "timeline": QuestionPriority.P2,
                "photography": QuestionPriority.P2,
            }.get(concept, QuestionPriority.P3)
            question = ClarificationQuestion(question=term.question, priority=priority, related_item=item)
            questions.append(question)
        elif question.related_item is None:
            question.related_item = item
        if question.id is None:
            question.id = uuid4()
        term.question = question.question
        term.clarification_id = str(question.id)
