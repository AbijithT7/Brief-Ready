# BriefReady API Contract

Base URL: `http://localhost:8000`

## 1. Health Check

### GET `/api/health`

Response:
{
"status": "ok"
}

## 2. Analyse Client Request

### POST `/api/analyse`

Request:
{
"source_text": "We need a landing page. We want a modern design.",
"project_name": "Website Development"
}

The optional `project_type` accepts `Website`, `Mobile app`, `Dashboard`, or
`Internal tool`; it defaults to `Website`, is persisted with the project, and is
returned in analysis responses. The provider receives it as context only, never
as a client requirement. Evidence offsets continue to index the original
`source_text`.

Response:
{
"analysis_id": "uuid",
"project_name": "Website Development",
"items": [
{
"id": "uuid",
"category": "deliverable",
"description": "Build a landing page",
"status": "confirmed",
"evidence_quote": "We need a landing page",
"start_offset": 0,
"end_offset": 22,
"user_status": "pending"
}
],
"vague_terms": [
{
"term": "modern",
"context": "We want a modern design",
"question": "Which reference sites or brand guidelines should the landing page follow?"
}
],
"questions": [
{
"id": "uuid",
"question": "What is the expected launch date?",
"priority": "P2",
"related_item_id": null,
"user_status": "pending"
}
]
}

Evidence offsets use zero-based Unicode character positions in the original `source_text`.
`end_offset` is exclusive. A verified quote always equals `source_text[start_offset:end_offset]`
using Python string indexing. The server prefers an exact match, then compares Unicode NFKD
text with collapsed whitespace. For repeated eligible matches of the same kind it uses the
first one. A fragment inside a word or number cannot verify a fact. The server can extend
a fragment to its original clause to preserve a condition, negation, complete amount or date.
For newly extracted, evidenced items, the original description uses that source wording.
Dates retain the precision the client supplied, including dates without a year.

If a confirmed or unclear item has no verifiable quote, its status is `unclear`, its quote
and both offsets are null, and it includes `"evidence_status": "unverified"`. Missing items
and suggestions carry null evidence fields. Recommendations appear in `items` with
`status: "suggested"`. New items and questions start with `user_status: "pending"`.

Vague terms highlight open decisions identified by the extraction provider or contextual
detection. New terms include verified `start_offset` and `end_offset` and a
`clarification_id` that identifies the question to answer. A reason is returned when
available. A definition elsewhere in the brief can resolve a phrase. Questions can
also address missing details about ordinary project nouns, such as which systems must integrate.
Clarifications link to the item they resolve. Rewordings of the same decision are consolidated,
and analysis responses order the resulting questions from P1 through P4.

## 3. Retrieve an Analysis

### GET `/api/analyses/{analysis_id}`

Returns the complete analysis, including source text, items,
vague terms and clarification questions. Responses also include `created_at`,
`updated_at` and a `checklist` array. Clarification questions include their current
`answer`, `resolution` (`open`, `resolved` or `skipped`) and answer `history`.
Legacy records may have blank timestamps because their original dates were not stored.

## 4. List Previous Analyses

### GET `/api/analyses`

Returns a list of previously created analyses ordered by project name, then analysis ID.
Use `limit` (default 50, range 1–100) and `offset` (default 0, range 0–100000)
to retrieve successive pages. The response remains a JSON array. Clients must request
additional pages to display more than 50 records. Offset pagination is not a snapshot;
concurrent inserts or deletions can shift later pages.

## 5. Update an Item

### PATCH `/api/items/{item_id}`

Request:
{
"description": "Updated requirement",
"user_status": "accepted"
}

Allowed user_status values:

- pending
- accepted
- rejected

Original AI-generated content must remain available for reference.

## 6. Update a Question

### PATCH `/api/questions/{question_id}`

Request:
{
"user_status": "accepted",
"answer": "The approved launch date is 15 January 2027",
"resolution": "resolved"
}

Allowed `user_status` values:

- pending
- accepted
- rejected

Answers are limited to 10000 characters. A resolution can be `open`, `resolved` or
`skipped`. Ambiguous answers remain open. Updating an answer records it in question
history; a linked requirement returns to pending review after its clarification changes.

## 7. Update a Project

### PATCH `/api/analyses/{analysis_id}`

Accepts `project_name`, `checklist`, or both. A checklist entry contains an `id`,
nonblank `description`, optional `category`, `requirement_ids`, `completed` and
`manual`. Requirement references must belong to this analysis. Project names are
limited to 200 characters, descriptions to 10000 characters and a checklist to 1000
entries. Changes update `updated_at`.

## 8. Generate Deliverables

