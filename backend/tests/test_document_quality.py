"""Client document quality, traceability and persistence regressions."""
import re
from uuid import uuid4

import httpx
import pytest
from sqlalchemy.orm import Session

from app.models import Analysis, ClarificationQuestion, ExtractedItem
from app.services.deliverables import generate
from app.services.pdf import _eligible_checklist, render_pdf
from app.services.project_document import sections
from app.services.wording import consolidated_questions
from .gemini_fakes import gemini_response, item, reply_with, result
from .test_adaption import adaption_response


def requirement(text, category="feature", status="confirmed", review="accepted"):
    return ExtractedItem(id=uuid4(), category=category, original_description=text,
                         evidence_quote=text if status not in {"missing", "suggested"} else None,
                         start_offset=0 if status not in {"missing", "suggested"} else None,
                         end_offset=len(text) if status not in {"missing", "suggested"} else None,
                         status=status, user_status=review)


def question(text, linked=None, answer="", resolution="open", priority="P2"):
    return ClarificationQuestion(id=uuid4(), question=text, related_item_id=linked.id if linked else None,
                                 related_item=linked, answer=answer, resolution=resolution, priority=priority)


def brief(*items, questions=()):
    return Analysis(analysis_id=uuid4(), project_name="Client project", source_text="Client source",
                    items=list(items), questions=list(questions), checklist=[])


def document(a):
    return dict(sections(a, _eligible_checklist(a)))


def test_confirmed_capability_survives_unresolved_implementation_policy():
    cancellation = requirement("Customers can cancel appointments.")
    policy = requirement("Cancellation policy is undecided.", category="constraint", status="unclear")
    q = question("What is the cancellation policy?", cancellation)
    a = brief(cancellation, policy, questions=[q])
    doc = document(a)
    scope = str(doc["Functional requirements / Bookings and scheduling"])
    assert "Customers can cancel appointments." in scope
    assert "Approved" in scope
    assert "Cancellation policy is undecided" not in scope
    assert "cancellation policy" in str(doc["Outstanding decisions"])
    tasks = generate(a)
    assert len(tasks) == 1 and tasks[0]["status"] == "approved"
    assert tasks[0]["description"] == "Allow customers to cancel appointments"
    assert "policy" not in tasks[0]["description"]


def test_resolved_answers_are_located_with_scope_and_not_repeated_as_outstanding():
    booking = requirement("Customers can book appointments.")
    q = question("Which calendar should bookings use?", booking, "Use the existing shared calendar", "resolved")
    a = brief(booking, questions=[q])
    doc = document(a)
    assert "Use the existing shared calendar" in str(doc["Functional requirements / Bookings and scheduling"])
    assert "Outstanding decisions" not in doc
    assert "Resolved clarifications" not in doc
    assert dict(doc["Appendix \u00b7 Source evidence"])["R1"] == booking.evidence_quote


def test_duplicate_clarifications_keep_distinct_qualifiers_answers_and_history():
    feature = requirement("Customers can book appointments.")
    first = question("What is the cancellation policy?", feature, priority="P3")
    duplicate = question("Could you confirm the cancellation policy?", feature, priority="P1")
    different = question("What is the cancellation policy for groups?", feature)
    assert consolidated_questions([first, duplicate, different]) == [duplicate, different]
    resolved = question(first.question, feature, "Cancel up to 24 hours before the appointment", "resolved")
    assert consolidated_questions([first, resolved]) == [resolved]
    first.history = [{"resolution": "open"}]
    assert consolidated_questions([first, resolved]) == [first, resolved]
    contradictory = question(first.question, feature, "Cancel up to 48 hours before the appointment", "resolved")
    assert len(consolidated_questions([resolved, contradictory])) == 2


@pytest.mark.parametrize("text, expected", [
    ("We need a project gallery and a contact form.", ["Project gallery", "Contact form"]),
    ("Customers can book appointments and cancel appointments.", ["Allow customers to book appointments", "Allow customers to cancel appointments"]),
    ("Build an inventory dashboard; create a supplier directory.", ["Inventory dashboard", "Supplier directory"]),
])
def test_deliverable_titles_split_actionable_work_without_mechanical_prefixes(text, expected):
    tasks = generate(brief(requirement(text)))
    assert [r["description"] for r in tasks] == expected
    assert all(not r["description"].startswith(("Implement ", "Configure ")) for r in tasks)


