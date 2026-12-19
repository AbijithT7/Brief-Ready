import json
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier

from fastapi.testclient import TestClient
from pypdf import PdfReader
from sqlalchemy import inspect

from app.migrations import migrate
from app.models import VerificationCriterion
from .conftest import authenticate
from .gemini_fakes import gemini_response, item, reply_with, result, submit
from .test_scope_history import baseline, find, message, review, saved_brief


QUOTE = "Display 6 projects on the homepage."


def draft(quote=QUOTE):
    return {
        "title": "Homepage project count",
        "verification_steps": "Open the homepage and count the visible project cards.",
        "expected_result": "Exactly 6 project cards appear.",
        "supporting_quote": quote,
    }


def publish(client, gemini_http, *requirements):
    brief = saved_brief(client, gemini_http, *requirements)
    scope, version = baseline(client, brief)
    return scope, scope.removesuffix("/scope") + "/definition-of-done/criteria", version


def generate(client, gemini_http, url, requirement, version=1, **reply):
    reply_with(gemini_http, gemini_response(reply or {"criteria": [draft()]}))
    return client.post(url + "/generate", json={
        "requirement_id": requirement["id"], "expected_scope_version": version,
    })


def transition(client, url, row, action, **extra):
    return client.patch(f"{url}/{row['id']}", json={"expected_revision": row["revision"], "action": action, **extra})


def attach(client, endpoint, row, **payload):
    return client.post(f"{endpoint}/{row['id']}/evidence", json={
        "expected_revision": row["revision"], "label": "Gallery test run", **payload,
    })


def test_generation_reuses_approved_requirements_deliverables_and_original_evidence(client, gemini_http):
    brief = saved_brief(client, gemini_http, (QUOTE, "feature"))
    url = f"/api/analyses/{brief['analysis_id']}/definition-of-done/criteria"
    calls = gemini_http.call_count
    assert generate(client, gemini_http, url, brief["items"][0]).status_code == 409
    assert gemini_http.call_count == calls
    _, snapshot = baseline(client, brief)
    requirement = snapshot["requirements"][0]
    response = generate(client, gemini_http, url, requirement)
    assert response.status_code == 200, response.text
    row, = response.json()["criteria"]
    assert row["requirement"] == requirement and row["scope_version"] == 1
    assert row["status"] == "not_started" and row["origin"] == "ai_suggested"
    assert not row["evidence"]
    span = row["supporting_evidence"]
    assert span["source_id"] == brief["analysis_id"]
    assert QUOTE[span["start_offset"]:span["end_offset"]] == span["quote"] == QUOTE
    checklist = client.get(f"/api/analyses/{brief['analysis_id']}").json()["checklist"]
    assert row["deliverable_ids"] == [task["id"] for task in checklist if requirement["id"] in task["requirement_ids"]]
    assert row["deliverable_ids"] and not any(task["completed"] for task in checklist)
    calls = gemini_http.call_count
    assert generate(client, gemini_http, url, requirement).json() == response.json()
    assert gemini_http.call_count == calls
    assert client.get(url, params={"scope_version": 1, "requirement_id": requirement["id"]}).json() == [row]


def test_generation_rejects_invented_quotes_thresholds_and_automatic_verification(client, gemini_http):
    _, url, snapshot = publish(client, gemini_http, (QUOTE, "feature"))
    target = snapshot["requirements"][0]
    fabricated = draft("The client requires 40 project cards.")
    invented = {**draft(), "expected_result": "All 40 cards appear within 100 milliseconds."}
    ambiguous = {**draft(), "expected_result": "The homepage looks modern."}
    generic = {**draft(), "verification_steps": "Verify the requirement.", "expected_result": "The feature works as expected."}
    expanded = {**draft(), "verification_steps": "Log in to the admin panel and count the visible project cards."}
    assert generate(client, gemini_http, url, target, criteria=[fabricated, invented, ambiguous, generic, expanded]).status_code == 502
    assert generate(client, gemini_http, url, target, criteria=[{**draft(), "status": "passed"}]).status_code == 502
    assert client.get(url).json() == []
    response = generate(client, gemini_http, url, target, criteria=[], clarification_needed="Which gallery is in scope?")
    assert response.json() == {"criteria": [], "clarification_needed": "Which gallery is in scope?"}
    response = generate(client, gemini_http, url, target, criteria=[draft(), {**draft(), "title": "Duplicate"}])
    assert len(response.json()["criteria"]) == 1


