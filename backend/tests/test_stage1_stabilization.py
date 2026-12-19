"""Stage 1 stabilization regression tests covering P0-2, P0-3, P0-4, and P0-5."""
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.database import create_database_engine
from app.migrations import migrate
from app.models import Analysis, ClarificationQuestion, ExtractedItem
from app.schemas.extraction import GeminiExtraction
from .gemini_fakes import gemini_response, item as draft_item, reply_with, result, submit
from .test_adaption import adaption_response


# ---------------------------------------------------------------------------
# P0-2: Deliverable persistence, read-only GET/exports, and dismissal tracking
# ---------------------------------------------------------------------------


def test_p02_deleted_deliverables_stay_dismissed_across_reload_edits_clarifications_and_regeneration(
    client: TestClient, gemini_http,
):
    source = "Build a project gallery and create a contact form."
    reply_with(
        gemini_http,
        gemini_response(
            result(
                items=[
                    {
                        "category": "deliverable",
                        "status": "confirmed",
                        "summary": "Project gallery and contact form",
                        "evidence_quote": source,
                        "questions": [
                            {
                                "question": "How many gallery projects should be displayed?",
                                "decision": "gallery project count",
                                "impact": "acceptance",
                            }
                        ],
                    }
                ]
            )
        ),
    )
    created = submit(client, source)
    assert created.status_code == 201
    data = created.json()
    aid = data["analysis_id"]
    path = f"/api/analyses/{aid}"
    gallery_item = next(i for i in data["items"] if "gallery" in i["description"].lower())
    form_item = next(i for i in data["items"] if "contact form" in i["description"].lower())
    question = data["questions"][0]

    initial_checklist = data["checklist"]
    assert len(initial_checklist) == 2
    gallery_task = next(r for r in initial_checklist if "gallery" in r["description"].lower())
    form_task = next(r for r in initial_checklist if "contact form" in r["description"].lower())

    # Edit & complete the form task, add a manual task, and delete the gallery task.
    form_task["description"] = "Launch enquiry contact form"
    form_task["completed"] = True
    manual_task = {
        "id": "manual-handover",
        "description": "Share DNS credentials",
        "category": "Content & Setup",
        "requirement_ids": [],
        "completed": True,
        "manual": True,
        "edited": True,
        "status": "approved",
    }
    patched = client.patch(path, json={"checklist": [form_task, manual_task]})
    assert patched.status_code == 200
    assert len(patched.json()["checklist"]) == 2

    # 1. Reload (GET) must be strictly read-only and never restore the deleted gallery task.
    updated_at_before_reads = patched.json()["updated_at"]
    reloaded = client.get(path)
    assert reloaded.status_code == 200
    assert reloaded.json()["updated_at"] == updated_at_before_reads
    assert {r["id"] for r in reloaded.json()["checklist"]} == {form_task["id"], "manual-handover"}

    # 2. Exports (Markdown and PDF) must be read-only and match the authoritative checklist.
    md = client.get(f"{path}/export")
    assert md.status_code == 200
    assert "Launch enquiry contact form" in md.text
    assert "Share DNS credentials" in md.text
    assert "Project gallery" not in md.text.split("## Deliverables")[1]
    assert client.get(path).json()["updated_at"] == updated_at_before_reads

    pdf = client.get(f"{path}/export.pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF-1.4")
    assert client.get(path).json()["updated_at"] == updated_at_before_reads

    # 3. Accepting and editing requirements must NOT resurrect the deleted gallery deliverable.
    assert client.patch(f"/api/items/{gallery_item['id']}", json={"user_status": "accepted"}).status_code == 200
    assert client.patch(
        f"/api/items/{gallery_item['id']}",
        json={"description": "Build a curated photo gallery."},
    ).status_code == 200
    assert client.patch(f"/api/items/{form_item['id']}", json={"user_status": "accepted"}).status_code == 200

    # 4. Resolving clarification must NOT resurrect the deleted gallery deliverable.
    assert client.patch(
        f"/api/questions/{question['id']}",
        json={"answer": "Display twelve curated projects", "resolution": "resolved"},
    ).status_code == 200

    # 5. Clicking Generate ("POST /deliverables") must NOT resurrect the deleted gallery deliverable,
    #    while preserving manual item, edited wording, and completion state.
    regen = client.post(f"{path}/deliverables")
    assert regen.status_code == 200
    regen_checklist = regen.json()["checklist"]
    assert {r["id"] for r in regen_checklist} == {form_task["id"], "manual-handover"}
    persisted_form = next(r for r in regen_checklist if r["id"] == form_task["id"])
    assert persisted_form["description"] == "Launch enquiry contact form"
    assert persisted_form["completed"] is True
    assert persisted_form["edited"] is True
    assert persisted_form["status"] == "approved"
    assert next(r for r in regen_checklist if r["id"] == "manual-handover")["completed"] is True

    # 6. Deleting ALL deliverables leaves checklist empty across reload and exports.
    assert client.patch(path, json={"checklist": []}).status_code == 200
    assert client.get(path).json()["checklist"] == []
    empty_md = client.get(f"{path}/export").text
    assert "## Deliverables /" not in empty_md
    empty_pdf = client.get(f"{path}/export.pdf").content
    assert b"Project deliverables" not in empty_pdf

    # 7. Explicit reset restores dismissed deliverables.
    reset_res = client.post(f"{path}/deliverables", json={"reset_dismissed": True})
    assert reset_res.status_code == 200
    assert len(reset_res.json()["checklist"]) == 2
    assert any("gallery" in r["description"].lower() for r in reset_res.json()["checklist"])


