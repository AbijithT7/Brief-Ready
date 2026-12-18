import json
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import UUID

from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.migrations import migrate
from app.models import AmbiguitySimulation, Analysis, ClarificationQuestion, ExtractedItem, VagueTerm
from .gemini_fakes import gemini_response, item, reply_with, result, submit


QUOTE = "Build a modern homepage."
QUESTION = "Which design direction should define the homepage?"


def brief(client, gemini_http, quote=QUOTE, *, vague=True, unclear=False):
    output = result([item(quote, quote, category="deliverable", status="unclear" if unclear else "confirmed")],
                    vague_terms=[{"term": "modern", "context": quote, "question": QUESTION}] if vague else [],
                    questions=[{"question": QUESTION, "priority": "P3", "related_item_index": 0}])
    reply_with(gemini_http, gemini_response(output))
    response = submit(client, quote)
    assert response.status_code == 201, response.text
    return response.json()


def options(quote=QUOTE):
    return [
        {
            "title": "Minimal editorial layout", "explanation": "Could mean a restrained visual treatment.",
            "implementation": "Use a reusable text and image grid with quiet typography.",
            "scope_implications": [{"area": "design", "implication": "May need fewer custom components."}],
            "material_scope_change": False, "supporting_quote": quote,
        },
        {
            "title": "Motion-led homepage", "explanation": "Could mean a more interactive visual presentation.",
            "implementation": "Add transitions and reduced-motion behavior to the hero.",
            "scope_implications": [{"area": "timeline", "implication": "Could add animation and accessibility testing."}],
            "material_scope_change": True, "supporting_quote": quote,
        },
    ]


def candidate(client, data):
    base = f"/api/analyses/{data['analysis_id']}/simulations"
    rows = client.get(base).json()
    assert rows, data
    return base, rows[0], f"{base}/{rows[0]['question']['id']}"


def generate(client, gemini_http, endpoint, drafts=None):
    reply_with(gemini_http, gemini_response({"interpretations": options() if drafts is None else drafts}))
    return client.post(endpoint + "/generate")


def act(client, endpoint, simulation, action, **payload):
    return client.patch(endpoint, json={
        "action": action, "expected_revision": simulation["revision"],
        "expected_question_revision": simulation["question_revision"], **payload,
    })


def test_comparison_reuses_evidence_and_question_and_filters_unsupported_assumptions(client, gemini_http):
    data = brief(client, gemini_http)
    base, target, url = candidate(client, data)
    requirement_id = data["items"][0]["id"]
    drafts = options()
    drafts[0]["related_requirement_ids"] = [requirement_id, "not-a-project-requirement"]
    fabricated = {**drafts[0], "title": "Invented preference", "implementation": "Build a private dashboard.",
                  "explanation": "The client prefers a private dashboard."}
    response = generate(client, gemini_http, url, [*drafts, fabricated])
    assert response.status_code == 200, response.text
    simulation = response.json()
    assert len(simulation["interpretations"]) == 2
    assert simulation["question"]["id"] == target["question"]["id"]
    for row in simulation["interpretations"]:
        evidence = row["evidence"]
        assert evidence["source_id"] == data["analysis_id"]
        assert evidence["quote"] == QUOTE[evidence["start_offset"]:evidence["end_offset"]]
        assert row["origin"] == "ai_suggested" and row["related_requirement_ids"] == [requirement_id]
    assert any(option["material_scope_change"] for option in simulation["interpretations"])
    assert client.get(base).json()[0]["has_simulation"]
    assert len(client.get(f"/api/analyses/{data['analysis_id']}").json()["questions"]) == len(data["questions"])
    wire = json.loads(gemini_http.call_args.args[0].content)
    system_prompt = wire["systemInstruction"]["parts"][0]["text"]
    assert "2 to 3" in system_prompt and "speculative" in system_prompt.lower()
    payload = json.loads(wire["contents"][0]["parts"][0]["text"])
    assert payload["question"] == target["question"]["question"]
    calls = gemini_http.call_count
    assert client.post(url + "/generate").json() == simulation
    assert gemini_http.call_count == calls


