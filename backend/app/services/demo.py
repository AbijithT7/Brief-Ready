from uuid import uuid4

from ..models import Analysis, ExtractedItem, ClarificationQuestion, VagueTerm
from .deliverables import generate


def seed(db, owner):
    projects = [
        ("NOIR e-commerce", "NOIR needs a size-filtered clothing catalog and a guest checkout. The mobile store should feel premium.", "a guest checkout", "premium"),
        ("Northline studio", "Northline needs a portfolio gallery. Browsing should feel quick.", "a portfolio gallery", "quick"),
    ]
    primary = None
    for name, source, feature, vague in projects:
        project = Analysis(analysis_id=uuid4(), owner=owner, project_name=name, source_text=source,
                           checklist=[], dismissed_deliverables=[])
        primary = primary or project.analysis_id
        for status, wording, quote in [
            ("confirmed", "Deliver " + feature + ".", feature),
            ("unclear", "Define the intended experience.", vague),
            ("missing", "Agree on the launch budget.", None),
            ("suggested", "Consider a post-launch analytics review.", None),
        ]:
            start = source.index(quote) if quote else None
            project.items.append(ExtractedItem(id=uuid4(), category="deliverable", original_description=wording,
                status=status, user_status="accepted" if status == "confirmed" else "pending",
                evidence_quote=quote, start_offset=start, end_offset=start + len(quote) if quote else None))
        project.questions = [
            ClarificationQuestion(question="What budget is approved?", priority="P1", related_item=project.items[2]),
            ClarificationQuestion(question="Who approves the first design?", priority="P2", related_item=project.items[1],
                                  answer="The creative director approves the first design.", resolution="resolved"),
        ]
        project.vague_terms = [VagueTerm(term=vague, context=source, question="Which reference should guide the design?",
                                         start_offset=source.index(vague), end_offset=source.index(vague)+len(vague))]
        db.add(project)
        db.flush()
        project.checklist = [dict(row, completed=i == 0) for i, row in enumerate(generate(project))]
    return primary
