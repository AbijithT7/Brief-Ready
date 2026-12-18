"""Compare verified extractions with an approved snapshot without altering either."""

import re
from collections import defaultdict
from uuid import uuid4

from ..enums import ItemStatus, UserStatus
from ..models import Analysis, ExtractedItem
from ..schemas.analysis import ExtractedItemDetail
from .evidence import Evidence, EvidenceIndex
from .extraction import (
    _extract_binary_replacement, _has_open_language, _text_key, _unsupported_numbers,
    compare_scope_requirement, constraint_clause_category, has_scope_override,
    requests_scope_revision, split_independent_constraints,
)


def requirement(item: ExtractedItem, source: EvidenceIndex, source_id) -> dict:
    row = ExtractedItemDetail.model_validate(item).model_dump(mode="json")
    span = item_span(item, source)
    row["evidence_quote"] = span.quote if span else None
    row["start_offset"] = span.start if span else None
    row["end_offset"] = span.end if span else None
    row["source_id"] = str(source_id)
    return row


def item_span(item: ExtractedItem, source: EvidenceIndex) -> Evidence | None:
    start, end, quote = item.start_offset, item.end_offset, item.evidence_quote
    span = None
    if quote and start is not None and end is not None and 0 <= start < end <= len(source.source):
        if source.source[start:end] == quote:
            span = Evidence(quote, start, end)
    if span is None:
        span = source.find_claim(quote)
    return span if span and not source.is_directive(span) else None


def impact_targets(analysis: Analysis, baseline: list[dict]) -> dict:
    targets = {}
    kinds = {
        "deliverable": "deliverable", "dependency": "dependency",
        "acceptance_criterion": "acceptance_criterion", "objective": "project_decision",
        "budget": "project_decision", "deadline": "project_decision", "timeline": "project_decision",
        "responsibility": "project_decision",
    }
    for row in baseline:
        targets[row["id"]] = {
            "id": row["id"], "kind": kinds.get(row["category"], "requirement"),
            "description": row["description"], "requirement_ids": [row["id"]],
        }
    for row in analysis.checklist or []:
        key = "deliverable:" + row["id"]
        targets[key] = {
            "id": key, "kind": "deliverable", "description": row["description"],
            "requirement_ids": row.get("requirement_ids", []),
        }
    for question in analysis.questions:
        if question.resolution == "resolved" and question.answer.strip():
            key = "decision:" + str(question.id)
            targets[key] = {
                "id": key, "kind": "project_decision",
                "description": f"{question.question} {question.answer}",
                "requirement_ids": [str(question.related_item_id)] if question.related_item_id else [],
            }
    return targets


EXPLANATIONS = {
    "new": "The message states a requirement with no identified approved counterpart.",
    "removed": "The new instruction explicitly withdraws the approved requirement.",
    "replaced": "The new instruction proposes a substitute for the approved requirement.",
    "modified": "The message changes details of the approved requirement.",
    "contradiction": "The instructions conflict and do not establish one unambiguous approved outcome.",
    "uncertain": "The intended change, its target, or its supporting evidence needs clarification.",
    "unchanged": "The message reaffirms the approved requirement.",
}


def change(kind, previous, proposed, cited, targets, suggested=(), questions=(), *, unmentioned=False):
    impacts = []
    if kind != "unchanged":
        previous_id = previous["id"] if previous else None
        for key, row in targets.items():
            linked = previous_id in row["requirement_ids"]
            if linked or key in suggested:
                impacts.append({**row, "status": "confirmed" if linked else "ai_suggested"})
    return {
        "id": str(uuid4()), "classification": kind, "previous_requirement": previous,
        "proposed_requirement": proposed,
        "original_source_quote": previous["evidence_quote"] if previous else None,
        "new_source_quote": cited["evidence_quote"] if cited else None,
        "new_evidence": (
            {key: cited[key] for key in ("source_id", "start_offset", "end_offset")}
            if cited and cited["evidence_quote"] else None
        ),
        "explanation": ("The message does not address this approved requirement."
                        if unmentioned else EXPLANATIONS[kind]),
        "impacts": impacts, "clarification_questions": list(questions),
        "status": "unchanged" if kind == "unchanged" else "pending",
        "reviewed_by": None, "reviewed_at": None, "approved_version": None,
    }