def test_review_records_human_decisions_and_requires_fresh_evidence_on_retry(client, gemini_http, app):
    _, url, snapshot = publish(client, gemini_http, (QUOTE, "feature"))
    row = generate(client, gemini_http, url, snapshot["requirements"][0]).json()["criteria"][0]
    assert transition(client, url, row, "approve").status_code == 409
    assert transition(client, url, row, "start").status_code == 409
    row = transition(client, url, row, "approve_definition").json()
    original = row
    definition = {key: row[key] for key in ("title", "verification_steps", "expected_result")} | {"title": "Verify the homepage"}
    row = transition(client, url, row, "edit_definition", definition=definition).json()
    assert row["definition_approval"] is None
    assert row["history"][-1]["previous_definition"]["title"] == original["title"]
    assert transition(client, url, original, "start").status_code == 409
    row = transition(client, url, row, "approve_definition").json()
    assert row["definition_approval"]["by"] == client.test_owner
    row = transition(client, url, row, "start").json()
    assert transition(client, url, row, "edit_definition", definition=definition).status_code == 409
    assert row["status"] == "in_progress"
    assert transition(client, url, row, "submit").status_code == 409
    assert attach(client, url, row, url="https://user:secret@example.test/qa").status_code == 422
    row = attach(client, url, row, notes="Observed only five cards.", url="https://example.test/runs/42").json()
    assert row["evidence"][0]["attached_by"] == client.test_owner
    row = transition(client, url, row, "submit").json()
    assert row["status"] == "needs_review"
    assert attach(client, url, row, notes="Would mutate submitted evidence.").status_code == 409
    other = TestClient(app)
    authenticate(other)
    assert transition(other, url, row, "approve").status_code == 404
    assert transition(client, url, row, "reject").status_code == 422
    stale = row
    row = transition(client, url, row, "reject", note="Only five project cards appeared.").json()
    assert row["status"] == "failed" and row["history"][-1]["by"] == client.test_owner
    assert row["history"][-1]["at"] and row["history"][-1]["evidence_ids"] == [row["evidence"][0]["id"]]
    assert transition(client, url, stale, "approve").status_code == 409
    row = transition(client, url, row, "start").json()
    assert transition(client, url, row, "submit").status_code == 409
    row = attach(client, url, row, notes="Observed six project cards in the deployed test build.").json()
    row = transition(client, url, row, "submit").json()
    row = transition(client, url, row, "approve", note="Reviewed the test output.").json()
    assert row["status"] == "passed"
    assert row["history"][-1]["evidence_ids"] == [row["evidence"][1]["id"]]
    assert row["history"][-1]["by"] == client.test_owner and row["history"][-1]["at"]
    assert len(row["evidence"]) == 2
    assert client.get(f"{url}/{row['id']}").json() == row


def test_approved_scope_changes_flag_only_the_linked_criterion_and_keep_history(client, gemini_http):
    other_quote = "Provide a contact form."
    scope, url, snapshot = publish(client, gemini_http, (QUOTE, "feature"), (other_quote, "feature"))
    accepted = {row["evidence_quote"]: row for row in snapshot["requirements"]}
    row = generate(client, gemini_http, url, accepted[QUOTE]).json()["criteria"][0]
    other = generate(client, gemini_http, url, accepted[other_quote], criteria=[{
        "title": "Contact form", "verification_steps": "Open the contact page.",
        "expected_result": "The contact form is visible.", "supporting_quote": other_quote,
    }]).json()["criteria"][0]
    row = transition(client, url, row, "approve_definition").json()
    row = transition(client, url, row, "start").json()
    row = attach(client, url, row, notes="Six cards visible.").json()
    row = transition(client, url, row, "submit").json()
    row = transition(client, url, row, "approve").json()
    replacement = "Replace 6 projects with 8 projects."
    submission = message(client, gemini_http, scope, replacement, [item(replacement, replacement, category="feature")])
    change = find(submission, "replaced")
    assert client.get(f"{url}/{row['id']}").json()["scope_impact"] is None
    approval = review(client, scope, submission, change, 1)
    assert approval.status_code == 200, approval.text
    assert any(impact["id"] == f"criterion:{row['id']}" and impact["status"] == "confirmed"
               for impact in find(approval.json(), "replaced")["impacts"])
    historical = client.get(f"{url}/{row['id']}").json()
    assert historical["status"] == "passed"
    assert historical["scope_impact"]["scope_version"] == 2 and historical["scope_impact"]["change_id"] == change["id"]
    assert historical["history"][:-1] == row["history"]
    assert client.get(f"{url}/{other['id']}").json()["scope_impact"] is None
    assert transition(client, url, historical, "start").status_code == 409
    assert generate(client, gemini_http, url, accepted[QUOTE]).status_code == 409
    assert generate(client, gemini_http, url, accepted[other_quote], 2).json()["criteria"][0] == other
    updated = {**draft(replacement), "expected_result": "Exactly 8 project cards appear."}
    response = generate(client, gemini_http, url, accepted[QUOTE], 2, criteria=[updated])
    assert response.status_code == 200, response.text
    new = response.json()["criteria"][0]
    assert new["scope_version"] == 2 and new["status"] == "not_started"
    assert new["id"] != row["id"] and new["requirement_id"] == row["requirement_id"]


