"""Regression tests for Stage 3 extraction, classification, and evaluation improvements."""

import json
from pathlib import Path

import httpx
from pydantic import SecretStr

from .gemini_fakes import gemini_response, item, reply_with, result, submit
from .test_adaption import adaption_response


def _assert_offsets(source: str, rows: list[dict]) -> None:
    for row in rows:
        quote = row["evidence_quote"]
        if quote is None:
            assert row["start_offset"] is None and row["end_offset"] is None
            assert row["status"] != "confirmed"
        else:
            assert source[row["start_offset"]:row["end_offset"]] == quote
            assert row["description"] == quote


def test_preservation_statement_is_constraint_even_if_provider_labels_requirement(client, gemini_http):
    source = "Keep the existing membership numbers."
    reply_with(gemini_http, gemini_response(result(items=[
        item(source, source, category="requirement"),
    ])))
    data = submit(client, source).json()
    saved, = data["items"]
    assert saved["category"] == "constraint" and saved["status"] == "confirmed"
    _assert_offsets(source, data["items"])


def test_data_import_is_requirement_not_content(client, gemini_http):
    source = "Import the 240 active members from the supplied CSV."
    reply_with(gemini_http, gemini_response(result(items=[
        item(source, source, category="content"),
    ])))
    data = submit(client, source).json()
    saved, = data["items"]
    assert saved["category"] == "requirement" and saved["status"] == "confirmed"
    _assert_offsets(source, data["items"])


def test_design_request_with_subjective_term_stays_confirmed_and_vague_term_is_kept(client, gemini_http):
    source = "Give the library catalogue a modern look."
    question = {
        "question": "Which design references define the modern look?",
        "decision": "catalogue visual style",
        "impact": "acceptance",
    }
    reply_with(gemini_http, gemini_response(result(
        items=[item(source, source, "unclear", "design", questions=[question])],
        vague_terms=[{
            "term": "modern look",
            "context": source,
            "question": question["question"],
            "reason": "Visual direction is undefined.",
        }],
    )))
    data = submit(client, source).json()
    saved, = data["items"]
    assert saved["category"] == "design" and saved["status"] == "confirmed"
    term, = data["vague_terms"]
    assert term["term"] == "modern"
    assert source[term["start_offset"]:term["end_offset"]] == term["term"]
    _assert_offsets(source, data["items"])


def test_metric_definition_splits_from_request_sentence(client, gemini_http):
    request = "Make search fast."
    definition = "By fast we mean p95 below 250 ms on the supplied laptop."
    source = f"{request} {definition}"
    reply_with(gemini_http, gemini_response(result(items=[
        item(source, source, category="feature"),
    ])))
    data = submit(client, source).json()
    rows = data["items"]
    assert any(
        row["category"] == "requirement" and row["status"] == "confirmed"
        and row["evidence_quote"] == request
        for row in rows
    ), rows
    assert any(
        row["category"] == "acceptance_criterion" and row["status"] == "confirmed"
        and row["evidence_quote"] == definition
        for row in rows
    ), rows
    assert not any(row["term"].casefold() == "fast" for row in data["vague_terms"])
    _assert_offsets(source, rows)


def test_definition_recovery_restores_omitted_request_sentence(client, gemini_http):
    request = "Make search fast."
    definition = "By fast we mean p95 below 250 ms on the supplied laptop."
    source = f"{request} {definition}"
    reply_with(gemini_http, gemini_response(result(items=[
        item(definition, definition, category="acceptance_criterion"),
    ])))
    data = submit(client, source).json()
    assert any(
        row["category"] == "requirement" and row["evidence_quote"] == request
        for row in data["items"]
    ), data["items"]
    _assert_offsets(source, data["items"])


def test_speculative_provider_invented_missing_gaps_are_not_kept(client, gemini_http):
    source = (
        "Develop a safety inspection app for construction sites. "
        "Inspectors must complete a checklist."
    )
    reply_with(gemini_http, gemini_response(result(items=[
        item("Develop a safety inspection app for construction sites.",
             "Develop a safety inspection app for construction sites.", category="deliverable"),
        item("Inspectors must complete a checklist.", "Inspectors must complete a checklist.",
             category="feature"),
        item("Target platform(s) the app must support", status="missing", category="requirement"),
        item("Checklist fields and labels", status="missing", category="content"),
        item("Brand colours for the app", status="missing", category="design"),
    ])))
    data = submit(client, source).json()
    assert [row["status"] for row in data["items"]] == ["confirmed", "confirmed"]
    assert not any(row["status"] == "missing" for row in data["items"])


def test_omitted_deliverable_sentence_is_recovered_without_fabrication(client, gemini_http):
    source = "Design an A5 flyer. Deliver a print-ready PDF. Keep our existing logo."
    reply_with(gemini_http, gemini_response(result(items=[
        item("Deliver a print-ready PDF.", "Deliver a print-ready PDF.", category="deliverable"),
        item("Keep our existing logo.", "Keep our existing logo.", category="constraint"),
    ])))
    data = submit(client, source).json()
    design = [row for row in data["items"] if row["evidence_quote"] == "Design an A5 flyer."]
    assert len(design) == 1 and design[0]["category"] == "deliverable"
    assert design[0]["status"] == "confirmed"
    assert all(row["status"] != "missing" for row in data["items"])
    _assert_offsets(source, data["items"])


