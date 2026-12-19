"""Project-scoped writes with one transaction for a decision and its resulting version."""

from datetime import datetime, timezone
from hashlib import sha256
from uuid import UUID, uuid4

from sqlalchemy import select

from ..enums import UserStatus
from ..models import AmbiguitySimulation, ClarificationQuestion, ScopeSubmission, ScopeVersion
from ..schemas.analysis import AnalysisRequest, ClarificationAnswerSummary
from . import analyses
from .evidence import EvidenceIndex
from .extraction import build_analysis
from .providers import extract_requirements
from .scope_comparison import change as make_change
from .scope_comparison import compare, impact_targets, requirement


class ScopeError(Exception):
    def __init__(self, status_code, detail):
        super().__init__(detail)
        self.status_code = status_code


def now():
    return datetime.now(timezone.utc).isoformat()


def project_write_lock(session, analysis_id):
    if not analyses.lock_project(session, analysis_id):
        raise ScopeError(404, "Analysis not found.")


def versions(analysis_id):
    return select(ScopeVersion).where(ScopeVersion.analysis_id == analysis_id).order_by(ScopeVersion.version.desc())


def latest(session, analysis_id):
    return session.scalar(versions(analysis_id).limit(1))


def interpretation_decision(question, event):
    return {
        "question_id": str(question.id), "question_revision": event["question_revision"],
        "interpretation_id": event.get("interpretation_id"), "confirmed_by": event["by"],
        "confirmed_at": event["at"],
    }


def with_interpretation(requirement, decision):
    existing = requirement.get("interpretation_decisions", [])
    return {**requirement, "interpretation_decisions": [
        *[entry for entry in existing if entry["question_id"] != decision["question_id"]], decision,
    ]}


def publish_baseline(session, analysis_id):
    with session.begin():
        project_write_lock(session, analysis_id)
        if latest(session, analysis_id):
            raise ScopeError(409, "This project already has an approved scope.")
        analysis = analyses.get_analysis(session, analysis_id)
        source = EvidenceIndex(analysis.source_text)
        requirements = [
            requirement(item, source, analysis_id)
            for item in analysis.items if item.user_status == UserStatus.accepted
        ]
        if not requirements:
            raise ScopeError(409, "Accept at least one requirement in the saved brief first.")
        questions = {question.id: question for question in analysis.questions if question.resolution == "resolved"}
        records = session.scalars(
            select(AmbiguitySimulation).where(AmbiguitySimulation.question_id.in_(questions))
        ).all() if questions else []
        by_requirement = {row["id"]: row for row in requirements}
        for record in records:
            event = record.history[-1]
            question = questions[record.question_id]
            key = str(question.related_item_id)
            if (record.status == "resolved" and event["question_revision"] == len(question.history)
                    and key in by_requirement):
                by_requirement[key] = with_interpretation(by_requirement[key], interpretation_decision(question, event))
        version = ScopeVersion(
            analysis_id=analysis_id, version=1, approved_at=now(),
            approved_by=session.info["owner"], requirements=list(by_requirement.values()),
        )
        session.add(version)
    return version


def submissions(analysis_id):
    return select(ScopeSubmission).where(ScopeSubmission.analysis_id == analysis_id)


def get_submission(session, analysis_id, submission_id):
    submission = session.scalar(submissions(analysis_id).where(ScopeSubmission.id == submission_id))
    if not submission:
        raise ScopeError(404, "Scope submission not found.")
    return submission


def propose_clarification(session, analysis, question, event, base):
    """Stage a human-confirmed answer using the existing scope approval workflow."""
    if base is None or question.related_item_id is None:
        return None
    previous = next((row for row in base.requirements if row["id"] == str(question.related_item_id)), None)
    if previous is None:
        return None
    decision = interpretation_decision(question, event)
    answers = previous.get("clarification_answers", [])
    answer = ClarificationAnswerSummary.model_validate(
        {**decision, "question": question.question, "answer": question.answer, "priority": question.priority}
    ).model_dump(mode="json")
    if answer in answers and any(
        entry["question_id"] == decision["question_id"]
        and entry["interpretation_id"] == decision["interpretation_id"]
        for entry in previous.get("interpretation_decisions", [])
    ):
        return None
    digest = f"clarification:{question.id}:{event['question_revision']}:{decision['interpretation_id']}"
    submission = session.scalar(submissions(analysis.analysis_id).where(
        ScopeSubmission.base_version == base.version, ScopeSubmission.source_digest == digest,
    ))
    if submission is None:
        submission_id = uuid4()
        decision["source_submission_id"] = str(submission_id)
        proposed = with_interpretation(previous, decision)
        proposed["clarification_answers"] = [
            *[entry for entry in answers if entry["question_id"] != answer["question_id"]], answer,
        ]
        cited = {
            "source_id": str(submission_id), "evidence_quote": question.answer,
            "start_offset": 0, "end_offset": len(question.answer),
        }
        change = make_change("modified", previous, proposed, cited, impact_targets(analysis, base.requirements))
        change["explanation"] = "The recorded client answer clarifies how to implement the approved requirement."
        change["clarification_decision"] = decision
        submission = ScopeSubmission(
            id=submission_id, analysis_id=analysis.analysis_id, base_version=base.version, review_version=base.version,
            source_text=question.answer, source_digest=digest, submitted_at=event["at"], submitted_by=event["by"],
            changes=[change],
        )
        session.add(submission)
    return {
        "submission_id": str(submission.id), "change_id": submission.changes[0]["id"], "base_version": base.version,
    }