_META_UNCHANGED = re.compile(
    r"^\s*(?:everything|all)\s+else\s+(?:remains?|stays?|is)\s+(?:unchanged|the same)\b", re.I,
)
_EXPLICIT_VALUE = re.compile(r"(?:.*\bto\b|\b(?:is|are)\b(?:\s+now)?|[:=])\s+(?P<val>.+?)\s*[.!?;]*$", re.I)
_BUDGET_AMOUNT = re.compile(
    r"(?P<currency>[$£€₹¥]\s*)?\d[\d,]*(?:\.\d+)?(?:\s*(?:[kmb]|usd|inr|gbp|eur|rs\.?|rupees|dollars|pounds|euros))?\b",
    re.I,
)
_MONTH = (
    r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|"
    r"aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
)
_DAY = r"\d{1,2}(?:st|nd|rd|th)?"
_DATE_EXPR = re.compile(
    rf"\b(?:{_MONTH}\s+{_DAY}(?:,?\s+[12]\d{{3}})?"
    rf"|{_DAY}\s+{_MONTH}(?:,?\s+[12]\d{{3}})?"
    r"|[12]\d{3}-\d{2}-\d{2}"
    r"|\d{1,2}/\d{1,2}(?:/\d{2,4})?"
    r"|q[1-4](?:\s+[12]\d{3})?"
    r")\b",
    re.I,
)
_DATE_YEAR = re.compile(r"\b[12]\d{3}\b")


def _retain_date_year(old: str, new: str) -> str:
    year = _DATE_YEAR.search(old)
    if year is None or _DATE_YEAR.search(new) or new.count("/") == 2:
        return new
    separator = "/" if "/" in new else ", " if re.match(_MONTH, new, re.I) else " "
    return new + separator + year.group()


def _rewrite_constraint_clause(clause: str, category: str, statement: str) -> str | None:
    match = _EXPLICIT_VALUE.search(statement.strip())
    if not match:
        return None
    raw_value = match.group("val").strip()
    if category == "budget":
        new_match = _BUDGET_AMOUNT.search(raw_value)
        old_match = _BUDGET_AMOUNT.search(clause)
        if not new_match or not old_match:
            return None
        replacement = new_match.group(0).strip()
        if not new_match.group("currency") and old_match.group("currency"):
            replacement = old_match.group("currency") + replacement
        return clause[:old_match.start()] + replacement + clause[old_match.end():]
    if category in {"deadline", "timeline"}:
        new_match = _DATE_EXPR.search(raw_value)
        old_match = _DATE_EXPR.search(clause)
        if not new_match or not old_match:
            return None
        new_date = _retain_date_year(old_match.group(), new_match.group())
        return clause[:old_match.start()] + new_date + clause[old_match.end():]
    return None


def _rewrite_compound_constraint(
    previous_desc: str, target_category: str, statement: str,
) -> tuple[str, str] | None:
    parts = split_independent_constraints(previous_desc)
    if not parts:
        return None
    clause_cat = target_category if any(cat == target_category for _, _, cat in parts) else constraint_clause_category(statement)
    matches = [index for index, (_, _, cat) in enumerate(parts) if cat == clause_cat]
    if not matches and clause_cat in {"deadline", "timeline"}:
        matches = [index for index, (_, _, cat) in enumerate(parts) if cat in {"deadline", "timeline"}]
    if len(matches) != 1:
        return None
    idx = matches[0]
    old_clause, sep, matched_cat = parts[idx]
    updated_clause = _rewrite_constraint_clause(old_clause, matched_cat, statement)
    if updated_clause is None:
        return None
    updated = [
        (updated_clause if i == idx else clause) + part_sep
        for i, (clause, part_sep, _) in enumerate(parts)
    ]
    return "".join(updated), matched_cat