### POST `/api/analyses/{analysis_id}/deliverables`

Refreshes checklist tasks from eligible requirements and resolved clarifications. Confirmed
scope gets draft tasks during analysis. Eligible tasks become approved after review and
resolution of linked decisions. Explicit exclusions and rejected, suggested or unresolved
features are omitted. Regeneration retains manually added tasks and edits and completion
state for generated tasks that still apply.

## 9. Export Analysis

### GET `/api/analyses/{analysis_id}/export`

Returns the editable brief as UTF-8 `text/markdown`. Items use their current descriptions
and are grouped by AI classification. Each item and clarification question includes its
user review status, including pending and rejected decisions. Available evidence appears
as blockquotes, and questions are ordered from P1 to P4. Resolved answers and nonempty
deliverable checklist categories are included. The suggested items section appears when
the analysis contains suggestions. An unknown analysis ID returns 404.

### GET `/api/analyses/{analysis_id}/export.pdf`

Returns an A4 PDF attachment built from the current saved project. The numbered sections
distinguish approved scope from draft scope and open decisions and include the source
evidence separately.

### POST `/api/example/export.pdf`

Renders an `AnalysisResponse` as a PDF without saving it.

## 10. Delete an Analysis

### DELETE `/api/analyses/{analysis_id}`

Deletes the selected analysis and its associated records.

## Status Definitions

Item status:

- confirmed: Explicitly stated in the client message and supported by verified evidence.
- unclear: Mentioned but ambiguous or insufficiently specified.
- missing: Important information not provided by the client.
- suggested: AI-generated recommendation, never presented as client-stated.

User status:

- pending
- accepted
- rejected

Question priority:

- P1 covers decisions that block scoping, estimating, starting or delivering the work.
- P2 covers dates and sequencing needed for scheduling.
- P3 covers measurable quality and acceptance decisions.
- P4 covers discretionary preferences and optional improvements.

## Error Format

{
"detail": "Description of the error"
}

Common HTTP status codes:

- 200: Successful request
- 201: Resource created
- 400: Invalid request
- 404: Resource not found
- 413: Request body exceeds the configured byte limit
- 422: Validation error
- 500: Internal server error
- 502: Gemini failed or returned an invalid, blocked, or incomplete extraction
- 503: Gemini extraction is unconfigured, unavailable, or rate-limited
- 504: Gemini extraction timed out

Extraction failures use the same string `detail` error format and do not create an analysis.

## Operational limits and readiness

Project names accept at most 200 characters; edited item descriptions accept at most
10000 characters. Conversation length retains the configurable `MAX_CONVERSATION_LENGTH`
limit (default 100000 characters). `MAX_REQUEST_BYTES` defaults to 1048576 bytes and
limits the complete request body before JSON parsing, including chunked uploads.
When raising conversation limits, also allow enough request bytes for JSON escaping.

`GET /api/health` is the process liveness check. `GET /api/ready` checks database
connectivity and returns `{"status":"ok"}` or 503 with
`{"detail":"Database is unavailable."}`. It does not check provider credentials,
provider availability, or schema migrations.

## Scope Time Machine

All routes below are relative to `/api/analyses/{analysis_id}/scope` and use the
project owner's bearer session.

| Method and path | Result |
| --- | --- |
| `POST /versions` | Publish version 1 from the saved brief's accepted requirements and their resolved clarifications. |
| `GET /versions` | List approved versions newest first. |
| `GET /versions/latest` | Read the current official requirements. |
| `GET /versions/{version}` | Read an immutable historical snapshot. |
| `POST /submissions` | Analyse `{"source_text":"..."}` against the latest approved version and return its change proposals. |
| `GET /submissions` | List submission history newest first. |
| `GET /submissions/{submission_id}` | Read the source message, proposed changes and review outcomes. |
| `PATCH /submissions/{submission_id}/changes/{change_id}` | Review one change with `{"decision":"approved","expected_version":1}` or `"rejected"` as the decision. |

Collection endpoints accept `limit` and `offset`. Approval creates a new official
version and records the reviewer and timestamp in the same transaction. Rejection
records the decision without issuing a version. An outdated approval returns
409. Refresh after another approval in the same submission, or analyse the
message again if a different submission advanced the scope. Contradictions and
uncertain changes carry clarification questions and require clearer client
communication before they can affect scope.

The submission response includes previous and proposed requirements, evidence
quotes and source offsets. Offsets index the original source text and use
an exclusive end. A requirement's `source_id` identifies the original analysis
or the submission containing its evidence. A null quote means there is no
verified quotation for that side, including new work with no predecessor and
unchanged work the client did not mention. Confirmed impacts come from recorded
requirement links. AI-suggested impacts need human verification.

