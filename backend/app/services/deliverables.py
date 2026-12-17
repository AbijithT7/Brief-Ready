"""Conservative, traceable deliverable generation without inventing scope."""
import re
from uuid import NAMESPACE_URL, uuid5

from .evidence import is_tentative
from .wording import consolidated_questions, deliverable_title, title

ELIGIBLE_CATEGORIES = {
    "requirement",
    "deliverable",
    "feature",
    "acceptance_criterion",
    "design",
    "usability",
    "content",
}

_EXCLUSION_PHRASE = re.compile(
    r"\b(?:out of scope|not in scope|excluded|not required|not needed|not wanted|"
    r"do not|don['’]t|without|no longer|never include|skip|omit)\b"
    r"|^\s*(?:exclude|omit|skip)\b"
    r"|^\s*no\s+(?:payments?|accounts?|logins?|blog|cms|integrations?|admin)\b",
    re.I,
)

_LEAD_REQUEST = re.compile(
    r"^(?:please\s+)?(?:(?:we|i|they|client)\s+(?:need|want|would like|must have|require)\s+(?:you\s+to\s+|to\s+)?|"
    r"(?:the\s+(?:site|website|app|system|portal|platform|team)\s+(?:must|should|needs\s+to|will)\s+(?:also\s+)?(?:have\s+|include\s+)?)|"
    r"(?:i\s+want\s+customers\s+to\s+be\s+able\s+to\s+))",
    re.I,
)

_BROAD_FRAMING = re.compile(
    r"^(?:(?:agree on|confirm|clarify|decide on|determine|define(?:\s+what)?|set|establish)\s+(?:a |an |the )?)",
    re.I,
)

_ACTION_VERB = re.compile(
    r"^(?:add|build|configure|create|deliver|design|develop|enable|implement|integrate|"
    r"launch|migrate|publish|refine|set up|setup|ship|support|test|verify|write)\b",
    re.I,
)

_VERB_PREFIX = re.compile(
    r"^(add|build|configure|create|deliver|design|develop|enable|implement|integrate|publish|support|test|verify)\s+",
    re.I,
)


def is_exclusion(item) -> bool:
    category = (item.category or "").lower()
    if category in {"exclusion", "out_of_scope"}:
        return True
    return bool(_EXCLUSION_PHRASE.search(item.description or ""))


def deliverable_status(analysis, item) -> str | None:
    """Return 'approved', 'draft', or None (excluded) for an extracted item."""
    if item.user_status == "rejected" or item.status == "suggested":
        return None
    category = (item.category or "").lower()
    if category not in ELIGIBLE_CATEGORIES and category != "preference":
        return None
    if is_exclusion(item):
        return None
    if item.status == "confirmed" and is_tentative(item.evidence_quote or ""):
        return None

    linked = consolidated_questions([
        q for q in analysis.questions
        if q.related_item_id == item.id or getattr(q, "related_item", None) is item
    ])
    if category == "preference" and not linked:
        return None
    if any((q.resolution or "open") != "resolved" for q in linked):
        if item.status == "confirmed" and item.evidence_quote:
            return "approved" if item.user_status == "accepted" else "draft"
        return None
    if item.status != "confirmed" and any(
        re.match(r"^(?:no\b|exclude\b|omit\b|skip\b|out of scope\b|do not\b)", q.answer or "", re.I)
        for q in linked
    ):
        return None

    user_status = item.user_status or "pending"
    if user_status == "accepted":
        if item.status in {"missing", "suggested", "unclear"} and not linked:
            return None
        return "approved"

    # Confirmed, evidence-backed requirements immediately produce draft deliverables.
    if (item.status == "confirmed" and item.evidence_quote) or linked:
        return "draft"

    return None


def eligible(analysis, item) -> bool:
    return deliverable_status(analysis, item) is not None