def test_specific_requirement_and_bad_model_response_do_not_create_simulations(client, gemini_http):
    quote = "Deliver a three-page PDF report by 5 June."
    data = brief(client, gemini_http, quote, vague=False)
    base = f"/api/analyses/{data['analysis_id']}/simulations"
    assert client.get(base).json() == []
    calls = gemini_http.call_count
    assert client.post(f"{base}/{data['questions'][0]['id']}/generate").status_code == 409
    assert gemini_http.call_count == calls

    unclear = "Maybe build a separate reporting dashboard."
    _, _, url = candidate(client, brief(client, gemini_http, unclear, vague=False, unclear=True))
    drafts = options(unclear)
    drafts[1]["implementation"] = "Budget is $900 for three widgets."
    assert generate(client, gemini_http, url, drafts).status_code == 502
    assert client.get(url).status_code == 404


def test_human_rejection_client_request_and_actual_answer_use_existing_clarification(client, gemini_http):
    data = brief(client, gemini_http)
    _, _, url = candidate(client, data)
    simulation = generate(client, gemini_http, url).json()
    selected = simulation["interpretations"][0]["id"]
    simulation = act(client, url, simulation, "select", interpretation_id=selected).json()
    assert simulation["status"] == "selected" and simulation["selected_interpretation_id"] == selected
    assert act(client, url, simulation, "resolve").status_code == 422
    simulation = act(client, url, simulation, "reject_all").json()
    assert simulation["status"] == "rejected" and simulation["selected_interpretation_id"] is None
    simulation = act(client, url, simulation, "request_clarification").json()
    assert simulation["status"] == "awaiting_client" and simulation["question"]["resolution"] == "open"
    simulation = act(client, url, simulation, "record_answer", client_answer="Maybe later").json()
    assert act(client, url, simulation, "resolve").status_code == 422
    answer = "Use the existing typography and keep the hero static."
    simulation = act(client, url, simulation, "record_answer", client_answer=answer).json()
    assert simulation["question"]["answer"] == answer and simulation["question"]["resolution"] == "open"
    simulation = act(client, url, simulation, "resolve").json()
    assert simulation["status"] == "resolved" and simulation["scope_review"] is None
    assert simulation["history"][-1]["by"] == client.test_owner
    saved = client.get(f"/api/analyses/{data['analysis_id']}").json()
    assert saved["items"][0]["evidence_quote"] == QUOTE
    assert saved["questions"][0]["answer"] == answer and saved["questions"][0]["resolution"] == "resolved"
    assert client.patch(f"/api/items/{saved['items'][0]['id']}", json={"user_status": "accepted"}).status_code == 200
    response = client.post(f"/api/analyses/{data['analysis_id']}/scope/versions")
    assert response.status_code == 201, response.text
    requirement = response.json()["requirements"][0]
    assert requirement["clarification_answers"][0]["answer"] == answer
    assert requirement["interpretation_decisions"][0]["question_id"] == simulation["question"]["id"]