def test_reverification_preserves_prior_scope_evidence_and_carries_unaffected_checks(client, gemini_http):
    contact = "Provide a contact form."
    scope, url, v1 = publish(client, gemini_http, (QUOTE, "feature"), (contact, "feature"))
    path = scope.removesuffix("/scope")
    accepted = {row["evidence_quote"]: row for row in v1["requirements"]}
    old = generate(client, gemini_http, url, accepted[QUOTE]).json()["criteria"][0]
    unaffected = generate(client, gemini_http, url, accepted[contact], criteria=[{
        "title": "Contact form check", "verification_steps": "Open the contact page.",
        "expected_result": "The contact form is visible.", "supporting_quote": contact,
    }]).json()["criteria"][0]

    def pass_with_evidence(row, notes):
        row = transition(client, url, row, "approve_definition").json()
        row = transition(client, url, row, "start").json()
        assert transition(client, url, row, "submit").status_code == 409
        row = attach(client, url, row, notes=notes).json()
        row = transition(client, url, row, "submit").json()
        response = transition(client, url, row, "approve")
        assert response.status_code == 200, response.text
        return response.json()

    old = pass_with_evidence(old, "Six visible in the original run.")
    unaffected = pass_with_evidence(unaffected, "Contact form displayed.")
    follow_up = "Actually, display 8 projects on the homepage."
    proposed = message(client, gemini_http, scope, follow_up, [item(follow_up, follow_up, category="feature")])
    modified = find(proposed, "modified")
    approval = review(client, scope, proposed, modified, 1)
    assert approval.status_code == 200, approval.text
    calls = gemini_http.call_count

    def pdf(version):
        response = client.get(path + "/export.pdf", params={"scope_version": version})
        assert response.status_code == 200, response.text
        return " ".join(" ".join(page.extract_text().split()) for page in PdfReader(BytesIO(response.content)).pages)

    assert "Re-verification needed" in pdf(2)
    guide = client.post(path + "/assistant", json={"question": "What is the Definition of Done?"}).json()["answer"]
    assert "Re-verification needed" in guide and "Contact form check (passed)" in guide
    body = {"requirement_id": old["requirement_id"], "expected_scope_version": 2, "revise_previous": True}
    response = client.post(url + "/generate", json=body)
    assert response.status_code == 200, response.text
    new = response.json()["criteria"][0]
    assert client.post(url + "/generate", json=body).json() == response.json()
    assert new["history"][0]["previous_criterion_id"] == old["id"]
    assert new["scope_version"] == 2 and new["evidence"] == [] and new["definition_approval"] is None
    assert new["supporting_evidence"]["quote"] == follow_up
    assert transition(client, url, new, "start").status_code == 409
    new = transition(client, url, new, "edit_definition", definition={
        **{field: new[field] for field in ("title", "verification_steps")},
        "expected_result": "Exactly 8 project cards appear.",
    }).json()
    new = pass_with_evidence(new, "Eight visible in the revised run.")
    assert new["status"] == "passed" and len(new["evidence"]) == 1
    assert gemini_http.call_count == calls
    assert client.get(f"{url}/{unaffected['id']}").json() == unaffected
    historical = client.get(f"{url}/{old['id']}").json()
    assert historical["history"][:-1] == old["history"] and historical["evidence"] == old["evidence"]
    assert client.get(scope + "/versions/1").json() == v1
    assert "Exactly 8 project cards appear." in pdf(2)
    assert "Contact form displayed." in pdf(2)
    assert "Six visible in the original run." in pdf(1)
    assert "Eight visible in the revised run." not in pdf(1)


