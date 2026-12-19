from app.models import Analysis, ExtractedItem, ClarificationQuestion
from app.services.pdf import render_pdf
from sqlalchemy.orm import Session
from app.migrations import migrate
from app.database import create_database_engine
from sqlalchemy import text


def test_full_persistent_workflow(client, app):
    with Session(app.state.engine) as s:
        a = Analysis(project_name='Launch', source_text='Build a gallery and create a contact form. No payments.', items=[
            ExtractedItem(category='deliverable', original_description='Build a gallery and create a contact form.', status='confirmed', user_status='accepted', evidence_quote='Build a gallery and create a contact form.', start_offset=0, end_offset=41),
            ExtractedItem(category='feature', original_description='Maybe add payments', status='suggested', user_status='rejected'),
        ])
        q = ClarificationQuestion(question='How many projects should the gallery show?', priority='P1', related_item=a.items[0])
        a.questions=[q]
        a.owner = client.test_owner
        s.add(a); s.commit(); aid=str(a.analysis_id); qid=str(q.id); iid=str(a.items[0].id)
    path=f'/api/analyses/{aid}'
    assert client.patch(path,json={'project_name':'Renamed launch'}).json()['project_name']=='Renamed launch'
    unclear=client.patch(f'/api/questions/{qid}',json={'answer':'Maybe a few', 'resolution':'resolved'}).json()
    assert unclear['resolution']=='open'
    saved=client.patch(f'/api/questions/{qid}',json={'answer':'Show exactly twelve projects', 'resolution':'resolved'}).json()
    assert saved['resolution']=='resolved' and len(saved['history'])==2
    detail=client.get(path).json()
    assert detail['items'][0]['user_status']=='pending'
    assert detail['items'][0]['description']=='Build a gallery and create a contact form.'
    assert detail['items'][0]['original_description']=='Build a gallery and create a contact form.'
    assert detail['items'][0]['clarification_answers'][0]['answer']=='Show exactly twelve projects'
    assert detail['items'][0]['evidence_quote']=='Build a gallery and create a contact form.'
    assert client.patch(f'/api/items/{iid}',json={'user_status':'accepted'}).status_code==200
    generated=client.post(path+'/deliverables').json()['checklist']
    assert len(generated)==2
    assert all(r['requirement_ids']==[iid] for r in generated)
    generated[0]['completed']=True
    generated[0]['description']='Publish the approved gallery'
    assert client.patch(path,json={'checklist':generated}).status_code==200
    assert client.get(path).json()['checklist'][0]['completed']
    markdown=client.get(path+'/export').text
    assert '## Resolved clarification answers' in markdown
    assert 'Show exactly twelve projects' in markdown
    assert '## Deliverables / Implementation' in markdown
    assert '- [x] Publish the approved gallery' in markdown
    pdf=client.get(path+'/export.pdf')
    assert pdf.headers['content-type']=='application/pdf'
    assert pdf.content.startswith(b'%PDF-1.4') and b'%%EOF' in pdf.content
    assert b'/ToUnicode' in pdf.content or b'Publish the approved gallery' in pdf.content
    assert b'/Type /Page' in pdf.content
    assert client.delete(path).status_code==200
    assert client.get(path).status_code==404
    assert client.patch(f'/api/questions/{qid}',json={'answer':'Changed'}).status_code==404


def test_additive_migration_preserves_legacy_rows(tmp_path):
    engine=create_database_engine(f'sqlite:///{tmp_path / "legacy.db"}')
    with engine.begin() as c:
        c.execute(text('CREATE TABLE analyses (analysis_id VARCHAR PRIMARY KEY, project_name VARCHAR, source_text TEXT)'))
        c.execute(text("INSERT INTO analyses VALUES ('old', 'Legacy project', 'Original source')"))
        c.execute(text('CREATE TABLE clarification_questions (id VARCHAR PRIMARY KEY)'))
    migrate(engine); migrate(engine)
    with engine.connect() as c:
        row=c.execute(text('SELECT project_name, source_text, checklist, project_type FROM analyses')).one()
        assert tuple(row)==('Legacy project','Original source','[]','Website')
    engine.dispose()


