import json
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import UUID

import httpx
import httpx2
import pytest
from pydantic import SecretStr, ValidationError
from sqlalchemy import inspect
from sqlalchemy.orm import Session
from fastapi.testclient import TestClient

from app.migrations import migrate
from app.models import Analysis, ClarificationQuestion, ScopeSubmission, ScopeVersion
from app.schemas.extraction import ScopeExtraction
from .gemini_fakes import gemini_response, item, reply_with, result, submit
from .conftest import authenticate


def saved_brief(client, gemini_http, *quotes):
    reply_with(gemini_http, gemini_response(result(item(quote, quote, category=category) for quote, category in quotes)))
    response = submit(client, "\n".join(quote for quote, _ in quotes))
    assert response.status_code == 201, response.text
    return response.json()


def baseline(client, brief):
    for row in brief["items"]:
        if row["status"] == "confirmed":
            response = client.patch(f"/api/items/{row['id']}", json={"user_status": "accepted"})
            assert response.status_code == 200, response.text
    url = f"/api/analyses/{brief['analysis_id']}/scope"
    response = client.post(url + "/versions")
    assert response.status_code == 201, response.text
    return url, response.json()


def message(client, gemini_http, url, source, items, comparisons=()):
    reply_with(gemini_http, gemini_response({**result(items), "scope_comparisons": list(comparisons)}))
    response = client.post(url + "/submissions", json={"source_text": source})
    assert response.status_code == 201, response.text
    return response.json()


def test_budget_revision_cannot_target_a_deadline_even_with_provider_hint(client, gemini_http):
    deadline = "The launch deadline is March 1, 2027."
    url, snapshot = baseline(client, saved_brief(client, gemini_http, (deadline, "deadline")))
    source = "Increase the budget to $9000."
    submission = message(client, gemini_http, url, source, [item(source, source, category="budget")], [{
        "quote": source, "previous_id": snapshot["requirements"][0]["id"],
        "classification": "modified", "proposed_description": source, "affected_ids": [],
    }])

    proposal = find(submission, "uncertain")
    assert proposal["previous_requirement"] is None
    assert find(submission, "unchanged")["previous_requirement"] == snapshot["requirements"][0]


def review(client, url, submission, change, version, decision="approved"):
    return client.patch(
        f"{url}/submissions/{submission['id']}/changes/{change['id']}",
        json={"decision": decision, "expected_version": version},
    )


def find(submission, kind):
    return next(row for row in submission["changes"] if row["classification"] == kind)


def test_sequential_versions_explicit_replacement_removal_and_immutable_evidence(client, gemini_http):
    old = "Use Stripe for payments with 3D Secure."
    untouched = "Build a reporting dashboard."
    brief = saved_brief(client, gemini_http, (old, "dependency"), (untouched, "deliverable"))
    url, original = baseline(client, brief)
    replacement = "Replace Stripe with PayPal."
    submission = message(client, gemini_http, url, replacement, [item(replacement, replacement, category="dependency")])
    changed = find(submission, "replaced")
    assert changed["original_source_quote"] == old
    span = changed["new_evidence"]
    assert span["source_id"] == submission["id"]
    assert replacement[span["start_offset"]:span["end_offset"]] == changed["new_source_quote"] == replacement
    assert find(submission, "unchanged")["new_source_quote"] is None
    calls = gemini_http.call_count
    assert client.post(url + "/submissions", json={"source_text": replacement}).json() == submission
    assert gemini_http.call_count == calls
    assert client.get(url + "/versions/latest").json() == original
    response = review(client, url, submission, changed, 1)
    assert response.status_code == 200, response.text
    approved = find(response.json(), "replaced")
    assert approved["reviewed_by"] == client.test_owner and approved["reviewed_at"]
    assert approved["approved_version"] == 2
    assert review(client, url, submission, changed, 1).json() == response.json()
    version_two = client.get(url + "/versions/2").json()
    revised = "Use PayPal for payments with 3D Secure."
    assert any(row["description"] == revised for row in version_two["requirements"])

    removal = "Remove the reporting dashboard."
    submission = message(client, gemini_http, url, removal, [item(removal, removal)])
    changed = find(submission, "removed")
    assert changed["proposed_requirement"] is None
    assert changed["new_source_quote"] == removal
    assert review(client, url, submission, changed, 2).status_code == 200
    assert [row["version"] for row in client.get(url + "/versions").json()] == [3, 2, 1]
    assert client.get(url + "/versions/1").json() == original
    assert client.get(url + "/versions/2").json() == version_two
    assert [row["description"] for row in client.get(url + "/versions/latest").json()["requirements"]] == [revised]
    assert len(client.get(url + "/submissions").json()) == 2