def test_generation_uses_only_an_approved_simulator_decision(client, gemini_http, app):
    from app.main import create_app
    from .test_simulation import QUOTE as original, act, brief, candidate, generate as simulate

    brief_data = brief(client, gemini_http)
    scope, snapshot = baseline(client, brief_data)
    _, _, simulator = candidate(client, brief_data)
    simulation = simulate(client, gemini_http, simulator).json()
    interpretation = simulation["interpretations"][0]["id"]
    simulation = act(client, simulator, simulation, "select", interpretation_id=interpretation).json()
    actual_answer = "Display 6 project cards in a static grid."
    simulation = act(client, simulator, simulation, "record_answer", client_answer=actual_answer).json()
    simulation = act(client, simulator, simulation, "resolve").json()
    link = simulation["scope_review"]
    approval = client.patch(f"{scope}/submissions/{link['submission_id']}/changes/{link['change_id']}",
                            json={"decision": "approved", "expected_version": 1})
    assert approval.status_code == 200, approval.text
    url = scope.removesuffix("/scope") + "/definition-of-done/criteria"
    generated = generate(client, gemini_http, url, snapshot["requirements"][0], 2, criteria=[draft(actual_answer)])
    assert generated.status_code == 200, generated.text
    row = generated.json()["criteria"][0]
    assert row["requirement"]["evidence_quote"] == original
    assert row["supporting_evidence"]["source_id"] == link["submission_id"]
    wire = json.loads(gemini_http.call_args.args[0].content)
    context = json.loads(wire["contents"][0]["parts"][0]["text"])
    assert context["confirmed_interpretations"][0]["interpretation_id"] == interpretation
    assert context["approved_answers"][0]["answer"] == actual_answer
    assert "motion-led" not in json.dumps(context)

    reopened_app = create_app(app.state.settings)
    with TestClient(reopened_app, headers={"Authorization": client.headers["Authorization"]}) as reopened:
        assert reopened.get(simulator).json() == client.get(simulator).json()
        assert reopened.get(scope + "/versions/1").json() == snapshot
        assert reopened.get(scope + "/versions/2").json() == client.get(scope + "/versions/latest").json()
        assert reopened.get(scope + "/submissions/" + link["submission_id"]).json() == approval.json()
        assert reopened.get(url).json() == [row]


def test_concurrent_reviews_and_additive_migration(client, gemini_http, app):
    _, url, snapshot = publish(client, gemini_http, (QUOTE, "feature"))
    with app.state.engine.begin() as connection:
        VerificationCriterion.__table__.drop(connection)
    migrate(app.state.engine)
    migrate(app.state.engine)
    assert "verification_criteria" in inspect(app.state.engine).get_table_names()
    row = generate(client, gemini_http, url, snapshot["requirements"][0]).json()["criteria"][0]
    row = transition(client, url, row, "approve_definition").json()
    row = transition(client, url, row, "start").json()
    row = attach(client, url, row, notes="Six cards visible.").json()
    row = transition(client, url, row, "submit").json()
    gate = Barrier(2)

    def decide(action):
        gate.wait(timeout=10)
        return transition(client, url, row, action, note="Reviewed the evidence.")

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(decide, ("approve", "reject")))
    assert sorted(response.status_code for response in results) == [200, 409]
    current = client.get(f"{url}/{row['id']}").json()
    assert current["revision"] == row["revision"] + 1
    assert sum(event["action"] in {"approve", "reject"} for event in current["history"]) == 1


