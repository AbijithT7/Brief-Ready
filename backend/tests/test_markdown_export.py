from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.enums import ItemStatus, QuestionPriority, UserStatus
from app.models import Analysis, ClarificationQuestion, ExtractedItem, VagueTerm
from .gemini_fakes import submit


def save_analysis(client: TestClient, analysis: Analysis):
    with Session(client.app.state.engine) as session:
        analysis.owner = client.test_owner
        session.add(analysis)
        session.commit()
        return analysis.analysis_id


def test_export_returns_raw_markdown_with_the_latest_review(client, gemini_http):
    quote = "Design a modern café homepage."
    created = submit(client, quote)
    assert created.status_code == 201
    analysis = created.json()
    item, = analysis["items"]
    review = client.patch(f"/api/items/{item['id']}", json={
        "description": "Match the café's printed menu.", "user_status": "accepted",
    })
    assert review.status_code == 200
    gemini_http.reset_mock()

    response = client.get(f"/api/analyses/{analysis['analysis_id']}/export", headers={
        "Accept": "text/markdown, text/plain, application/json",
    })
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/markdown; charset=utf-8"
    assert response.text.startswith("# Pilot\n")
    assert "## Unclear requirements\n\n- Match the café's printed menu. *(User review: accepted)*" in response.text
    assert f"  > {quote}" in response.text
    gemini_http.assert_not_called()


def test_export_groups_items_quotes_context_and_orders_questions(client):
    evidence = "Deliver 12 café posters\r\nby 6 May."
    context = "Keep the style modern."
    source = f"{evidence}\n{context}"
    analysis_id = save_analysis(client, Analysis(
        project_name="Café launch", source_text=source,
        items=[
            ExtractedItem(category="deliverable", original_description="Print the posters.",
                          status=ItemStatus.confirmed, user_status=UserStatus.rejected,
                          evidence_quote=evidence, start_offset=0, end_offset=len(evidence)),
            ExtractedItem(category="requirement", original_description="Choose a visual style.",
                          status=ItemStatus.unclear, evidence_quote=context,
                          start_offset=source.index(context), end_offset=len(source)),
            ExtractedItem(category="budget", original_description="Budget ceiling", status=ItemStatus.missing),
            ExtractedItem(category="feature", original_description="Offer a digital edition.",
                          status=ItemStatus.suggested, user_status=UserStatus.accepted),
        ],
        vague_terms=[VagueTerm(term="modern", context=context, question="Which references should we use?")],
        questions=[
            ClarificationQuestion(question="Would you like a PDF?", priority=QuestionPriority.P4,
                                  user_status=UserStatus.rejected),
            ClarificationQuestion(question="What is the spending limit?", priority=QuestionPriority.P1),
        ],
    ))

    response = client.get(f"/api/analyses/{analysis_id}/export")
    assert response.status_code == 200
    title, *sections = response.text.rstrip("\n").split("\n\n## ")
    assert title.startswith("# Café launch\n")
    assert dict(section.split("\n\n", 1) for section in sections) == {
        "Confirmed requirements": "- Print the posters. *(User review: rejected)*\n\n"
                                  "  > Deliver 12 café posters\n  > by 6 May.",
        "Unclear requirements": f"- Choose a visual style. *(User review: pending)*\n\n  > {context}",
        "Missing information": "- Budget ceiling *(User review: pending)*",
        "Suggested items": "- Offer a digital edition. *(User review: accepted)*",
        "Vague terms": f"- **modern** — Which references should we use?\n\n  > {context}",
        "Clarification questions": "- **P1** — What is the spending limit? *(User review: pending)*\n\n"
                                   "- **P4** — Would you like a PDF? *(User review: rejected)*",
    }


def test_empty_analysis_exports_required_sections(client):
    analysis_id = save_analysis(client, Analysis(project_name="Archived brief", source_text="Earlier request"))
    response = client.get(f"/api/analyses/{analysis_id}/export")
    assert response.status_code == 200
    assert response.text.startswith("# Archived brief\n")
    for heading in ("Confirmed requirements", "Unclear requirements", "Missing information",
                    "Vague terms", "Clarification questions"):
        assert f"## {heading}\n\nNone recorded.\n" in response.text
    assert "## Suggested items" not in response.text


def test_export_unknown_analysis_returns_json_404(client):
    response = client.get("/api/analyses/00000000-0000-4000-8000-000000000000/export")
    assert response.status_code == 404
    assert response.json() == {"detail": "Analysis not found."}


def test_export_includes_project_type_scope_version_and_definition_of_done(client):
    quote = "Include a contact form."
    analysis_id = save_analysis(client, Analysis(
        project_name="Northline Studio website",
        project_type="Website",
        source_text=quote,
        items=[
            ExtractedItem(
                category="deliverable",
                original_description="Include a contact form.",
                status=ItemStatus.confirmed,
                user_status=UserStatus.accepted,
                evidence_quote=quote,
                start_offset=0,
                end_offset=len(quote),
            ),
        ],
    ))
    scope_res = client.post(f"/api/analyses/{analysis_id}/scope/versions")
    assert scope_res.status_code == 201

    response = client.get(f"/api/analyses/{analysis_id}/export")
    assert response.status_code == 200
    assert "Project type: Website" in response.text
    assert "## Approved scope (Version 1)" in response.text
    assert "Include a contact form." in response.text