def test_confirmed_interpretation_uses_scope_review_and_keeps_historical_versions(client, gemini_http):
    data = brief(client, gemini_http)
    _, _, url = candidate(client, data)
    requirement_id = data["items"][0]["id"]
    assert client.patch(f"/api/items/{requirement_id}", json={"user_status": "accepted"}).status_code == 200
    scope = f"/api/analyses/{data['analysis_id']}/scope"
    version_one = client.post(scope + "/versions").json()
    simulation = generate(client, gemini_http, url).json()
    choices = [entry["id"] for entry in simulation["interpretations"]]

    def confirm(state, choice, answer):
        state = act(client, url, state, "record_answer", client_answer=answer).json()
        state = act(client, url, state, "select", interpretation_id=choice).json()
        response = act(client, url, state, "resolve")
        assert response.status_code == 200, response.text
        return response.json()

    def approve(state, expected):
        link = state["scope_review"]
        return client.patch(f"{scope}/submissions/{link['submission_id']}/changes/{link['change_id']}",
                            json={"decision": "approved", "expected_version": expected})

    answer = "\nUse a static hero and a restrained design.  "
    simulation = confirm(simulation, choices[0], answer)
    assert client.get(scope + "/versions/latest").json() == version_one
    approval = approve(simulation, 1)
    assert approval.status_code == 200, approval.text
    change = approval.json()["changes"][0]
    assert change["original_source_quote"] == QUOTE and change["new_source_quote"] == answer
    evidence = change["new_evidence"]
    assert approval.json()["source_text"][evidence["start_offset"]:evidence["end_offset"]] == answer
    version_two = client.get(scope + "/versions/latest").json()
    assert version_two["requirements"][0]["interpretation_decisions"][0]["interpretation_id"] == choices[0]
    assert version_two["requirements"][0]["clarification_answers"][0]["answer"] == answer

    changed_answer = "Use subtle transitions and support reduced motion."
    simulation = confirm(simulation, choices[1], changed_answer)
    assert client.get(scope + "/versions/latest").json() == version_two
    question_id = simulation["question"]["id"]
    response = client.patch(f"/api/questions/{question_id}", json={"answer": "Use only fade transitions."})
    assert response.status_code == 200, response.text
    assert approve(simulation, 2).status_code == 409
    simulation = client.get(url).json()
    simulation = act(client, url, simulation, "resolve").json()
    assert approve(simulation, 2).status_code == 200
    version_three = client.get(scope + "/versions/latest").json()
    assert version_three["requirements"][0]["interpretation_decisions"][0]["interpretation_id"] == choices[1]
    assert version_three["requirements"][0]["clarification_answers"][0]["answer"] == "Use only fade transitions."
    assert client.get(scope + "/versions/1").json() == version_one
    assert client.get(scope + "/versions/2").json() == version_two


def test_concurrent_simulation_decisions_detect_stale_revision(client, gemini_http):
    _, _, url = candidate(client, brief(client, gemini_http))
    simulation = generate(client, gemini_http, url).json()
    gate = Barrier(2)

    def choose(row):
        gate.wait(timeout=10)
        return act(client, url, simulation, "select", interpretation_id=row["id"])

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(choose, simulation["interpretations"]))
    assert sorted(response.status_code for response in responses) == [200, 409]
    saved = client.get(url).json()
    assert saved["revision"] == simulation["revision"] + 1
    assert len(saved["history"]) == 2
    assert saved["selected_interpretation_id"] == next(r.json()["selected_interpretation_id"]
                                                      for r in responses if r.status_code == 200)


def test_additive_migration_preserves_existing_clarification(client, gemini_http, app):
    data = brief(client, gemini_http)
    with app.state.engine.begin() as connection:
        AmbiguitySimulation.__table__.drop(connection)
    migrate(app.state.engine)
    migrate(app.state.engine)
    assert "ambiguity_simulations" in inspect(app.state.engine).get_table_names()
    _, existing, url = candidate(client, data)
    assert existing["question"]["id"] in [question["id"] for question in data["questions"]]
    assert generate(client, gemini_http, url).status_code == 200


def test_legacy_unlinked_vague_term_attaches_to_the_requirement_containing_the_term(client, gemini_http, app):
    source = "Build a modern homepage and add chat."
    quotes = ["Build a modern homepage", "add chat"]
    start = source.index("modern")
    with Session(app.state.engine, expire_on_commit=False) as session:
        items = [
            ExtractedItem(
                category="feature", original_description=quote, status="confirmed", evidence_quote=quote,
                start_offset=source.index(quote), end_offset=source.index(quote) + len(quote),
            )
            for quote in quotes
        ]
        question = ClarificationQuestion(question=QUESTION, priority="P3")
        analysis = Analysis(
            owner=client.test_owner, project_name="Legacy homepage", source_text=source,
            items=items, questions=[question],
            vague_terms=[VagueTerm(term="modern", context=source, question=QUESTION,
                                  start_offset=start, end_offset=start + len("modern"))],
        )
        session.add(analysis)
        session.commit()
        expected_id = str(items[0].id)
        project = {"analysis_id": str(analysis.analysis_id)}
    _, target, url = candidate(client, project)
    assert target["requirement_id"] == expected_id
    response = generate(client, gemini_http, url, options(source))
    assert response.status_code == 200, response.text
    assert response.json()["question"]["related_item_id"] == expected_id
    assert response.json()["evidence"]["quote"] == source