def test_legacy_manual_checklist_gains_persisted_drafts(client, app):
    quote = "Publish the workshop schedule."
    with Session(app.state.engine) as session:
        saved = Analysis(
            project_name="Museum workshop",
            source_text=quote,
            checklist_initialized=False,
            checklist=[{
                "id": "manual-1", "description": "Send venue map", "manual": True,
                "category": "General", "completed": True, "status": "approved",
            }],
            items=[ExtractedItem(
                category="deliverable", original_description=quote, evidence_quote=quote,
                status="confirmed", start_offset=0, end_offset=len(quote),
            )],
        )
        saved.owner = client.test_owner
        session.add(saved)
        session.commit()
        path = f"/api/analyses/{saved.analysis_id}"
    # Migration backfills legacy pre-P0-2 projects once on startup; GET stays strictly read-only.
    migrate(app.state.engine)
    checklist = client.get(path).json()["checklist"]
    assert {row["status"] for row in checklist} == {"approved", "draft"}
    assert next(row for row in checklist if row["manual"])["completed"]
    assert client.get(path).json()["checklist"] == checklist


def test_repeated_submission_reuses_project(client):
    payload={'project_name':'Duplicate test','source_text':'Design a modern cafe homepage.'}
    first=client.post('/api/analyse',json=payload)
    second=client.post('/api/analyse',json=payload)
    assert first.status_code==second.status_code==201
    assert first.json()['analysis_id']==second.json()['analysis_id']


def test_pdf_wraps_long_requirements_across_numbered_pages():
    analysis=Analysis(
        project_name='A long project title that wraps naturally',
        source_text='Client request',
        checklist=[],
        questions=[],
        items=[
            ExtractedItem(
                category='requirement',
                original_description=f'Requirement {number}: ' + (
                    'Create a clear, accessible project deliverable with documented review steps '
                    'and a traceable acceptance record. '
                ) * 5,
                status='confirmed',
                user_status='accepted',
                evidence_quote=f'Client evidence for requirement {number}.',
                start_offset=number,
                end_offset=number + 1,
            )
            for number in range(1, 36)
        ],
    )

    pdf = render_pdf(analysis)

    assert pdf.startswith(b'%PDF-1.4')
    assert b'/MediaBox [0 0 595 842]' in pdf
    page_count = int(pdf.split(b'/Type /Pages /Count ', 1)[1].split(b' ', 1)[0])
    assert page_count > 1
    assert pdf.count(b'/Type /Page /Parent') == page_count


def test_deliverables_split_categorise_exclude_and_incorporate_clarifications(client, app):
    with Session(app.state.engine) as s:
        a = Analysis(
            project_name='Cedar Bike Repair',
            source_text='Build a service menu, appointment booking, and email confirmations. No payments.',
            items=[
                ExtractedItem(
                    category='deliverable',
                    original_description='Build a service menu, appointment booking, and email confirmations.',
                    status='confirmed',
                    user_status='accepted',
                    evidence_quote='Build a service menu, appointment booking, and email confirmations.',
                    start_offset=0,
                    end_offset=69,
                ),
                ExtractedItem(
                    category='design',
                    original_description='Agree on a visual direction for the site.',
                    status='unclear',
                    user_status='accepted',
                    evidence_quote='visual direction',
                    start_offset=0,
                    end_offset=16,
                ),
                ExtractedItem(
                    category='constraint',
                    original_description='No payments in this phase.',
                    status='confirmed',
                    user_status='accepted',
                    evidence_quote='No payments.',
                    start_offset=70,
                    end_offset=82,
                ),
                ExtractedItem(
                    category='feature',
                    original_description='Consider adding a rider blog.',
                    status='suggested',
                    user_status='accepted',
                ),
            ],
        )
        q = ClarificationQuestion(
            question='Which design style should we follow?',
            priority='P3',
            related_item=a.items[1],
        )
        a.questions = [q]
        a.owner = client.test_owner
        s.add(a)
        s.commit()
        aid = str(a.analysis_id)
        qid = str(q.id)
        design_id = str(a.items[1].id)

    # Ambiguous answer remains open
    for reply in ('soon', 'TBD', 'maybe later', 'what style?'):
        res = client.patch(f'/api/questions/{qid}', json={'answer': reply, 'resolution': 'resolved'}).json()
        assert res['resolution'] == 'open'

    # Concrete answer resolves and moves linked item back to pending for explicit review
    resolved = client.patch(
        f'/api/questions/{qid}',
        json={'answer': 'Follow monochrome editorial grid layout', 'resolution': 'resolved'},
    ).json()
    assert resolved['resolution'] == 'resolved'
    assert client.get(f'/api/analyses/{aid}').json()['items'][1]['user_status'] == 'pending'
    assert client.patch(f'/api/items/{design_id}', json={'user_status': 'accepted'}).status_code == 200

    generated = client.post(f'/api/analyses/{aid}/deliverables').json()['checklist']
    descriptions = [row['description'] for row in generated]
    categories = {row['category'] for row in generated}
    assert any('service menu' in d.lower() for d in descriptions)
    assert any('appointment booking' in d.lower() for d in descriptions)
    assert any('email confirmations' in d.lower() for d in descriptions)
    assert any('monochrome editorial grid layout' in d for d in descriptions)
    assert not any('payments' in d.lower() for d in descriptions)
    assert not any('rider blog' in d.lower() for d in descriptions)
    assert 'Implementation' in categories
    assert 'Integrations' in categories
    assert 'Design' in categories

    pdf_res = client.get(f'/api/analyses/{aid}/export.pdf')
    assert pdf_res.status_code == 200
    assert 'cedar-bike-repair.pdf' in pdf_res.headers.get('content-disposition', '')
    assert pdf_res.content.startswith(b'%PDF-1.4')