def test_partial_revision_with_confirmed_and_suggested_impacts(client, gemini_http):
    old = "Provide weekly CSV report exports with a 90-day history."
    dependency = "The client supplies the data feed."
    brief = saved_brief(client, gemini_http, (old, "feature"), (dependency, "dependency"))
    url, original = baseline(client, brief)
    rows = {row["category"]: row for row in original["requirements"]}
    source = "Change report exports to monthly."
    wording = "Provide monthly CSV report exports with a 90-day history."
    submission = message(client, gemini_http, url, source, [item(source, source, category="feature")], [{
        "quote": source, "previous_id": rows["feature"]["id"], "classification": "modified",
        "proposed_description": wording, "affected_ids": [rows["dependency"]["id"], "unknown"],
    }])
    wire = json.loads(gemini_http.call_args.args[0].content)
    payload = json.loads(wire["contents"][0]["parts"][0]["text"])
    assert payload["source_text"] == source and payload["approved_scope"]["requirements"]
    assert payload["project_type"] == "Website"
    changed = find(submission, "modified")
    assert changed["proposed_requirement"]["description"] == wording
    assert changed["new_source_quote"] == source
    assert {row["status"] for row in changed["impacts"]} == {"confirmed", "ai_suggested"}
    assert any(row["kind"] == "dependency" for row in changed["impacts"])
    assert review(client, url, submission, changed, 1).status_code == 200
    assert wording in [row["description"] for row in client.get(url + "/versions/latest").json()["requirements"]]


def test_conflict_uncertainty_fabricated_evidence_and_rejection(client, gemini_http):
    quote = "Use Stripe for payments."
    url, original = baseline(client, saved_brief(client, gemini_http, (quote, "dependency")))
    conflict = "Use PayPal for payments."
    submission = message(client, gemini_http, url, conflict, [item(conflict, conflict, category="dependency")])
    contradiction = find(submission, "contradiction")
    assert contradiction["clarification_questions"]
    assert review(client, url, submission, contradiction, 1).status_code == 409
    rejected = review(client, url, submission, contradiction, 1, "rejected").json()
    assert find(rejected, "contradiction")["status"] == "rejected"
    assert find(rejected, "contradiction")["approved_version"] is None
    assert review(client, url, submission, contradiction, 1).status_code == 409

    source = "Maybe use another provider instead."
    false_quote = "Use Braintree for payments."
    submission = message(client, gemini_http, url, source, [item(source, source, status="unclear"),
                                                           item(false_quote, false_quote)])
    uncertain = [row for row in submission["changes"] if row["classification"] == "uncertain"]
    assert any(row["new_source_quote"] == source for row in uncertain)
    assert any(row["new_source_quote"] is None for row in uncertain)
    for row in uncertain:
        assert review(client, url, submission, row, 1).status_code == 409
    assert all(false_quote != row["new_source_quote"] for row in submission["changes"])
    assert client.get(url + "/versions/latest").json() == original


def test_concurrent_approvals_do_not_overwrite_and_stale_changes_can_be_rejected(client, gemini_http):
    url, _ = baseline(client, saved_brief(client, gemini_http, ("Build a homepage.", "deliverable")))
    left = "Add audit logs."
    right = "Add a search box."
    submissions = [
        message(client, gemini_http, url, text, [item(text, text, category="feature")])
        for text in (left, right)
    ]
    barrier = Barrier(2)

    def approve(submission):
        barrier.wait(timeout=10)
        return review(client, url, submission, find(submission, "new"), 1)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(approve, submissions))
    assert sorted(response.status_code for response in results) == [200, 409]
    winner = client.get(url + "/versions/latest").json()
    assert winner["version"] == 2 and len(winner["requirements"]) == 2
    losing = submissions[next(index for index, response in enumerate(results) if response.status_code == 409)]
    assert review(client, url, losing, find(losing, "new"), 2, "rejected").status_code == 200
    assert client.get(url + "/versions/latest").json() == winner