def test_p02_get_and_export_are_read_only_for_uninitialized_or_emptied_saved_projects(client: TestClient, app):
    quote = "Build a booking portal."
    with Session(app.state.engine) as session:
        analysis = Analysis(
            project_name="Emptied project",
            source_text=quote,
            checklist=[],
            dismissed_deliverables=[{"id": "x", "requirement_ids": [], "description": "Booking portal"}],
            checklist_initialized=True,
            items=[
                ExtractedItem(
                    category="deliverable",
                    original_description=quote,
                    status="confirmed",
                    user_status="accepted",
                    evidence_quote=quote,
                    start_offset=0,
                    end_offset=len(quote),
                )
            ],
        )
        analysis.owner = client.test_owner
        session.add(analysis)
        session.commit()
        aid = str(analysis.analysis_id)
        initial_updated_at = analysis.updated_at

    assert client.get(f"/api/analyses/{aid}").json()["checklist"] == []
    assert "## Deliverables /" not in client.get(f"/api/analyses/{aid}/export").text
    assert b"Booking portal" not in client.get(f"/api/analyses/{aid}/export.pdf").content.split(b"Source evidence")[0]
    with Session(app.state.engine) as session:
        saved = session.get_one(Analysis, UUID(aid))
        assert saved.checklist == []
        assert saved.updated_at == initial_updated_at


# ---------------------------------------------------------------------------
# P0-3: Structured clarification state management & legacy migration
# ---------------------------------------------------------------------------