def test_duplicate_prevention_ignores_surrounding_whitespace(client):
    first = client.post('/api/analyse', json={'project_name': 'Studio Alpha', 'source_text': 'Build a portfolio site.'})
    second = client.post('/api/analyse', json={'project_name': '  Studio Alpha  ', 'source_text': '  Build a portfolio site.  '})
    assert first.status_code == second.status_code == 201
    assert first.json()['analysis_id'] == second.json()['analysis_id']


def test_noir_clothing_brief_vagueness_draft_deliverables_and_live_sync(client, gemini_http):
    from .gemini_fakes import gemini_response, item as draft_item, reply_with, result

    source = (
        "We are launching NOIR, a clothing brand e-commerce website.\n"
        "Build a homepage, product listing pages, and a checkout flow.\n"
        "Add product browsing, filtering, product pages, cart, online payments, inventory management, and order management.\n"
        "Maybe use Razorpay, Cash on Delivery, wishlist, and detailed analytics.\n"
        "The product pages need professional photography.\n"
        "The design should feel minimalist and premium.\n"
        "Add smooth animations across page transitions.\n"
        "Ensure fast loading across the storefront, and prioritise mobile friendliness for shoppers.\n"
        "Product search must return results under 200 ms.\n"
        "We're not sure if we want a lookbook blog yet.\n"
        "No wholesale portal. Do not include multi-currency checkout. "
        "Exclude the mobile app and loyalty programme."
    )
    reply_with(
        gemini_http,
        gemini_response(
            result(
                items=[
                    draft_item(
                        "Build a homepage, product listing pages, and a checkout flow.",
                        "Build a homepage, product listing pages, and a checkout flow.",
                        category="deliverable",
                    ),
                    draft_item(
                        "The design should feel minimalist and premium.",
                        "The design should feel minimalist and premium.",
                        status="unclear",
                        category="requirement",
                    ),
                    draft_item(
                        "Add product browsing, filtering, product pages, cart, online payments, inventory management, and order management.",
                        "Add product browsing, filtering, product pages, cart, online payments, inventory management, and order management.",
                        category="feature",
                    ),
                    draft_item("Payment, wishlist and analytics options",
                               "Maybe use Razorpay, Cash on Delivery, wishlist, and detailed analytics.",
                               status="unclear", category="preference"),
                    draft_item("Exclude the mobile app and loyalty programme.",
                               "Exclude the mobile app and loyalty programme.", category="exclusion"),
                    draft_item(
                        "Add smooth animations across page transitions.",
                        "Add smooth animations across page transitions.",
                        status="unclear",
                        category="requirement",
                    ),
                    draft_item(
                        "We're not sure if we want a lookbook blog yet.",
                        "We're not sure if we want a lookbook blog yet.",
                        status="unclear",
                        category="feature",
                    ),
                    draft_item(
                        "No wholesale portal.",
                        "No wholesale portal.",
                        category="constraint",
                    ),
                    draft_item(
                        "Do not include multi-currency checkout.",
                        "Do not include multi-currency checkout.",
                        category="constraint",
                    ),
                    draft_item("Budget range", status="missing", category="budget"),
                ],
                suggestions=[{"category": "feature", "description": "Add a wishlist feature."}],
                # Simulate provider missing newly added subjective terms.
                vague_terms=[],
            )
        ),
    )

    res = client.post("/api/analyse", json={"project_name": "NOIR Clothing Website", "source_text": source})
    assert res.status_code == 201
    data = res.json()
    aid = data["analysis_id"]

    # 1. Contextual vague term detection catches missed expressions & ignores quantified search SLA.
    detected_terms = {vt["term"].lower() for vt in data["vague_terms"]}
    assert "minimalist" in detected_terms or "premium" in detected_terms
    assert "smooth animations" in detected_terms
    assert "fast loading" in detected_terms
    assert "professional photography" in detected_terms
    assert "mobile friendliness" in detected_terms
    assert not any("under 200 ms" in vt["context"] for vt in data["vague_terms"])

    # Targeted clarification questions generated without duplicates.
    q_texts = [q["question"] for q in data["questions"]]
    assert len(q_texts) == len(set(q_texts))
    for term in data["vague_terms"]:
        assert source[term["start_offset"]:term["end_offset"]] == term["term"]
        assert term["clarification_id"] in {question["id"] for question in data["questions"]}
    assert any("smooth animations" in q.lower() for q in q_texts)
    assert any("fast loading" in q.lower() for q in q_texts)
    assert any("mobile friendliness" in q.lower() for q in q_texts)

    # 2. Immediate actionable draft deliverables generated without manual acceptance.
    checklist = data["checklist"]
    assert len(checklist) >= 3
    assert all(row["status"] == "draft" for row in checklist)
    descs = [row["description"].lower() for row in checklist]
    assert any("homepage" in d for d in descs)
    assert any("product listing" in d for d in descs)
    assert any("checkout" in d for d in descs)
    for capability in ("product browsing", "filtering", "product pages", "cart",
                       "online payments", "inventory management", "order management"):
        assert any(capability in d for d in descs)
    for optional in ("razorpay", "cash on delivery", "analytics", "mobile app", "loyalty programme"):
        assert not any(optional in d for d in descs)
    for option in ("razorpay", "cash on delivery", "wishlist", "detailed analytics"):
        assert any(option in i["description"].lower() and i["status"] == "unclear" for i in data["items"])
    # Uncertain, missing, suggested, and explicitly excluded features are excluded.
    assert not any("lookbook" in d for d in descs)
    assert not any("wholesale" in d for d in descs)
    assert not any("multi-currency" in d for d in descs)
    assert not any("wishlist" in d for d in descs)
    assert not any("budget" in d for d in descs)

    # 3. Accepting a confirmed item updates its deliverables from draft -> approved.
    deliverable_item = next(i for i in data["items"] if "checkout flow" in i["description"])
    assert client.patch(f"/api/items/{deliverable_item['id']}", json={"user_status": "accepted"}).status_code == 200
    after_accept = client.get(f"/api/analyses/{aid}").json()["checklist"]
    assert any(row["status"] == "approved" and "checkout" in row["description"].lower() for row in after_accept)

    # 4. Editing the accepted item updates its deliverables immediately.
    assert client.patch(
        f"/api/items/{deliverable_item['id']}",
        json={"description": "Build a homepage and a Stripe checkout flow."},
    ).status_code == 200
    after_edit = client.get(f"/api/analyses/{aid}").json()["checklist"]
    assert any("stripe checkout" in row["description"].lower() for row in after_edit)
    assert any("product listing" in row["description"].lower() for row in after_edit)

    # 5. Rejecting the item removes its deliverables immediately.
    assert client.patch(f"/api/items/{deliverable_item['id']}", json={"user_status": "rejected"}).status_code == 200
    after_reject = client.get(f"/api/analyses/{aid}").json()["checklist"]
    assert not any("checkout" in row["description"].lower() for row in after_reject)

    # 6. Resolving a clarification and accepting the unclear design item adds an approved deliverable.
    anim_item = next(i for i in data["items"] if "smooth animations" in i["description"].lower())
    anim_q = next(q for q in data["questions"] if q["related_item_id"] == anim_item["id"])
    resolved_q = client.patch(
        f"/api/questions/{anim_q['id']}",
        json={"answer": "Use 200ms fade transitions and respect prefers-reduced-motion", "resolution": "resolved"},
    ).json()
    assert resolved_q["resolution"] == "resolved"
    assert client.patch(f"/api/items/{anim_item['id']}", json={"user_status": "accepted"}).status_code == 200
    after_clarify = client.get(f"/api/analyses/{aid}").json()["checklist"]
    assert any(
        row["status"] == "approved" and "prefers-reduced-motion" in row["description"]
        for row in after_clarify
    )

    pdf_res = client.get(f"/api/analyses/{aid}/export.pdf")
    assert pdf_res.status_code == 200 and pdf_res.content.startswith(b"%PDF-1.4")
