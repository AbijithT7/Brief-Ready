from sqlalchemy.orm import Session

from app.models import Analysis, ExtractedItem, ScopeSubmission, VagueTerm, VerificationCriterion


def test_guide_uses_owned_review_state_and_says_when_a_fact_is_missing(client, app):
    quote = "List six depots on the dashboard."
    with Session(app.state.engine) as session:
        project = Analysis(
            owner=client.test_owner, project_name="Orchard dispatch", project_type="Dashboard",
            source_text=quote + " Make it fast.",
            items=[ExtractedItem(
                category="deliverable", original_description=quote, evidence_quote=quote,
                start_offset=0, end_offset=len(quote), status="confirmed", user_status="accepted",
            )],
            vague_terms=[VagueTerm(term="fast", context="Make it fast.", question="Which load time is acceptable?")],
        )
        session.add(project)
        session.commit()
        aid, iid = project.analysis_id, project.items[0].id

    path = f"/api/analyses/{aid}"

    def ask(question):
        response = client.post(path + "/assistant", json={"question": question})
        assert response.status_code == 200, response.text
        return response.json()["answer"]

    assert quote in ask("Explain requirements")
    assert "Which load time is acceptable?" in ask("Explain ambiguous wording")
    assert "no approved scope baseline" in ask("Explain scope changes")
    assert "Publish an approved scope version" in ask("Explain Definition of Done")
    assert "couldn't find" in ask("What is the zebra code?")
    assert client.post(path + "/scope/versions").status_code == 201

    with Session(app.state.engine) as session:
        session.add(ScopeSubmission(
            analysis_id=aid, base_version=1, review_version=1, source_text="Add a date filter.",
            source_digest="guide-fixture", submitted_at="2026-12-19", submitted_by=client.test_owner,
            changes=[{"classification": "new", "status": "pending", "explanation": "The client requested a date filter."}],
        ))
        session.add(VerificationCriterion(
            analysis_id=aid, requirement_id=iid, scope_version=1, deliverable_ids=[],
            title="Count visible depots", verification_steps="Open the dashboard and count depot rows.",
            expected_result="Exactly six depots are listed.", status="not_started",
            created_at="2026-12-19", created_by=client.test_owner,
        ))
        session.commit()
    assert "New (pending): The client requested a date filter." in ask("Explain scope changes")
    assert "Exactly six depots are listed." in ask("Explain Definition of Done")