def test_legacy_criterion_without_supporting_quote_survives_scope_approval(client, gemini_http, app):
    scope, url, snapshot = publish(client, gemini_http, (QUOTE, "feature"))
    row, = generate(client, gemini_http, url, snapshot["requirements"][0]).json()["criteria"]
    row = transition(client, url, row, "approve_definition").json()
    with app.state.engine.begin() as connection:
        connection.exec_driver_sql("ALTER TABLE verification_criteria DROP COLUMN supporting_evidence")

    migrate(app.state.engine, initialize=True)
    migrate(app.state.engine, initialize=True)
    preserved, = client.get(url).json()
    assert preserved == {**row, "supporting_evidence": None}

    replacement = "Replace 6 projects with 8 projects."
    submission = message(client, gemini_http, scope, replacement, [item(replacement, replacement)])
    assert review(client, scope, submission, find(submission, "replaced"), 1).status_code == 200
    historical, = client.get(url).json()
    assert historical["id"] == row["id"]
    assert historical["history"][:-1] == row["history"]
    assert historical["scope_impact"]["scope_version"] == 2
    assert client.get(scope + "/versions/1").json() == snapshot


def test_scope_impact_flags_overlapping_sibling_requirement_without_flagging_unrelated(client, gemini_http, app):
    from uuid import UUID, uuid4
    from sqlalchemy.orm import Session
    from app.models import ScopeVersion

    shared_quote = "Display 6 featured cakes on the homepage gallery."
    unrelated_quote = "Provide a contact form."
    scope, url, snapshot = publish(
        client, gemini_http,
        (shared_quote, "feature"),
        (unrelated_quote, "feature"),
    )
    reqs = snapshot["requirements"]
    req_a = next(row for row in reqs if row["evidence_quote"] == shared_quote)
    req_unrelated = next(row for row in reqs if row["evidence_quote"] == unrelated_quote)
    # Add a sibling requirement in Scope v1 sharing the same verified source quote (different ID),
    # matching the real-world case where live AI extracts overlapping sibling requirements.
    req_b = {**req_a, "id": str(uuid4()), "description": "Feature bakery cakes on the homepage."}
    with Session(app.state.engine) as session:
        version_row = session.get(ScopeVersion, (UUID(snapshot["analysis_id"]), 1))
        version_row.requirements = [*version_row.requirements, req_b]
        session.commit()

    crit_a = generate(client, gemini_http, url, req_a, criteria=[{
        "title": "Featured cake count", "verification_steps": "Open the homepage gallery.",
        "expected_result": "Exactly 6 featured cakes appear.", "supporting_quote": shared_quote,
    }]).json()["criteria"][0]
    crit_a = transition(client, url, crit_a, "approve_definition").json()
    crit_a = transition(client, url, crit_a, "start").json()
    crit_a = attach(client, url, crit_a, notes="6 featured cakes verified.").json()
    crit_a = transition(client, url, crit_a, "submit").json()
    crit_a = transition(client, url, crit_a, "approve").json()

    crit_unrelated = generate(client, gemini_http, url, req_unrelated, criteria=[{
        "title": "Contact form visible", "verification_steps": "Open the contact page.",
        "expected_result": "The contact form is visible.", "supporting_quote": unrelated_quote,
    }]).json()["criteria"][0]

    replacement = "Replace bakery cakes on the homepage with 8 featured cakes."
    reply_with(gemini_http, gemini_response({
        "items": [{"category": "feature", "status": "confirmed", "evidence_quote": replacement, "questions": []}],
        "suggestions": [], "vague_terms": [], "questions": [],
        "scope_comparisons": [{
            "quote": replacement, "previous_id": req_b["id"], "classification": "replaced",
            "proposed_description": "Display 8 featured cakes on the homepage gallery.", "affected_ids": [],
        }],
    }))
    submission = client.post(scope + "/submissions", json={"source_text": replacement}).json()
    change = find(submission, "replaced")
    assert change["previous_requirement"]["id"] == req_b["id"]

    approval = review(client, scope, submission, change, 1)
    assert approval.status_code == 200, approval.text
    impacts = find(approval.json(), "replaced")["impacts"]
    assert any(impact["id"] == f"criterion:{crit_a['id']}" and impact["requirement_ids"] == [req_a["id"]]
               for impact in impacts)
    flagged = client.get(f"{url}/{crit_a['id']}").json()
    assert flagged["status"] == "passed"
    assert flagged["scope_impact"]["scope_version"] == 2
    assert flagged["evidence"] == crit_a["evidence"]
    assert flagged["history"][:-1] == crit_a["history"]
    assert client.get(f"{url}/{crit_unrelated['id']}").json()["scope_impact"] is None