def submit(session, analysis_id, source_text, settings, rate_limit):
    base = latest(session, analysis_id)
    if base is None:
        raise ScopeError(409, "Publish the initial approved scope before submitting updates.")
    version = base.version
    baseline = base.requirements
    digest = sha256(source_text.encode()).hexdigest()
    duplicate = submissions(analysis_id).where(
        ScopeSubmission.base_version == version, ScopeSubmission.source_digest == digest,
    )
    existing = session.scalar(duplicate)
    if existing:
        return existing
    analysis = analyses.get_analysis(session, analysis_id)
    if analysis is None:
        raise ScopeError(404, "Analysis not found.")
    targets = impact_targets(analysis, baseline)
    project_name = analysis.project_name
    project_type = analysis.project_type or "Website"
    # The external provider call does not hold a DB transaction or project lock.
    session.rollback()
    rate_limit()
    draft = extract_requirements(source_text, settings, scope_context={
        "requirements": [
            {key: row[key] for key in ("id", "category", "description")}
            | {"clarification_answers": row.get("clarification_answers", [])}
            for row in baseline
        ],
        "impact_targets": [
            {key: row[key] for key in ("id", "kind", "description")}
            for row in targets.values() if row["id"].startswith(("deliverable:", "decision:"))
        ],
    }, project_type=project_type)
    extracted = build_analysis(AnalysisRequest(
        project_name=project_name, source_text=source_text, project_type=project_type,
    ), draft)
    submission_id = uuid4()
    changes = compare(baseline, extracted, submission_id, getattr(draft, "scope_comparisons", ()), targets)
    with session.begin():
        project_write_lock(session, analysis_id)
        existing = session.scalar(duplicate)
        if existing:
            return existing
        if latest(session, analysis_id).version != version:
            raise ScopeError(409, "Approved scope changed during analysis. Submit the message again.")
        submission = ScopeSubmission(
            id=submission_id, analysis_id=analysis_id, base_version=version, review_version=version,
            source_text=source_text, source_digest=digest, submitted_at=now(),
            submitted_by=session.info["owner"], changes=changes,
        )
        session.add(submission)
    return submission


def review(session, analysis_id, submission_id, change_id, decision, expected_version):
    with session.begin():
        project_write_lock(session, analysis_id)
        submission = get_submission(session, analysis_id, submission_id)
        change = next((row for row in submission.changes if row["id"] == str(change_id)), None)
        if change is None:
            raise ScopeError(404, "Scope change not found.")
        if change["status"] == decision:
            return submission
        if change["status"] != "pending":
            raise ScopeError(409, "This change has already been reviewed or is unchanged.")
        updated = {**change, "status": decision, "reviewed_by": session.info["owner"], "reviewed_at": now()}
        if decision == "approved":
            if change["classification"] in {"contradiction", "uncertain"}:
                raise ScopeError(409, "Submit clarifying client communication before approving this change.")
            base = latest(session, analysis_id)
            if base.version != expected_version or base.version != submission.review_version:
                raise ScopeError(409, "Approved scope changed. Refresh or submit the message against the latest scope.")
            clarification = change.get("clarification_decision")
            if clarification:
                question = session.get(ClarificationQuestion, UUID(clarification["question_id"]))
                if (question is None or question.resolution != "resolved" or question.answer != submission.source_text
                        or len(question.history) != clarification["question_revision"]):
                    raise ScopeError(409, "The client clarification changed. Confirm the latest answer first.")
            requirements = {row["id"]: row for row in base.requirements}
            previous = change["previous_requirement"]
            proposed = change["proposed_requirement"]
            if previous and requirements.get(previous["id"]) != previous:
                raise ScopeError(409, "This requirement has already changed. Reanalyse against the latest scope.")
            if previous and proposed:
                # Preserve stable link targets for checklist entries and project decisions.
                requirements[previous["id"]] = {**proposed, "id": previous["id"], "user_status": "accepted"}
            elif previous:
                del requirements[previous["id"]]
            else:
                requirements[proposed["id"]] = {**proposed, "user_status": "accepted"}
            version = base.version + 1
            session.add(ScopeVersion(
                analysis_id=analysis_id, version=version, requirements=list(requirements.values()),
                approved_at=updated["reviewed_at"], approved_by=updated["reviewed_by"],
            ))
            if previous:
                from .definition_of_done import flag_scope_impact

                impacted_checks = flag_scope_impact(
                    session, analysis_id, UUID(previous["id"]), version, submission_id, updated,
                )
                updated["impacts"] = [*updated["impacts"], *impacted_checks]
            updated["approved_version"] = version
            submission.review_version = version
        submission.changes = [updated if row is change else row for row in submission.changes]
    return submission