def test_legacy_brief_migration_and_edit_compatibility(client, gemini_http, app):
    quote = "Build a calendar."
    brief = saved_brief(client, gemini_http, (quote, "deliverable"))
    engine = app.state.engine
    with engine.begin() as connection:
        ScopeSubmission.__table__.drop(connection)
        ScopeVersion.__table__.drop(connection)
    migrate(engine)
    migrate(engine)
    assert {"scope_versions", "scope_submissions"} <= set(inspect(engine).get_table_names())
    with Session(engine) as session:
        assert session.query(Analysis).count() == 1
        assert session.query(ScopeVersion).count() == 0
    url = f"/api/analyses/{brief['analysis_id']}/scope"
    assert client.get(url + "/versions").json() == []
    assert client.post(url + "/versions").status_code == 409
    url, version = baseline(client, brief)
    row = version["requirements"][0]
    assert client.patch(f"/api/items/{row['id']}", json={"description": "Build a draft calendar."}).status_code == 200
    assert client.get(url + "/versions/latest").json() == version
    assert version["requirements"][0]["original_description"] == quote
    assert client.post(url + "/versions").status_code == 409


def test_individual_decisions_in_one_message_and_private_history(client, gemini_http, app):
    url, _ = baseline(client, saved_brief(client, gemini_http, ("Build a homepage.", "deliverable")))
    first, second, third = "Add audit logs.", "Add a search box.", "Add a help page."
    submission = message(client, gemini_http, url, "\n".join([first, second, third]), [
        item(quote, quote, category="feature") for quote in (first, second, third)
    ])
    proposed = {row["new_source_quote"]: row for row in submission["changes"]}
    assert review(client, url, submission, proposed[first], 1).status_code == 200
    assert review(client, url, submission, proposed[second], 1).status_code == 409
    assert review(client, url, submission, proposed[second], 2, "rejected").status_code == 200
    response = review(client, url, submission, proposed[third], 2)
    assert response.status_code == 200, response.text
    assert [row["status"] for row in response.json()["changes"]].count("approved") == 2
    descriptions = {row["description"] for row in client.get(url + "/versions/latest").json()["requirements"]}
    assert descriptions == {"Build a homepage.", first, third}
    other = TestClient(app)
    authenticate(other)
    assert other.get(url + "/versions/latest").status_code == 404
    assert other.get(f"{url}/submissions/{submission['id']}").status_code == 404


def test_reaffirmation_and_linked_clarification_history(client, gemini_http, app):
    quote = "Build a calendar."
    brief = saved_brief(client, gemini_http, (quote, "deliverable"))
    requirement_id = UUID(brief["items"][0]["id"])
    with Session(app.state.engine, expire_on_commit=False) as session:
        question = ClarificationQuestion(
            analysis_id=UUID(brief["analysis_id"]), related_item_id=requirement_id,
            question="Which timezone should the calendar use?", priority="P2",
        )
        session.add(question)
        session.commit()
    path = f"/api/questions/{question.id}"
    response = client.patch(path, json={"answer": "Eastern Standard Time", "resolution": "resolved"})
    assert response.status_code == 200 and response.json()["resolution"] == "resolved"
    url, snapshot = baseline(client, brief)
    answers = snapshot["requirements"][0]["clarification_answers"]
    assert answers[0]["answer"] == "Eastern Standard Time"
    assert client.patch(path, json={"answer": "Pacific Standard Time"}).status_code == 200

    submission = message(client, gemini_http, url, quote, [item(quote, quote, category="deliverable")])
    unchanged = find(submission, "unchanged")
    assert unchanged["original_source_quote"] == unchanged["new_source_quote"] == quote
    assert review(client, url, submission, unchanged, 1).status_code == 409
    assert client.get(url + "/versions/latest").json() == snapshot