def _split_compound(text: str) -> list[str]:
    """Split compound requirement statements into discrete deliverable parts."""
    cleaned = text.split("\nClarification answers:")[0].strip()
    cleaned = _LEAD_REQUEST.sub("", cleaned).strip()
    clauses = re.split(r"[;\n]+|(?<=[.!])\s+", cleaned)
    parts: list[str] = []
    for clause in clauses:
        clause = clause.strip(" .")
        if not clause:
            continue
        with_match = re.match(r"^(.+?)\s+with\s+(.+)$", clause, re.I)
        if with_match and ("," in with_match.group(2) or re.search(r"\band\b", with_match.group(2), re.I)):
            head = with_match.group(1).strip()
            tail = with_match.group(2).strip()
            sub_clauses = [head, *re.split(r"\s*,\s*(?:and\s+)?|\s+(?:and|plus|as well as)\s+", tail, flags=re.I)]
        else:
            sub_clauses = re.split(
                r"\s*,\s*(?:and\s+)?|\s+(?:and|plus|as well as)\s+(?=(?:a |an |the |add |build |create |implement |design |provide |integrate |test |deliver |configure |support |enable |publish |view |browse |filter |search |cancel |reschedule |book |download |upload |export |place |manage |[a-z]+ing\b|[a-z]+ (?:booking|form|gallery|pricing|prices|confirmations?|notifications?|dashboard|search|checkout|calendar|portal|editor|pages?|orders?)))",
                clause,
                flags=re.I,
            )

        # Repeat a shared actor/modal for independently actionable verbs only.
        actor = re.match(r"^((?:customers?|users?|visitors?|members?|staff|admins?)\s+(?:must be able to|should be able to|can|must|should)\s+)", sub_clauses[0], re.I) if sub_clauses else None
        lead_verb = None
        for idx, sub in enumerate(sub_clauses):
            sub = sub.strip(" .")
            if not sub:
                continue
            if idx == 0:
                m = _VERB_PREFIX.match(sub)
                if m:
                    lead_verb = m.group(1)
            elif actor and re.match(r"^(?:view|browse|filter|search|cancel|reschedule|book|download|upload|export|place|manage)\b", sub, re.I):
                sub = actor[1] + sub
            elif lead_verb and not _ACTION_VERB.match(sub) and not _BROAD_FRAMING.match(sub):
                sub = f"{lead_verb} {sub}"
            parts.append(sub)
    return parts


def _actionable_title(part: str, item, clarifications: list[str]) -> str:
    """Turn a requirement fragment into a deliverable title."""
    fragment = part.strip(" .")
    fragment = re.sub(r"\s+(?:is|are) required$", "", fragment, flags=re.I)
    fragment = re.sub(r"^accept\s+", "Enable ", fragment, flags=re.I)
    if clarifications:
        fragment = re.sub(r"^(?:maybe|perhaps|ideally|preferably)\s+(?:add|use|include|support)\s+", "", fragment, flags=re.I)
        fragment = re.sub(r"\s+is the preferred (.+?), pending confirmation$", r" \1", fragment, flags=re.I)
    broad = _BROAD_FRAMING.match(fragment)
    if broad:
        subject = fragment[broad.end():].strip(" .")
        subject = re.sub(r"\s+should\s+(?:feel|work|look)\s+like$", "", subject, flags=re.I).strip()
        if (item.category or "").lower() in {"design", "usability"} or re.search(r"design|visual|layout|mobile|phone|ux", subject, re.I):
            action = f"{subject}"
        elif (item.category or "").lower() == "acceptance_criterion":
            action = f"Verify {subject}"
        else:
            action = subject
    else:
        action = deliverable_title(fragment) if re.search(r'\b(?:we|i)\b.*\bsalon\b|\bopening\s+(?:a|an)\b', fragment, re.I) else title(fragment)

    return action


def _categorise(action: str, item) -> str:
    category = (item.category or "").lower()
    if category in {"design", "usability"} or re.search(r"\b(?:design|layout|brand|visual|theme|typography|mobile|phone|responsive|ui|ux|animation)\b", action, re.I):
        return "Design"
    if category == "acceptance_criterion" or re.search(r"\b(?:test|verify|accessib|performance|qa|audit|check)\b", action, re.I):
        return "Quality assurance"
    if re.search(r"\b(?:integrat|api|email|notification|confirmation|webhook|crm|sync|payment|stripe|razorpay|calendar|checkout)\b", action, re.I):
        return "Integrations"
    if category == "content" or re.search(r"\b(?:copy|content|photo|photography|asset|migration|import|csv|domain|hosting|seo)\b", action, re.I):
        return "Content & Setup"
    return "Implementation"


