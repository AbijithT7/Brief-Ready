from ..enums import ItemStatus
from ..schemas.analysis import AnalysisResponse, ExtractedItemResponse


_ITEM_SECTIONS = {
    ItemStatus.confirmed: "Confirmed requirements",
    ItemStatus.unclear: "Unclear requirements",
    ItemStatus.missing: "Missing information",
    ItemStatus.suggested: "Suggested items",
}


def _inline(text: str) -> str:
    return " ".join(text.split())


def _quote(text: str) -> str:
    return "\n".join(f"  > {line}" for line in text.splitlines())


def _section(heading: str, entries: list[str]) -> str:
    body = "\n\n".join(entries) or "None recorded."
    return f"## {heading}\n\n{body}"


def _item_entry(item: ExtractedItemResponse) -> str:
    clean_desc = item.description.split("\nClarification answers:", 1)[0]
    entry = f"- {_inline(clean_desc)} *(User review: {item.user_status.value})*"
    if item.evidence_quote:
        entry += f"\n\n{_quote(item.evidence_quote)}"
    return entry


def render_markdown(analysis: AnalysisResponse) -> str:
    sections = [
        f"# {_inline(analysis.project_name)}",
        "Requirements are grouped by AI-assigned status. Blockquotes show the source wording.",
    ]
    for status, heading in _ITEM_SECTIONS.items():
        entries = [_item_entry(item) for item in analysis.items if item.status == status]
        if entries or status != ItemStatus.suggested:
            sections.append(_section(heading, entries))

    sections.append(_section("Vague terms", [
        f"- **{_inline(term.term)}** — {_inline(term.question)}\n\n{_quote(term.context)}"
        for term in analysis.vague_terms
    ]))
    sections.append(_section("Clarification questions", [
        f"- **{q.priority.value}** — {_inline(q.question)} *(User review: {q.user_status.value})*"
        for q in analysis.questions
    ]))
    resolved = [
        f"- {q.question} Answer: {q.answer}"
        for q in analysis.questions
        if q.resolution == "resolved"
    ]
    if resolved:
        sections.append(_section("Resolved clarification answers", resolved))
    from .pdf import document_sections
    for title, entries in document_sections(analysis):
        if (title.startswith("Deliverables /") or title == "Deliverable checklist") and entries:
            sections.append(_section(title, ["- " + row for row in entries]))
    return "\n\n".join(sections) + "\n"