def test_regeneration_preserves_manual_items_edits_completion_and_traceability():
    work = requirement("Build a gallery and create a contact form.")
    a = brief(work)
    a.checklist = generate(a)
    saved = a.checklist[0]
    saved.update(description="Curated project gallery", category="Client handover", completed=True, edited=True)
    manual = dict(id="manual", description="Send workshop notes", manual=True, completed=True, status="draft")
    a.checklist.append(manual)
    a.questions = [question("How many gallery projects?", work, "Twelve projects", "resolved")]
    regenerated = generate(a)
    preserved = next(r for r in regenerated if r["id"] == saved["id"])
    assert preserved["description"] == "Curated project gallery"
    assert preserved["category"] == "Client handover" and preserved["completed"] and preserved["edited"]
    assert preserved["requirement_ids"] == [str(work.id)]
    assert next(r for r in regenerated if r["manual"]) == manual
    assert len(regenerated) == 3


def test_split_deliverables_do_not_inherit_unrelated_clarification_answers():
    work = requirement('Build a project gallery and create a contact form.')
    a = brief(work, questions=[question('How many gallery projects?', work, 'Twelve projects', 'resolved')])
    tasks = generate(a)
    gallery = next(r for r in tasks if 'gallery' in r['description'].lower())
    form = next(r for r in tasks if 'contact form' in r['description'].lower())
    assert 'Twelve projects' in gallery['description']
    assert 'Twelve projects' not in form['description']
    assert 'Twelve projects' in str(document(a))


def test_normalizing_old_duplicate_titles_does_not_discard_reviewed_work():
    first, second = requirement('Build a gallery.'), requirement('Create a gallery.')
    a = brief(first)
    first_row = generate(a)[0]
    a.items = [second]
    second_row = generate(a)[0]
    second_row['completed'] = True
    a.items = [first, second]
    a.checklist = [first_row, second_row]
    regenerated = generate(a)
    assert len(regenerated) == 2
    assert next(row for row in regenerated if row['id'] == second_row['id'])['completed']
    assert not next(row for row in regenerated if row['id'] == first_row['id'])['completed']


def test_completed_shared_deliverable_does_not_split_back_into_duplicates():
    a = brief(requirement('Build a gallery.'), requirement('Create a gallery.'))
    a.checklist = generate(a)
    assert len(a.checklist) == 1 and len(a.checklist[0]['requirement_ids']) == 2
    a.checklist[0]['completed'] = True
    assert generate(a) == a.checklist
    a.checklist[0].update(description='Curated client gallery', edited=True)
    assert generate(a) == a.checklist


def test_evidence_whitespace_and_punctuation_are_not_rewritten_in_pdf(monkeypatch):
    monkeypatch.setattr('app.services.pdf.load_font', lambda: None)
    quote = 'Please keep  both spaces; do not change "Quoted Text".'
    a = brief(requirement(quote, category='constraint'))
    doc = document(a)
    assert dict(doc['Appendix \u00b7 Source evidence'])['R1'] == quote
    assert quote.encode() in render_pdf(a)


def test_pdf_keeps_exact_evidence_across_wrapping_and_page_breaks():
    quote = '  Keep\t“both spaces” and apostrophes.  \r\n\r\n' + 'é' * 4000 + '\n'
    constraint = requirement('Use the supplied copy.', category='constraint')
    constraint.evidence_quote = quote
    data = render_pdf(brief(constraint))

    chunks = re.findall(rb'/ActualText <FEFF([0-9A-F]+)>', data)
    assert len(chunks) > 1
    assert b''.join(bytes.fromhex(chunk.decode()) for chunk in chunks).decode('utf-16-be') == quote
    assert data.count(b'/Type /Page /Parent') > 1


def test_pdf_routes_partial_decisions_and_renders_deliverable_titles_once(monkeypatch):
    monkeypatch.setattr('app.services.pdf.load_font', lambda: None)
    feature = requirement('Create a gallery.')
    commerce = requirement('Build a checkout.')
    constraint = requirement('The hosting limit is undecided.', category='constraint', status='unclear')
    exclusion = requirement('Exclude a mobile app.', category='exclusion')
    a = brief(feature, commerce, constraint, exclusion, questions=[
        question('How many projects?', feature, 'Display twelve projects.', 'resolved'),
        question('What is the storage limit?', constraint, 'Maximum storage is 10 GB.', 'resolved'),
        question('What is the bandwidth limit?', constraint),
        question('Does the exclusion cover tablets?', exclusion, 'Tablets are also excluded.', 'resolved'),
    ])
    a.checklist = generate(a)
    data = render_pdf(a)

    assert data.count(b'(Display twelve projects.) Tj') == 1
    assert data.count(b'(2. Functional requirements) Tj') == 1
    assert data.count(b'(5. Project deliverables) Tj') == 1
    assert b'Gallery' in data and b'Checkout' in data
    assert data.index(b'Non-functional requirements') < data.index(b'Maximum storage is 10 GB.') < data.index(b'Scope exclusions')
    assert data.index(b'Scope exclusions') < data.index(b'Tablets are also excluded.') < data.index(b'Project deliverables')
    assert data.index(b'Outstanding decisions') < data.index(b'What is the bandwidth limit?')
    appendix = data.index(b'Source evidence appendix')
    assert b'The hosting limit is undecided.' not in data[:appendix]
    assert b'The hosting limit is undecided.' in data[appendix:]