def _disambiguate_relations(relations: dict, item: ExtractedItem, rows: dict, statement: str) -> dict:
    schedule = {"deadline", "timeline"}
    decisions = schedule | {"budget"}
    category = constraint_clause_category(statement) or item.category
    if category not in decisions:
        return relations
    matching = {key: rel for key, rel in relations.items() if rows[key]["category"] == category}
    if not matching and category in schedule:
        matching = {key: rel for key, rel in relations.items() if rows[key]["category"] in schedule}
    if matching:
        return matching
    # Older snapshots can hold budget and schedule in a single requirement.
    return {
        key: rel for key, rel in relations.items()
        if rows[key]["category"] not in decisions or any(
            part == category or part in schedule and category in schedule
            for _, _, part in split_independent_constraints(rows[key]["description"])
        )
    }


def _comparison_statement(source: EvidenceIndex, span: Evidence | None) -> str:
    if span is None:
        return ""
    statement = source.statement_context(span)
    if split_independent_constraints(statement.quote):
        for clause in source.clauses(statement):
            if clause.start <= span.start and span.end <= clause.end:
                return clause.quote
    return statement.quote


def compare(baseline, extracted, submission_id, comparisons, targets):
    source = EvidenceIndex(extracted.source_text)
    items = [item for item in extracted.items if item.status in (ItemStatus.confirmed, ItemStatus.unclear)]
    old_items = {
        row["id"]: ExtractedItem(category=row["category"], original_description=row["description"],
                                  status=ItemStatus.confirmed)
        for row in baseline
    }
    rows = {row["id"]: row for row in baseline}
    spans = {item: item_span(item, source) for item in items}
    hints = defaultdict(list)
    for hint in comparisons:
        anchor = source.find_claim(hint.quote)
        valid_target = (hint.previous_id is None if hint.classification == "new" else hint.previous_id in rows)
        if not anchor or source.is_directive(anchor) or not valid_target:
            continue
        exact = [item for item, span in spans.items() if span == anchor]
        matches = exact or [
            item for item, span in spans.items()
            if span and span.start <= anchor.start and anchor.end <= span.end
        ]
        if len(matches) == 1 and hint not in hints[matches[0]]:
            hints[matches[0]].append(hint)

    changes = []
    mentioned = set()
    modified_by_target: dict[str, tuple[dict, set[str]]] = {}
    for item, span in spans.items():
        item.user_status = UserStatus.pending
        cited = requirement(item, source, submission_id)
        context = item.revision_context or {}
        statement = _comparison_statement(source, span)
        verified = ExtractedItem(
            category=item.category, original_description=item.description,
            evidence_quote=span.quote if span else None, status=item.status,
        )
        relations = {
            key: relation for key, old in old_items.items()
            if (relation := compare_scope_requirement(old, verified, statement)) is not None
        } if span else {}
        relations = _disambiguate_relations(relations, item, rows, statement)
        if not relations:
            relations = _disambiguate_relations(
                {hint.previous_id: hint.classification for hint in hints[item] if hint.previous_id},
                item, rows, statement,
            )
        if not relations and span and _META_UNCHANGED.match(span.quote):
            continue

        for key, relation in (relations.items() if relations else [(None, "new")]):
            previous = rows.get(key)
            if key:
                mentioned.add(key)
            linked_hints = [hint for hint in hints[item] if hint.previous_id == key]
            hint = linked_hints[0] if len(linked_hints) == 1 else None
            proposed = cited.copy()
            clause_cat = None
            if context.get("type") == "contradiction" or relation == "contradiction":
                relation = "contradiction"
            elif (not span or item.status == ItemStatus.unclear or _has_open_language(statement)
                  or len(relations) > 1 or len(linked_hints) > 1
                  or (relation in {"removed", "replaced"} and not has_scope_override(statement))
                  or (relation == "new" and requests_scope_revision(statement))):
                relation = "uncertain"
            elif relation == "modified" or (relation == "uncertain" and hint and hint.classification == "modified"):
                rewritten = _rewrite_compound_constraint(previous["description"], item.category, statement)
                if rewritten is not None and not _unsupported_numbers(
                    rewritten[0], previous["description"] + " " + statement,
                ):
                    proposed["description"], clause_cat = rewritten
                    relation = "modified"
                elif item.category in {"deadline", "timeline"} and not _is_compound(previous["description"]) and (
                    date_update := _rewrite_constraint_clause(previous["description"], item.category, statement)
                ) is not None:
                    proposed["description"] = date_update
                    relation = "modified"
                elif hint and hint.proposed_description and not _unsupported_numbers(
                    hint.proposed_description, previous["description"] + " " + statement,
                ):
                    proposed["description"] = hint.proposed_description
                    relation = "modified"
                elif _text_key(previous["description"]) not in _text_key(item.description):
                    # A bare revised value is sufficient for a single-value slot, but
                    # cannot safely rewrite a compound requirement without a proposal.
                    if _is_compound(previous["description"]):
                        relation = "uncertain"
            elif relation == "replaced":
                binary = _extract_binary_replacement(statement)
                if binary:
                    old, new = binary
                    if (item.category in {"deadline", "timeline"}
                            and _DATE_EXPR.fullmatch(old) and _DATE_EXPR.fullmatch(new)):
                        # Replace the entire stored date even when the message refers to it without a year.
                        pattern = re.compile(rf"^{re.escape(old)}(?:[, /]|$)", re.I)
                        matches = [date.group() for date in _DATE_EXPR.finditer(previous["description"])
                                   if pattern.match(date.group())]
                        if len(matches) == 1:
                            old = matches[0]
                            new = _retain_date_year(old, new)
                    wording, count = re.subn(
                        rf"(?<!\w){re.escape(old)}(?!\w)", lambda match: new,
                        previous["description"], flags=re.I,
                    )
                    if count == 1:
                        proposed["description"] = wording
                    elif count or _is_compound(previous["description"]):
                        relation = "uncertain"
                    else:
                        proposed["description"] = new
                elif _is_compound(previous["description"]):
                    relation = "uncertain"
            questions = []
            if relation in {"contradiction", "uncertain"}:
                questions = [
                    q.question for q in extracted.questions
                    if q.related_item_id == item.id or q.related_item is item
                ] or ["Which requirement and wording should be approved for this instruction?"]
            entry = change(
                relation, previous, None if relation == "removed" else proposed, cited,
                targets, hint.affected_ids if hint else (), questions,
            )
            if relation == "modified" and key and clause_cat and key in modified_by_target:
                existing, applied_clauses = modified_by_target[key]
                if clause_cat not in applied_clauses:
                    merged = _rewrite_compound_constraint(
                        existing["proposed_requirement"]["description"], item.category, statement,
                    )
                    if merged is not None:
                        existing["proposed_requirement"]["description"] = merged[0]
                        applied_clauses.add(clause_cat)
                        if existing["new_evidence"] and entry["new_evidence"]:
                            s1, e1 = existing["new_evidence"]["start_offset"], existing["new_evidence"]["end_offset"]
                            s2, e2 = entry["new_evidence"]["start_offset"], entry["new_evidence"]["end_offset"]
                            if not source.source[min(e1, e2):max(s1, s2)].strip():
                                start, end = min(s1, s2), max(e1, e2)
                                existing["new_evidence"]["start_offset"] = start
                                existing["new_evidence"]["end_offset"] = end
                                existing["new_source_quote"] = source.source[start:end]
                                existing["proposed_requirement"]["evidence_quote"] = existing["new_source_quote"]
                                existing["proposed_requirement"]["start_offset"] = start
                                existing["proposed_requirement"]["end_offset"] = end
                        seen_impacts = {row["id"] for row in existing["impacts"]}
                        for impact in entry["impacts"]:
                            if impact["id"] not in seen_impacts:
                                existing["impacts"].append(impact)
                                seen_impacts.add(impact["id"])
                        continue
            changes.append(entry)
            if relation == "modified" and key and clause_cat:
                modified_by_target[key] = (entry, {clause_cat})
    changes.extend(
        change("unchanged", row, row, None, targets, unmentioned=True)
        for row in baseline if row["id"] not in mentioned
    )
    return changes


def _is_compound(text: str) -> bool:
    return bool(re.search(r"\b(?:and|with|including|while|provided|except|unless|if|only)\b", text, re.I))