def test_scope_extraction_schema_avoids_gemini_state_bounds_while_enforcing_limits_locally():
    schema_text = json.dumps(ScopeExtraction.model_json_schema())
    assert "maxLength" not in schema_text
    assert "maxItems" not in schema_text

    parsed = ScopeExtraction.model_validate({
        "items": [], "suggestions": [], "vague_terms": [], "questions": [],
        "scope_comparisons": [{
            "quote": "Add wishlist support.",
            "previous_id": "",
            "classification": "new",
            "proposed_description": "   ",
        }],
    })
    assert parsed.scope_comparisons[0].previous_id is None
    assert parsed.scope_comparisons[0].proposed_description is None

    with pytest.raises(ValidationError):
        ScopeExtraction.model_validate({
            "items": [], "suggestions": [], "vague_terms": [], "questions": [],
            "scope_comparisons": [{
                "quote": "Modify scope.", "classification": "modified",
                "proposed_description": "x" * 10001,
            }],
        })
    with pytest.raises(ValidationError):
        ScopeExtraction.model_validate({
            "items": [], "suggestions": [], "vague_terms": [], "questions": [],
            "scope_comparisons": [{
                "quote": "Modify scope.", "classification": "modified",
                "affected_ids": [f"id-{i}" for i in range(31)],
            }],
        })
    with pytest.raises(ValidationError):
        ScopeExtraction.model_validate({
            "items": [], "suggestions": [], "vague_terms": [], "questions": [],
            "scope_comparisons": [{"quote": f"Item {i}", "classification": "new"} for i in range(201)],
        })


def test_scope_submission_with_real_client_change_message_and_failure_preserves_approved_scope(client, gemini_http):
    source_parts = [
        ("I need an e-commerce website for my clothing brand.", "deliverable"),
        ("pay using Stripe.", "feature"),
        ("The website should support English only.", "constraint"),
        ("My budget is ₹80,000 and the launch deadline is February 15, 2027.", "budget"),
    ]
    url, original = baseline(client, saved_brief(client, gemini_http, *source_parts))

    reply_with(gemini_http, httpx2.Response(400, json={
        "error": {"code": 400, "message": "constraint has too many states"},
    }))
    change_msg = (
        "Replace Stripe with Razorpay for payments.\n"
        "The website should support English and Hindi.\n"
        "Add customer wishlists."
    )
    failed = client.post(url + "/submissions", json={"source_text": change_msg})
    assert failed.status_code == 502
    assert failed.json() == {"detail": "Gemini could not complete the extraction."}
    assert client.get(url + "/versions/latest").json() == original
    assert client.get(url + "/submissions").json() == []

    rows = {row["evidence_quote"]: row for row in original["requirements"]}
    fenced_payload = {
        **result([
            item("Replace Stripe with Razorpay for payments.", "Replace Stripe with Razorpay for payments.", category="feature"),
            item("The website should support English and Hindi.", "The website should support English and Hindi.", category="constraint"),
            item("Add customer wishlists.", "Add customer wishlists.", category="feature"),
        ]),
        "scope_comparisons": [
            {
                "quote": "The website should support English and Hindi.",
                "previous_id": rows["The website should support English only."]["id"],
                "classification": "modified",
                "proposed_description": "The website should support English and Hindi.",
                "affected_ids": [],
            },
            {
                "quote": "Add customer wishlists.",
                "previous_id": "",
                "classification": "new",
                "proposed_description": "   ",
                "affected_ids": [],
            },
        ],
    }
    reply_with(gemini_http, gemini_response("```json\n" + json.dumps(fenced_payload) + "\n```"))
    response = client.post(url + "/submissions", json={"source_text": change_msg})
    assert response.status_code == 201, response.text
    wire_schema = json.dumps(json.loads(gemini_http.call_args.args[0].content)["generationConfig"]["responseJsonSchema"])
    assert "maxLength" not in wire_schema and "maxItems" not in wire_schema

    submission = response.json()
    modified = find(submission, "modified")
    new_req = find(submission, "new")
    assert modified["proposed_requirement"]["description"] == "The website should support English and Hindi."
    assert new_req["new_source_quote"] == "Add customer wishlists."

    assert review(client, url, submission, modified, 1).status_code == 200
    assert review(client, url, submission, new_req, 2).status_code == 200
    latest = client.get(url + "/versions/latest").json()
    assert latest["version"] == 3
    assert client.get(url + "/versions/1").json() == original
    descriptions = {row["description"] for row in latest["requirements"]}
    assert "The website should support English and Hindi." in descriptions
    assert "Add customer wishlists." in descriptions