def test_a_short_brief_does_not_gain_an_empty_or_near_empty_extra_page():
    data = render_pdf(brief(requirement('Publish the workshop schedule.')))
    assert data.count(b'/Type /Page /Parent') == 2


def test_unknown_values_and_unapproved_options_never_become_committed_scope():
    confirmed = requirement("Publish the workshop schedule.", review="pending")
    budget = requirement("Budget not specified.", category="budget", status="missing")
    option = requirement("Maybe add online payments.", status="unclear")
    excluded = requirement("Do not build a mobile app.", category="exclusion")
    rejected = requirement("Add a loyalty programme.", review="rejected")
    a = brief(confirmed, budget, option, excluded, rejected)
    doc = document(a)
    assert "Client-stated; awaiting review" in str(doc)
    assert "Budget" not in doc and "Timeline" not in doc
    assert "Budget not specified." in str(doc["Outstanding decisions"])
    assert "mobile app" in str(doc["Exclusions"])
    assert "loyalty" not in str(doc)
    assert len(generate(a)) == 1
    assert generate(a)[0]["status"] == "draft"


def test_pdf_export_uses_latest_persisted_edits_answers_and_completion(client, app, monkeypatch):
    monkeypatch.setattr("app.services.pdf.load_font", lambda: None)
    quote = "We need a project gallery."
    work = requirement(quote)
    a = brief(work, questions=[question("How many projects?", work)])
    a.checklist = generate(a)
    with Session(app.state.engine) as session:
        a.owner = client.test_owner
        session.add(a)
        session.commit()
        aid, iid, qid = str(a.analysis_id), str(work.id), str(a.questions[0].id)
    path = f"/api/analyses/{aid}"
    before = client.get(path + '/export.pdf')
    assert before.status_code == 200
    assert client.patch(path, json={"project_name": "Latest client title"}).status_code == 200
    assert client.patch(f"/api/questions/{qid}", json={"answer": "Exactly twelve projects", "resolution": "resolved"}).status_code == 200
    assert client.patch(f"/api/items/{iid}", json={"description": "Publish a curated project gallery.", "user_status": "accepted"}).status_code == 200
    tasks = client.get(path).json()["checklist"]
    tasks[0].update(description="Publish selected projects", completed=True)
    assert client.patch(path, json={"checklist": tasks}).status_code == 200
    pdf = client.get(path + "/export.pdf", headers={"Origin": "http://localhost:4173"})
    assert pdf.status_code == 200 and "attachment" in pdf.headers["content-disposition"]
    assert pdf.headers['cache-control'] == 'no-store'
    assert pdf.headers['access-control-expose-headers'].lower() == 'content-disposition'
    assert 'latest-client-title.pdf' in pdf.headers['content-disposition']
    assert pdf.content != before.content
    assert b"Latest client title" in pdf.content and b"Publish selected projects" in pdf.content
    assert b"Exactly twelve projects" in pdf.content and b"Complete" in pdf.content
    assert quote.encode() in pdf.content
    assert b"Outstanding decisions" not in pdf.content
    assert b"/Subtype /Image" in pdf.content and b"/BrandLogo" in pdf.content
    with Session(app.state.engine) as session:
        assert session.get(ExtractedItem, work.id).evidence_quote == quote


def test_pdf_export_uses_the_requested_approved_snapshot(client, gemini_http, monkeypatch):
    from .test_scope_history import baseline, find, message, review, saved_brief

    monkeypatch.setattr("app.services.pdf.load_font", lambda: None)
    original = "Use Stripe for payments."
    scope, snapshot = baseline(client, saved_brief(client, gemini_http, (original, "dependency")))
    replacement = "Replace Stripe with Razorpay."
    submission = message(client, gemini_http, scope, replacement, [item(replacement, replacement)])
    assert review(client, scope, submission, find(submission, "replaced"), 1).status_code == 200
    requirement_id = snapshot["requirements"][0]["id"]
    assert client.patch(f"/api/items/{requirement_id}", json={"description": "Use PayPal for payments."}).is_success

    endpoint = scope.removesuffix("/scope") + "/export.pdf"
    historical = client.get(endpoint, params={"scope_version": 1})
    current = client.get(endpoint)
    assert historical.status_code == current.status_code == 200
    assert b"Approved scope version 1" in historical.content
    assert b"Use Stripe for payments." in historical.content
    assert b"Razorpay" not in historical.content
    assert b"Approved scope version 2" in current.content
    assert b"Use Razorpay for payments." in current.content
    assert b"Use PayPal" not in current.content
    assert '-scope-v1.pdf"' in historical.headers["content-disposition"]
    assert current.content == client.get(endpoint, params={"scope_version": 2}).content
    assert client.get(endpoint, params={"scope_version": 3}).status_code == 404