def test_gemini_and_adaption_produce_consistent_structured_outputs(
    client, gemini_http, monkeypatch,
):
    source = "Build a modern booking page. Keep the existing logo. Budget: £2,000."
    payload = result(
        items=[
            item("Build a modern booking page.", "Build a modern booking page.", category="deliverable"),
            item("Keep the existing logo.", "Keep the existing logo.", category="constraint"),
            item("Budget: £2,000.", "Budget: £2,000.", category="budget"),
        ],
        vague_terms=[{
            "term": "modern", "context": "Build a modern booking page.",
            "question": "Which visual references apply?",
        }],
    )
    from .gemini_fakes import gemini_response

    reply_with(gemini_http, gemini_response(payload))
    gemini = submit(client, source).json()
    assert client.delete(f"/api/analyses/{gemini['analysis_id']}").status_code == 200

    client.app.state.settings.extraction_provider = "adaption"
    client.app.state.settings.adaption_api_key = SecretStr("offline-adaption-key")
    client.app.state.settings.adaption_model = "offline-model"
    monkeypatch.setattr(
        httpx.HTTPTransport, "handle_request",
        lambda transport, req: adaption_response(payload),
    )
    adaption = submit(client, source).json()

    def normalized(data):
        items = [
            {key: row[key] for key in (
                "category", "description", "status", "evidence_quote",
                "start_offset", "end_offset", "user_status",
            )}
            for row in data["items"]
        ]
        return {
            "items": items,
            "vague_terms": [
                {key: term[key] for key in (
                    "term", "context", "question", "start_offset", "end_offset",
                )}
                for term in data["vague_terms"]
            ],
            "questions": [
                {key: q[key] for key in ("question", "priority", "user_status")}
                for q in data["questions"]
            ],
        }

    assert normalized(gemini) == normalized(adaption)


def test_human_edits_clarification_answers_and_source_evidence_are_preserved(client, gemini_http):
    quote = "Build a booking page."
    source = f"{quote} Keep the existing logo."
    question = {
        "question": "What date should the booking page launch?",
        "decision": "booking page launch date",
        "impact": "schedule",
    }
    reply_with(gemini_http, gemini_response(result(
        items=[
            item(quote, quote, "unclear", "deliverable", questions=[question]),
            item("Keep the existing logo.", "Keep the existing logo.", category="constraint"),
        ],
        questions=[],
    )))
    data = submit(client, source).json()
    row = next(r for r in data["items"] if r["evidence_quote"] == quote)
    q = next(q for q in data["questions"] if "launch" in q["question"].lower())
    edited = client.patch(f"/api/items/{row['id']}", json={
        "description": "Publish the booking page for workshop visitors.",
    })
    assert edited.status_code == 200
    answered = client.patch(f"/api/questions/{q['id']}", json={
        "answer": "Launch on 15 June 2028", "resolution": "resolved",
    })
    assert answered.status_code == 200 and answered.json()["resolution"] == "resolved"
    detail = client.get(f"/api/analyses/{data['analysis_id']}").json()
    saved = next(r for r in detail["items"] if r["id"] == row["id"])
    assert saved["description"] == "Publish the booking page for workshop visitors."
    assert saved["original_description"] == quote
    assert saved["evidence_quote"] == quote
    assert source[saved["start_offset"]:saved["end_offset"]] == quote
    assert saved["clarification_answers"][0]["answer"] == "Launch on 15 June 2028"


def test_evaluation_dataset_has_diverse_valid_synthetic_briefs():
    path = Path(__file__).with_name("eval_briefs.json")
    cases = json.loads(path.read_text(encoding="utf-8"))
    assert len(cases) >= 50
    assert len({case["name"] for case in cases}) == len(cases)
    assert len({case["source"] for case in cases}) == len(cases)
    categories = {
        "requirement", "deliverable", "feature", "deadline", "timeline", "budget",
        "person", "responsibility", "constraint", "dependency", "acceptance_criterion",
        "objective", "preference", "exclusion", "design", "usability", "content",
    }
    statuses = {"confirmed", "unclear", "missing"}
    total_expected = 0
    nonempty = 0
    for case in cases:
        assert case["source"].strip()
        if case["expected"]:
            nonempty += 1
        for phrase, category, status in case["expected"]:
            assert category in categories, (case["name"], category)
            assert status in statuses, (case["name"], status)
            if status != "missing":
                assert phrase.casefold() in case["source"].casefold(), (case["name"], phrase)
            total_expected += 1
    assert nonempty >= 55
    assert total_expected >= 200
    assert sum(1 for case in cases if case.get("vague_expected")) >= 8
    assert sum(1 for case in cases if any(e[2] == "missing" for e in case["expected"])) >= 5
    assert any(case.get("superseded") for case in cases)
    assert any(case.get("forbidden") for case in cases)
    assert any(len(case["expected"]) == 0 for case in cases)