def test_p03_structured_clarifications_lifecycle_validation_and_history(client: TestClient):
    source = "Build a gallery."
    with Session(client.app.state.engine) as session:
        item = ExtractedItem(
            category="deliverable",
            original_description=source,
            status="confirmed",
            user_status="accepted",
            evidence_quote=source,
            start_offset=0,
            end_offset=len(source),
        )
        question = ClarificationQuestion(
            question="How many gallery items?",
            priority="P1",
            related_item=item,
        )
        analysis = Analysis(project_name="Gallery", source_text=source, items=[item], questions=[question])
        analysis.owner = client.test_owner
        session.add(analysis)
        session.commit()
        aid, iid, qid = str(analysis.analysis_id), str(item.id), str(question.id)

    # Reject resolving without a valid answer.
    for bad_payload in (
        {"resolution": "resolved"},
        {"answer": "", "resolution": "resolved"},
        {"answer": "   \t ", "resolution": "resolved"},
        {"answer": "---", "resolution": "resolved"},
    ):
        res = client.patch(f"/api/questions/{qid}", json=bad_payload)
        assert res.status_code == 422

    # Resolve with concrete answer -> must NOT mutate edited_description or description.
    resolved = client.patch(
        f"/api/questions/{qid}",
        json={"answer": "Display 12 featured items", "resolution": "resolved"},
    )
    assert resolved.status_code == 200
    assert resolved.json()["resolution"] == "resolved"

    detail = client.get(f"/api/analyses/{aid}").json()
    item_detail = detail["items"][0]
    assert item_detail["description"] == source
    assert item_detail["original_description"] == source
    assert "\nClarification answers:" not in item_detail["description"]
    assert item_detail["clarification_answers"] == [
        {
            "question_id": qid,
            "question": "How many gallery items?",
            "answer": "Display 12 featured items",
            "priority": "P1",
        }
    ]
    with Session(client.app.state.engine) as session:
        db_item = session.get_one(ExtractedItem, UUID(iid))
        assert db_item.edited_description is None

    # Deliverables reflect resolved clarification.
    assert any("Display 12 featured items" in r["description"] for r in detail["checklist"])

    # Human edit of item wording stays independent of structured clarification.
    assert client.patch(
        f"/api/items/{iid}",
        json={"description": "Build a curated photo gallery.", "user_status": "accepted"},
    ).status_code == 200

    # Edit clarification answer -> updates deliverable & returns item to pending review, preserving human edit.
    edited_q = client.patch(
        f"/api/questions/{qid}",
        json={"answer": "Display 18 featured items", "resolution": "resolved"},
    )
    assert edited_q.status_code == 200
    detail2 = client.get(f"/api/analyses/{aid}").json()
    assert detail2["items"][0]["description"] == "Build a curated photo gallery."
    assert detail2["items"][0]["original_description"] == source
    assert detail2["items"][0]["user_status"] == "pending"
    assert detail2["items"][0]["clarification_answers"][0]["answer"] == "Display 18 featured items"
    assert any("Display 18 featured items" in r["description"] for r in detail2["checklist"])

    # Reject clearing answer while keeping resolved status.
    assert client.patch(f"/api/questions/{qid}", json={"answer": "   "}).status_code == 422

    # Reopen question -> removes clarification from item summary & deliverables, preserves history.
    reopened = client.patch(f"/api/questions/{qid}", json={"resolution": "open"})
    assert reopened.status_code == 200
    assert reopened.json()["resolution"] == "open"
    detail3 = client.get(f"/api/analyses/{aid}").json()
    assert "clarification_answers" not in detail3["items"][0]
    assert not any("18 featured items" in r["description"] for r in detail3["checklist"])

    # Skip question -> persists skipped state and preserves history.
    skipped = client.patch(f"/api/questions/{qid}", json={"resolution": "skipped"})
    assert skipped.status_code == 200
    assert skipped.json()["resolution"] == "skipped"
    assert [h["resolution"] for h in skipped.json()["history"]] == ["resolved", "resolved", "open", "skipped"]