The saved brief and its existing exports remain editable working documents.
Use the scope endpoints for the approved record. Legacy projects can publish
version 1 after accepting the requirements they want in the baseline.

## Misunderstanding Simulator

Routes are relative to `/api/analyses/{analysis_id}/simulations` and require the
project owner's bearer session. The existing clarification question ID identifies
each comparison.

In a saved brief, open **Questions** and choose **Compare interpretations** on an
eligible clarification question. The comparison shows each option alongside its
trade-offs and source quotation. **Review scope change** opens the linked
proposal in Scope Time Machine.

| Method and path | Result |
| --- | --- |
| `GET /` | List open evidence-backed ambiguities and previously generated comparisons. |
| `POST /{question_id}/generate` | Generate two to four AI-suggested interpretations or return the saved comparison. |
| `GET /{question_id}` | Read the comparison, existing question, current decision, and audit history. |
| `PATCH /{question_id}` | Record a human decision using the current simulation and question revisions. |

Each option includes its title, practical explanation, a possible implementation,
impact areas, a material scope flag, related requirement IDs, and verified original
source offsets. These options are hypotheses. The verified quotation supports the
existence of an ambiguity, and the existing question is the text to use with the
client.

Send `action`, `expected_revision` and `expected_question_revision` in every
update. The last two values come from `revision` and `question_revision` in the
comparison response. A stale update returns 409.

| Action | Effect |
| --- | --- |
| `select` | Save a provisional choice. Supply `interpretation_id`. |
| `reject_all` | Clear the provisional selection and keep the comparison history. |
| `request_clarification` | Record that the existing question needs client follow-up. Send the returned question through your chosen client channel. |
| `record_answer` | Store the client's actual wording on the existing question. Supply `client_answer`. |
| `resolve` | Confirm the recorded answer using the existing clarification validation. A selected option remains traceable to this decision. |

If the requirement is already in approved scope, `resolve` returns a
`scope_review` link to an ordinary pending Scope Time Machine change. Approve
that change to publish the answer and interpretation decision in a new version.
If unrelated approved work advanced the scope first, resolve the current answer
again against the latest version and review the resulting proposal. If the
client's answer changed, confirm the latest answer before approving. When there
is no approved counterpart, resolution stays with the existing draft clarification
and can be included when the accepted requirement is first published.

## Definition of Done

Routes are relative to `/api/analyses/{analysis_id}/definition-of-done`.
The existing project-owner session authorizes generation, evidence submission,
and review. Evidence attachments accept test notes, an HTTP(S) link to an
artifact, or both. BriefReady stores the reference and never fetches the link.

In the **Deliverables** tab, use **Acceptance criteria** to generate checks from
an approved scope, review the proposed definitions, and track verification.

| Method and path | Result |
| --- | --- |
| `POST /criteria/generate` | Generate checks for an approved requirement. Supply `requirement_id` and `expected_scope_version`. |
| `GET /criteria` | List project criteria and their scope flags. Optional filters include `requirement_id` and the original `scope_version`. |
| `GET /criteria/{criterion_id}` | Read a criterion, its approved requirement, original evidence, and audit history. |
| `POST /criteria/{criterion_id}/evidence` | Attach verification evidence. Supply `expected_revision`, `label`, and at least one of `notes` or `url`. |
| `PATCH /criteria/{criterion_id}` | Apply a human workflow action using `expected_revision`, `action`, and an optional `note`. A rejection requires a note. |

Checks start in `not_started`. Use `edit_definition` with a `definition`
containing `title`, `verification_steps`, and `expected_result` to revise
a proposal. Use `approve_definition` to approve that definition. An edit
requires fresh approval, and definitions lock once verification begins.
Start verification with `start` to move to `in_progress`. After attaching evidence, `submit` moves the criterion to
`needs_review`. An authorized `approve` marks it `passed`, and `reject`
marks it `failed`. Restarting a failed check requires fresh evidence. Evidence
and reviewer decisions retain the account ID, timestamp, and the evidence
included in that review.

Generation uses the latest approved requirement and its approved client
answers, including confirmed Misunderstanding Simulator decisions. It returns
existing applicable checks on repeat calls. Unresolved details may appear in
`clarification_needed`. Drafting a check never changes checklist completion.

Approving a change to a linked requirement adds a `scope_impact` to the
affected criterion and preserves its previous pass or fail result for audit.
Affected criteria are read-only and the change appears in Scope Time Machine's
confirmed impacts. Generate fresh checks for a changed requirement from
its latest approved version. Requests with stale revisions return 409.