def test_simulator_rejects_ungrounded_hallucinations_and_invented_scope_expansions(client, gemini_http):
    _, _, url = candidate(client, brief(client, gemini_http))
    base = options()

    fabricated_quote = {**base[1], "title": "Purple palette", "supporting_quote": "Use dark purple."}
    assert generate(client, gemini_http, url, [base[0], fabricated_quote]).status_code == 502

    invented_saas = {
        **base[1],
        "title": "Authenticated customer portal",
        "explanation": "Could also expand into user accounts and CRM integrations.",
        "implementation": "Add single sign-on login, a Stripe billing flow, and a mobile app.",
    }
    assert generate(client, gemini_http, url, [base[0], invented_saas]).status_code == 502

    too_many = [
        *base,
        {
            "title": "Structured case-study homepage",
            "explanation": "Could highlight recent work using a clean three-column card band.",
            "implementation": "Organize existing homepage sections around repeatable editorial cards.",
            "scope_implications": [{"area": "deliverables", "implication": "May shift copy hierarchy within the homepage."}],
            "material_scope_change": False,
            "supporting_quote": QUOTE,
        },
        {**invented_saas, "title": "Fourth option"},
    ]
    assert generate(client, gemini_http, url, too_many).status_code == 502

    valid = generate(client, gemini_http, url, [*base, invented_saas]).json()
    assert 2 <= len(valid["interpretations"]) <= 3
    assert all("CRM" not in item["explanation"] and "Stripe" not in item["implementation"]
               for item in valid["interpretations"])


def test_simulator_filters_repetitive_suggestions_and_duplicate_implication_areas(client, gemini_http):
    _, _, url = candidate(client, brief(client, gemini_http))
    base = options()
    paraphrased_duplicate = {
        "title": "Editorial minimal layout",
        "explanation": "Could indicate a restrained visual treatment with clean spacing.",
        "implementation": "Use a clean text and image grid with quiet typography.",
        "scope_implications": [{"area": "design", "implication": "May need fewer bespoke blocks."}],
        "material_scope_change": False,
        "supporting_quote": QUOTE,
    }
    assert generate(client, gemini_http, url, [base[0], paraphrased_duplicate]).status_code == 502

    base[0]["scope_implications"] = [
        {"area": "design", "implication": "May need fewer custom components."},
        {"area": "design", "implication": "Should reuse the primary grid tokens."},
        {"area": "deliverables", "implication": "Keeps the page template compact."},
    ]
    third_distinct = {
        "title": "Brand story landing flow",
        "explanation": "Could emphasize long-form narrative pacing instead of an interactive hero.",
        "implementation": "Arrange alternating visual bands that guide readers down the homepage.",
        "scope_implications": [{"area": "deliverables", "implication": "Requires structured editorial copy blocks."}],
        "material_scope_change": False,
        "supporting_quote": QUOTE,
    }
    response = generate(client, gemini_http, url, [base[0], paraphrased_duplicate, third_distinct])
    assert response.status_code == 200, response.text
    generated = response.json()["interpretations"]
    assert len(generated) == 2
    assert [row["title"] for row in generated] == ["Minimal editorial layout", "Brand story landing flow"]
    assert [impact["area"] for impact in generated[0]["scope_implications"]] == ["design", "deliverables"]
    assert all(row["origin"] == "ai_suggested" and row["evidence"]["quote"] == QUOTE for row in generated)
