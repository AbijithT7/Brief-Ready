"""Scored synthetic briefs with noisy drafts and optional live Gemini evaluation."""

import json
from pathlib import Path

import pytest

from .gemini_fakes import item, result
from .test_extraction_evaluation import evaluate  # noqa: F401


BRIEFS = json.loads(Path(__file__).with_name("stage3_briefs.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", BRIEFS, ids=[case["name"] for case in BRIEFS])
def test_stage3_brief(case, evaluate, record_property):
    draft = result(
        items=[item(quote, quote, status, category) for quote, category, status in case["draft"]],
        vague_terms=case.get("vague_draft", []),
    )
    data = evaluate(case["source"], draft)
    missed = [
        (phrase, category, status)
        for phrase, category, status in case["expected"]
        if not any(
            phrase.casefold() in row["description"].casefold()
            and category == row["category"]
            and status == row["status"]
            for row in data["items"]
        )
    ]
    record_property("expected_facts", len(case["expected"]))
    record_property("correct_facts", len(case["expected"]) - len(missed))
    assert not missed, data["items"]

    active = [row for row in data["items"] if row["status"] in {"confirmed", "unclear"}]
    unsupported = [
        row for row in active if not row["evidence_quote"] or (
            row["status"] == "confirmed" and not any(
                phrase.casefold() in row["description"].casefold() and status == "confirmed"
                for phrase, _, status in case["expected"]
            )
        )
    ]
    assert not unsupported
    assert len({(row["category"], row["start_offset"], row["end_offset"]) for row in active}) == len(active)
    if case["name"] == "simple_print_handover":
        assert len(active) == len(case["expected"])
    terms = {row["term"].casefold() for row in data["vague_terms"]}
    assert set(case.get("vague_expected", [])) <= terms
    assert not terms.intersection(case.get("vague_forbidden", []))
    for quote in case.get("superseded", []):
        assert all(row["evidence_quote"] != quote for row in active)
        assert any(quote in (row.get("revision_context") or {}).get("superseded_quotes", []) for row in active)
    for phrase in case.get("forbidden", []):
        assert phrase not in json.dumps([data["items"], data["vague_terms"], data["questions"]])