def test_p03_migration_cleans_legacy_clarification_magic_strings(tmp_path):
    engine = create_database_engine(f"sqlite:///{(tmp_path / 'legacy_clarifications.db').as_posix()}")
    aid = "11111111-1111-4111-8111-111111111111"
    iid1 = "22222222-2222-4222-8222-222222222221"
    iid2 = "22222222-2222-4222-8222-222222222222"
    # Simulate pre-Stage 1 schema and rows containing legacy magic-string injections.
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE analyses ("
                "analysis_id VARCHAR PRIMARY KEY, project_name VARCHAR, source_text TEXT, "
                "created_at VARCHAR NOT NULL DEFAULT '', updated_at VARCHAR NOT NULL DEFAULT '', "
                "checklist JSON NOT NULL DEFAULT '[]')"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE extracted_items ("
                "id VARCHAR PRIMARY KEY, analysis_id VARCHAR, category VARCHAR, "
                "original_description TEXT, edited_description TEXT, status VARCHAR, "
                "evidence_quote TEXT, start_offset INTEGER, end_offset INTEGER, user_status VARCHAR)"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE clarification_questions ("
                "id VARCHAR PRIMARY KEY, analysis_id VARCHAR, question TEXT, answer TEXT NOT NULL DEFAULT '', "
                "resolution VARCHAR NOT NULL DEFAULT 'open', history JSON NOT NULL DEFAULT '[]', "
                "priority VARCHAR, related_item_id VARCHAR, user_status VARCHAR)"
            )
        )
        conn.execute(
            text("INSERT INTO analyses (analysis_id, project_name, source_text) VALUES (:aid, 'Legacy', 'Build a gallery.')"),
            {"aid": aid},
        )
        conn.execute(
            text(
                "INSERT INTO extracted_items (id, analysis_id, category, original_description, edited_description, status, evidence_quote, start_offset, end_offset, user_status) "
                "VALUES (:iid, :aid, 'deliverable', 'Build a gallery.', :edited, 'confirmed', 'Build a gallery.', 0, 16, 'pending')"
            ),
            {"iid": iid1, "aid": aid, "edited": "Build a gallery.\nClarification answers:\nHow many? Twelve"},
        )
        conn.execute(
            text(
                "INSERT INTO extracted_items (id, analysis_id, category, original_description, edited_description, status, evidence_quote, start_offset, end_offset, user_status) "
                "VALUES (:iid, :aid, 'feature', 'Add search.', :edited, 'confirmed', 'Add search.', 0, 11, 'accepted')"
            ),
            {"iid": iid2, "aid": aid, "edited": "Add instant search.\nClarification answers:\nSpeed? 200ms"},
        )

    migrate(engine)
    migrate(engine)  # Idempotent

    with engine.connect() as conn:
        i1 = conn.execute(text("SELECT original_description, edited_description FROM extracted_items WHERE id = :id"), {"id": iid1}).one()
        i2 = conn.execute(text("SELECT original_description, edited_description FROM extracted_items WHERE id = :id"), {"id": iid2}).one()
        assert i1 == ("Build a gallery.", None)
        assert i2 == ("Add search.", "Add instant search.")
        cols = {c["name"] for c in inspect(conn).get_columns("analyses")}
        assert {"dismissed_deliverables", "checklist_initialized", "project_type"}.issubset(cols)
        assert conn.execute(text("SELECT project_type FROM analyses WHERE analysis_id = :aid"), {"aid": aid}).scalar_one() == "Website"
    engine.dispose()


# ---------------------------------------------------------------------------
# P0-4: Unverified extraction handling using actual provider-facing schema
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("provider", ["gemini", "adaption"])
def test_p04_provider_schema_retains_meaningful_summary_when_verification_fails(
    client: TestClient, gemini_http, monkeypatch, provider: str,
):
    schema = GeminiExtraction.model_json_schema()
    draft_item_props = schema["$defs"]["DraftItem"]["properties"]
    assert "summary" in draft_item_props
    assert "description" not in draft_item_props

    # Payload strictly matches the actual provider-facing JSON schema (no 'description' key).
    provider_payload = {
        "items": [
            {
                "category": "feature",
                "status": "confirmed",
                "summary": "Corporate SAML single sign-on for enterprise accounts",
                "evidence_quote": "SAML SSO login for enterprise",
                "questions": [],
            },
            {
                "category": "constraint",
                "status": "confirmed",
                "summary": "Role-based audit logging for compliance",
                "evidence_quote": None,
                "questions": [],
            },
        ],
        "suggestions": [],
        "vague_terms": [],
        "questions": [],
    }
    GeminiExtraction.model_validate(provider_payload)

    source = "Enterprise staff sign in with their company directory credentials."
    client.app.state.settings.extraction_provider = provider
    if provider == "gemini":
        reply_with(gemini_http, gemini_response(provider_payload))
    else:
        client.app.state.settings.adaption_api_key = SecretStr("offline-adaption-key")
        monkeypatch.setattr(
            httpx.HTTPTransport, "handle_request", lambda transport, req: adaption_response(provider_payload)
        )

    res = submit(client, source)
    assert res.status_code == 201, res.text
    items = res.json()["items"]
    assert len(items) == 2
    for row in items:
        assert row["status"] == "unclear"
        assert row["evidence_status"] == "unverified"
        assert row["evidence_quote"] is None
        assert row["start_offset"] is None
        assert row["end_offset"] is None
        assert "to verify" not in row["description"].lower()
    assert "SAML single sign-on" in items[0]["description"]
    assert "audit logging" in items[1]["description"]
    # Unverified items must never generate deliverables.
    assert res.json()["checklist"] == []


# ---------------------------------------------------------------------------
# P0-5: Conservative, evidence-backed supersession & contradiction handling
# ---------------------------------------------------------------------------


def _run_extraction(client: TestClient, gemini_http, source: str, items: list[dict]):
    reply_with(gemini_http, gemini_response(result(items=items)))
    res = submit(client, source)
    assert res.status_code == 201, res.text
    return res.json()


def test_p05_stripe_replaced_by_razorpay(client: TestClient, gemini_http):
    for later in (
        "Actually, replace Stripe with Razorpay.",
        "Switch from Stripe to Razorpay.",
        "Use Razorpay instead of Stripe.",
        "Actually, use Razorpay instead.",
    ):
        earlier = "Use Stripe for online payments."
        source = f"{earlier} {later}"
        data = _run_extraction(client, gemini_http, source, [
            draft_item(earlier, earlier, category="feature"),
            draft_item(later, later, category="feature"),
        ])
        assert [(r["description"], r["status"]) for r in data["items"]] == [(later, "confirmed")]
        assert data["items"][0]["revision_context"]["type"] == "replacement"
        assert earlier in data["items"][0]["revision_context"]["superseded_quotes"]

    # Even if the provider sets conflicting_evidence_quote on an explicit replacement,
    # confident supersession still wins cleanly.
    earlier = "Use Stripe for payments."
    later = "Actually, use Razorpay instead."
    data_with_conflict = _run_extraction(client, gemini_http, f"{earlier} {later}", [
        draft_item(earlier, earlier, category="feature", conflicting_evidence_quote=later),
        draft_item(later, later, category="feature", conflicting_evidence_quote=earlier),
    ])
    assert [(r["description"], r["status"]) for r in data_with_conflict["items"]] == [(later, "confirmed")]
    assert data_with_conflict["items"][0]["revision_context"]["superseded_quotes"] == [earlier]

    # If the provider already omitted the superseded Stripe item (per prompt rules),
    # Razorpay remains confirmed and recovers the superseded context from source_text.
    omitted_data = _run_extraction(client, gemini_http, f"{earlier} {later}", [
        draft_item(later, later, category="feature"),
    ])
    assert [(r["description"], r["status"]) for r in omitted_data["items"]] == [(later, "confirmed")]
    assert omitted_data["items"][0]["revision_context"]["superseded_quotes"] == [earlier]


def test_p05_independent_pricing_and_about_pages_are_both_preserved(client: TestClient, gemini_http):
    for second in (
        "Actually, also build an about page.",
        "Actually, add an about page.",
        "Build an about page.",
    ):
        first = "Build a pricing page."
        source = f"{first} {second}"
        data = _run_extraction(client, gemini_http, source, [
            draft_item(first, first, category="deliverable"),
            draft_item(second, second, category="deliverable"),
        ])
        assert [(r["description"], r["status"]) for r in data["items"]] == [
            (first, "confirmed"),
            (second, "confirmed"),
        ]


def test_p05_cross_category_revisions_are_detected(client: TestClient, gemini_http):
    earlier = "Use Stripe for checkout."
    later = "Actually, use Razorpay instead of Stripe."
    source = f"{earlier} {later}"
    data = _run_extraction(client, gemini_http, source, [
        draft_item(earlier, earlier, category="feature"),
        draft_item(later, later, category="constraint"),
    ])
    assert [(r["description"], r["status"]) for r in data["items"]] == [(later, "confirmed")]
    assert data["items"][0]["revision_context"]["superseded_quotes"] == [earlier]


def test_p05_partial_exclusions_keep_unaffected_capabilities(client: TestClient, gemini_http):
    compound = "Build a gallery, a blog, and a contact form."
    excl = "Actually, skip the blog."
    source = f"{compound} {excl}"
    data = _run_extraction(client, gemini_http, source, [
        draft_item(compound, compound, category="deliverable"),
        draft_item(excl, excl, category="exclusion"),
    ])
    descriptions = [r["description"].lower() for r in data["items"]]
    assert any("gallery" in d for d in descriptions)
    assert any("contact form" in d for d in descriptions)
    assert any(r["category"] == "exclusion" and "skip the blog" in r["description"].lower() for r in data["items"])
    # The excluded "a blog" requirement must not remain as an active deliverable requirement.
    assert not any(r["category"] == "deliverable" and "blog" in r["description"].lower() for r in data["items"])


def test_p05_partial_exclusion_on_unsplit_item_flags_for_review_without_losing_scope(client: TestClient, gemini_http):
    compound = "Build a portal with a blog."
    excl = "Actually, skip the blog."
    source = f"{compound} {excl}"
    data = _run_extraction(client, gemini_http, source, [
        draft_item(compound, compound, category="deliverable"),
        draft_item(excl, excl, category="exclusion"),
    ])
    portal_item = next(r for r in data["items"] if "portal" in r["description"].lower())
    assert portal_item["status"] == "unclear"
    assert len(data["questions"]) >= 1


def test_p05_multiple_sequential_revisions_retain_latest_and_chain_evidence(client: TestClient, gemini_http):
    first = "Use Stripe for payments."
    second = "Actually, switch to PayPal instead."
    third = "Scratch that, use Razorpay instead."
    source = f"{first} {second} {third}"
    data = _run_extraction(client, gemini_http, source, [
        draft_item(first, first, category="feature"),
        draft_item(second, second, category="feature"),
        draft_item(third, third, category="requirement"),
    ])
    assert [(r["description"], r["status"]) for r in data["items"]] == [(third, "confirmed")]
    assert data["items"][0]["revision_context"]["superseded_quotes"] == [first, second]


def test_p05_ambiguous_replacement_statements_preserve_items_and_flag_review(client: TestClient, gemini_http):
    # Case 1: Tentative replacement
    first = "Use Stripe for payments."
    tentative = "Actually, maybe switch to Razorpay instead?"
    source1 = f"{first} {tentative}"
    data1 = _run_extraction(client, gemini_http, source1, [
        draft_item(first, first, category="feature"),
        draft_item(tentative, tentative, category="feature"),
    ])
    assert len(data1["items"]) == 2
    assert all(r["status"] == "unclear" for r in data1["items"])
    assert any(q["priority"] == "P1" for q in data1["questions"])

    # Case 2: Ambiguous multi-target replacement
    s1 = "Use Stripe for subscriptions."
    s2 = "Use PayPal for donations."
    s3 = "Actually, switch to Razorpay instead."
    source2 = f"{s1} {s2} {s3}"
    data2 = _run_extraction(client, gemini_http, source2, [
        draft_item(s1, s1, category="feature"),
        draft_item(s2, s2, category="feature"),
        draft_item(s3, s3, category="feature"),
    ])
    assert len(data2["items"]) == 3
    assert all(r["status"] == "unclear" for r in data2["items"])
    assert any(q["priority"] == "P1" for q in data2["questions"])


def test_p05_unrelated_requirements_sharing_common_terminology_are_preserved(client: TestClient, gemini_http):
    first = "Build a customer contact form."
    second = "Actually, add a newsletter signup form."
    source = f"{first} {second}"
    data = _run_extraction(client, gemini_http, source, [
        draft_item(first, first, category="deliverable"),
        draft_item(second, second, category="deliverable"),
    ])
    confirmed = [(r["description"], r["status"]) for r in data["items"] if r["status"] == "confirmed"]
    assert confirmed == [
        (first, "confirmed"),
        (second, "confirmed"),
    ]

    p1 = "Add a user profile page with dark mode."
    p2 = "Actually, update the admin dashboard layout."
    data2 = _run_extraction(client, gemini_http, f"{p1} {p2}", [
        draft_item(p1, p1, category="feature"),
        draft_item(p2, p2, category="design"),
    ])
    assert [(r["description"], r["status"]) for r in data2["items"]] == [
        (p1, "confirmed"),
        (p2, "confirmed"),
    ]


def test_p05_contradictions_without_revision_cues_flag_clarification(client: TestClient, gemini_http):
    first = "Use Stripe for payments."
    second = "Use Razorpay for payments."
    source = f"{first} {second}"
    data = _run_extraction(client, gemini_http, source, [
        draft_item(first, first, category="feature"),
        draft_item(second, second, category="feature"),
    ])
    assert len(data["items"]) == 2
    assert all(r["status"] == "unclear" for r in data["items"])
    assert any(q["priority"] == "P1" for q in data["questions"])