def test_scope_submission_retries_and_falls_back_to_adaption_preserving_scope_on_failure(
    client, gemini_http, monkeypatch,
):
    from .test_adaption import adaption_response

    url, original = baseline(client, saved_brief(client, gemini_http, ("Use Stripe for payments.", "dependency")))
    settings = client.app.state.settings
    settings.extraction_retries = 1
    settings.extraction_fallback_provider = "adaption"
    settings.adaption_api_key = SecretStr("offline-adaption-key")

    replacement = "Replace Stripe with PayPal."
    adaption_mock = gemini_http.__class__(side_effect=[
        adaption_response({
            **result([item(replacement, replacement, category="dependency")]),
            "scope_comparisons": [{"quote": replacement, "previous_id": original["requirements"][0]["id"],
                                   "classification": "replaced", "affected_ids": []}],
        }),
    ])
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", lambda transport, req: adaption_mock(req))
    gemini_calls = gemini_http.call_count
    gemini_http.side_effect = [
        httpx2.Response(500, json={"error": {"code": 500, "message": "temporary upstream fault"}}),
        httpx2.Response(500, json={"error": {"code": 500, "message": "temporary upstream fault"}}),
    ]

    ok = client.post(url + "/submissions", json={"source_text": replacement})
    assert ok.status_code == 201, ok.text
    assert gemini_http.call_count == gemini_calls + 2
    assert adaption_mock.call_count == 1
    assert find(ok.json(), "replaced")["new_source_quote"] == replacement

    second_msg = "Add an invoicing export."
    gemini_http.side_effect = [
        httpx2.Response(502, json={"error": {"code": 502, "message": "bad gateway"}}),
        httpx2.Response(502, json={"error": {"code": 502, "message": "bad gateway"}}),
    ]
    adaption_mock.side_effect = [httpx.Response(503, json={"error": {"message": "overloaded"}})]
    failed = client.post(url + "/submissions", json={"source_text": second_msg})
    assert failed.status_code == 503
    assert client.get(url + "/versions/latest").json() == original
    assert len(client.get(url + "/submissions").json()) == 1


def test_existing_combined_budget_and_deadline_updates_without_duplicates_and_preserves_partial_approvals(
    client, gemini_http, app,
):
    from uuid import uuid4

    combined = "The budget is ₹60,000 and the launch deadline is March 1, 2027."
    budget_id, deadline_id = str(uuid4()), str(uuid4())
    with Session(app.state.engine) as session:
        analysis = Analysis(owner=client.test_owner, project_name="DineFlow Legacy", source_text=combined)
        session.add(analysis)
        session.flush()
        aid = str(analysis.analysis_id)
        session.add(ScopeVersion(
            analysis_id=analysis.analysis_id,
            version=1,
            approved_at="2026-12-18T00:00:00+00:00",
            approved_by=client.test_owner,
            requirements=[
                {
                    "id": budget_id, "category": "budget", "description": combined,
                    "original_description": combined, "status": "confirmed",
                    "evidence_quote": combined, "start_offset": 0, "end_offset": len(combined),
                    "user_status": "accepted", "source_id": aid,
                },
                {
                    "id": deadline_id, "category": "deadline", "description": combined,
                    "original_description": combined, "status": "confirmed",
                    "evidence_quote": combined, "start_offset": 0, "end_offset": len(combined),
                    "user_status": "accepted", "source_id": aid,
                },
            ],
        ))
        session.commit()

    url = f"/api/analyses/{aid}/scope"
    v1 = client.get(url + "/versions/1").json()
    update_msg = "Increase the budget to ₹75,000.\n\nMove the launch deadline to March 15."
    submission = message(client, gemini_http, url, update_msg, [
        item("Increase the budget to ₹75,000.", "Increase the budget to ₹75,000.", category="budget"),
        item("Move the launch deadline to March 15.", "Move the launch deadline to March 15.", category="deadline"),
    ])
    changes = submission["changes"]
    assert len(changes) == 2
    by_prev = {ch["previous_requirement"]["id"]: ch for ch in changes}
    assert set(by_prev) == {budget_id, deadline_id}
    assert by_prev[budget_id]["classification"] == "modified"
    assert by_prev[budget_id]["proposed_requirement"]["description"] == (
        "The budget is ₹75,000 and the launch deadline is March 1, 2027."
    )
    assert by_prev[deadline_id]["classification"] == "modified"
    assert by_prev[deadline_id]["proposed_requirement"]["description"] == (
        "The budget is ₹60,000 and the launch deadline is March 15, 2027."
    )

    # Partial approval updates only the approved item while preserving unaffected values and v1 history.
    assert review(client, url, submission, by_prev[budget_id], 1).status_code == 200
    v2 = {row["id"]: row["description"] for row in client.get(url + "/versions/latest").json()["requirements"]}
    assert v2 == {
        budget_id: "The budget is ₹75,000 and the launch deadline is March 1, 2027.",
        deadline_id: combined,
    }
    assert client.get(url + "/versions/1").json() == v1