@pytest.mark.parametrize("provider", ["gemini", "adaption"])
@pytest.mark.parametrize("source", [
    "Build a workshop schedule and create a registration form.",
    "Build an inventory dashboard and create a supplier directory.",
])
def test_document_quality_after_both_real_provider_adapters(client, app, gemini_http, monkeypatch, provider, source):
    payload = result(items=[item(source, source, category="feature")])
    app.state.settings.extraction_provider = provider
    if provider == "gemini":
        reply_with(gemini_http, gemini_response(payload))
    else:
        from pydantic import SecretStr
        app.state.settings.adaption_api_key = SecretStr("offline-test-only")
        monkeypatch.setattr(httpx.HTTPTransport, "handle_request", lambda transport, req: adaption_response(payload))
    response = client.post("/api/analyse", json={"project_name": "Independent project", "source_text": source})
    assert response.status_code == 201, response.text
    data = response.json()
    assert len(data["checklist"]) == 2
    assert all(r["status"] == "draft" for r in data["checklist"])
    assert all(not r["description"].startswith(("Implement ", "Configure ")) for r in data["checklist"])
    assert client.get(f"/api/analyses/{data['analysis_id']}/export.pdf").content.startswith(b"%PDF-")


def test_pdf_pagination_uses_body_area_without_clipped_baselines_or_table_headers(monkeypatch):
    monkeypatch.setattr("app.services.pdf.load_font", lambda: None)
    a = brief(*[requirement(f"Publish section {i} with the supplied copy.") for i in range(24)])
    data = render_pdf(a)
    streams = re.findall(rb"stream\n(.*?)\nendstream", data, re.S)
    content = [s for s in streams if b" Tm " in s]
    assert len(content) > 1
    for number, page in enumerate(content, 1):
        assert f"(Page {number} of {len(content)}) Tj".encode() in page
        baselines = [float(n) for n in re.findall(rb"1 0 0 1 [0-9.]+ ([0-9.]+) Tm", page)]
        assert all(62 <= n <= 790 or n in (31, 804) for n in baselines)
        assert len(baselines) >= 2
    assert b"Reference / status" not in data and b"Description) Tj" not in data
    assert render_pdf(brief()).count(b"/Type /Page /Parent") == 1


def test_bloom_salon_brd_structure_cover_and_bundled_unicode_fonts():
    from app.services.project_document import build_brd

    intro = requirement(
        "we're opening a salon called Bloom and need a website where customers can book appointments online",
        category="deliverable",
    )
    booking = requirement(
        "Customers should be able to browse our services, view prices, select a stylist, choose an available time slot and receive an email confirmation.",
        category="feature",
    )
    excl = requirement("payments will happen at the salon for now.", category="exclusion")
    resp = requirement("I'll send the service list and staff photographs later.", category="responsibility")
    budget = requirement("Our budget is around ₹50,000.", category="budget", status="unclear", review="pending")
    q_budget = question("What is the maximum spending limit?", budget, priority="P1")
    a = brief(intro, booking, excl, resp, budget, questions=[q_budget])
    a.project_name = "Bloom Salon Website"
    a.created_at = "2026-12-13T19:45:45+00:00"
    a.checklist = generate(a)

    brd = build_brd(a, _eligible_checklist(a, for_pdf=True))
    assert brd["cover"]["date"] == "13 December 2026"
    assert "Bloom" in brd["overview"][0] and "we're opening" not in brd["overview"][0].lower()
    assert any("Bloom online booking website" in r["text"] for rows in brd["deliverables"].values() for r in rows)
    assert any("Online payment processing is excluded" in r["text"] for r in brd["exclusions"])
    assert any("Client to provide" in r["text"] for rows in brd["commercial"].values() for r in rows)

    pdf_bytes = render_pdf(a)
    assert b"/BriefReadySans" in pdf_bytes and b"/BriefReadySansBold" in pdf_bytes
    assert b"/ToUnicode" in pdf_bytes
    assert b"\\u20b9" not in pdf_bytes