def _subjects(text):
    stop = {'a', 'an', 'the', 'to', 'and', 'or', 'for', 'of', 'in', 'on',
            'is', 'are', 'should', 'must', 'can', 'we', 'you', 'what',
            'which', 'how', 'many', 'much', 'build', 'create', 'add',
            'include', 'provide', 'use', 'need', 'want', 'be', 'able'}
    return {word.rstrip('s') for word in re.findall(r'\w+', text.lower()) if word not in stop}


def generate(analysis, *, short_titles=False):
    old = {row["id"]: row for row in analysis.checklist or []}
    dismissed = getattr(analysis, "dismissed_deliverables", None) or []
    dismissed_ids = {
        entry["id"] if isinstance(entry, dict) else entry
        for entry in dismissed
        if (isinstance(entry, dict) and entry.get("id")) or isinstance(entry, str)
    }
    active_req_ids = {
        str(rid)
        for row in (analysis.checklist or [])
        if not row.get("manual")
        for rid in row.get("requirement_ids", [])
    }
    dismissed_req_ids = {
        str(rid)
        for entry in dismissed
        if isinstance(entry, dict)
        for rid in entry.get("requirement_ids", [])
    } - active_req_ids

    rows = {}
    for item in analysis.items:
        if str(item.id) in dismissed_req_ids:
            continue
        status = deliverable_status(analysis, item)
        if status is None:
            continue
        resolved = consolidated_questions([
            q
            for q in analysis.questions
            if (q.related_item_id == item.id or getattr(q, "related_item", None) is item)
            and q.resolution == "resolved" and (q.answer or '').strip()
        ])
        parts = _split_compound(item.description)
        for part in parts:
            # A shared source sentence is not evidence that one feature's decision
            # applies to every other feature. Keep all answers in the document,
            # and attach them to split tasks only when their subject matches.
            clarifications = [q.answer for q in resolved
                              if len(parts) == 1 or _subjects(part) & _subjects(q.question)]
            heading = _actionable_title(part, item, clarifications)
            notes = "; ".join(c.strip().rstrip(".") for c in clarifications if c.strip())
            action = f"{heading} — {notes}" if notes else heading
            category = _categorise(action, item)
            dedupe_key = re.sub(r"\W+", " ", action.lower()).strip()
            if not dedupe_key:
                continue
            base_key = re.sub(r"\W+", " ", part.lower()).strip()
            task_id = str(uuid5(NAMESPACE_URL, f"{analysis.analysis_id}:{base_key}"))
            legacy_id = str(uuid5(NAMESPACE_URL, f"None:{base_key}"))
            if task_id in dismissed_ids or legacy_id in dismissed_ids:
                continue
            prev = old.get(task_id) or old.get(legacy_id)
            if prev is None and len(parts) == 1:
                shared = [saved for saved in old.values()
                          if not saved.get('manual') and len(saved.get('requirement_ids', [])) > 1
                          and str(item.id) in saved['requirement_ids']
                          and (saved.get('edited') or re.sub(r'\W+', ' ', saved['description'].lower()).strip() == dedupe_key)]
                if len(shared) == 1:
                    prev = shared[0]
            if prev and prev.get("id") in dismissed_ids:
                continue
            # Editorial normalization may make two old titles identical. Keep
            # reviewed work distinct rather than discarding its saved state.
            if prev and (prev.get('edited') or prev.get('completed')):
                dedupe_key += ':' + prev['id']
            if dedupe_key in rows:
                if str(item.id) not in rows[dedupe_key]["requirement_ids"]:
                    rows[dedupe_key]["requirement_ids"].append(str(item.id))
                if status == "draft":
                    rows[dedupe_key]["status"] = "draft"
                continue

            row = {
                "id": task_id,
                "description": heading if short_titles else action,
                "category": category,
                "requirement_ids": [str(item.id)],
                "completed": False,
                "manual": False,
                "edited": False,
                "status": status,
            }
            if prev:
                row["id"] = prev["id"]
                row["completed"] = bool(prev.get("completed", False))
                if prev.get("edited"):
                    row["description"] = prev["description"]
                    row["category"] = prev.get("category", category)
                    row["edited"] = True
            rows[dedupe_key] = row

    manual_rows = [{**r, "status": r.get("status", "approved")} for r in old.values() if r.get("manual")]
    return [*rows.values(), *manual_rows]