def test_single_combined_requirement_merges_multi_clause_updates_and_preserves_partial_changes(
    client, gemini_http, app,
):
    from uuid import uuid4

    combined = "The budget is ₹60,000 and the launch deadline is March 1, 2027."
    single_id = str(uuid4())
    with Session(app.state.engine) as session:
        analysis = Analysis(owner=client.test_owner, project_name="Single Combined", source_text=combined)
        session.add(analysis)
        session.flush()
        aid = str(analysis.analysis_id)
        session.add(ScopeVersion(
            analysis_id=analysis.analysis_id,
            version=1,
            approved_at="2026-12-18T00:00:00+00:00",
            approved_by=client.test_owner,
            requirements=[{
                "id": single_id, "category": "budget", "description": combined,
                "original_description": combined, "status": "confirmed",
                "evidence_quote": combined, "start_offset": 0, "end_offset": len(combined),
                "user_status": "accepted", "source_id": aid,
            }],
        ))
        session.commit()

    url = f"/api/analyses/{aid}/scope"
    partial = message(client, gemini_http, url, "Increase the budget to ₹75,000.", [
        item("Increase the budget to ₹75,000.", "Increase the budget to ₹75,000.", category="budget"),
    ])
    assert len(partial["changes"]) == 1
    assert partial["changes"][0]["classification"] == "modified"
    assert partial["changes"][0]["proposed_requirement"]["description"] == (
        "The budget is ₹75,000 and the launch deadline is March 1, 2027."
    )

    both_msg = "Increase the budget to ₹75,000.\n\nMove the launch deadline to March 15."
    both = message(client, gemini_http, url, both_msg, [
        item("Increase the budget to ₹75,000.", "Increase the budget to ₹75,000.", category="budget"),
        item("Move the launch deadline to March 15.", "Move the launch deadline to March 15.", category="deadline"),
    ])
    assert len(both["changes"]) == 1
    change = both["changes"][0]
    assert change["classification"] == "modified"
    assert change["previous_requirement"]["id"] == single_id
    assert change["proposed_requirement"]["description"] == (
        "The budget is ₹75,000 and the launch deadline is March 15, 2027."
    )
    span = change["new_evidence"]
    assert both_msg[span["start_offset"]:span["end_offset"]] == change["new_source_quote"]
    assert review(client, url, both, change, 1).status_code == 200
    assert client.get(url + "/versions/latest").json()["requirements"][0]["description"] == (
        "The budget is ₹75,000 and the launch deadline is March 15, 2027."
    )
    assert client.get(url + "/versions/1").json()["requirements"][0]["description"] == combined


@pytest.mark.parametrize(("new_date", "expected"), [
    ("April 20", "April 20, 2027"),
    ("April 20 2028", "April 20 2028"),
    ("20th April 2028", "20th April 2028"),
])
def test_deadline_update_keeps_full_date_and_preserves_client_quote(client, gemini_http, new_date, expected):
    original = "The launch deadline is March 1, 2027."
    url, snapshot = baseline(client, saved_brief(client, gemini_http, (original, "deadline")))
    source = f"Move the launch deadline to {new_date}."
    submitted = message(client, gemini_http, url, source, [item(source, source, category="deadline")])
    proposal = find(submitted, "modified")
    assert proposal["new_source_quote"] == source
    assert proposal["proposed_requirement"]["description"] == f"The launch deadline is {expected}."
    assert review(client, url, submitted, proposal, 1).status_code == 200
    assert client.get(url + "/versions/1").json() == snapshot
    latest = client.get(url + "/versions/latest").json()
    assert latest["requirements"][0]["description"] == f"The launch deadline is {expected}."


def test_deadline_replacement_does_not_leave_a_second_year(client, gemini_http):
    original = "The launch deadline is March 1, 2027."
    url, _ = baseline(client, saved_brief(client, gemini_http, (original, "deadline")))
    source = "Replace March 1 with April 20, 2028."
    submitted = message(client, gemini_http, url, source, [item(source, source, category="deadline")])
    proposal = find(submitted, "replaced")
    assert proposal["proposed_requirement"]["description"] == "The launch deadline is April 20, 2028."
