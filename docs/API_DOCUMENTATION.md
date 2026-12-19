# BriefReady API Documentation

All API routes are mounted under `/api`. Unless marked **Public**, routes require an `Authorization: Bearer <token>` header returned by `/api/auth/register`, `/api/auth/login`, or `/api/auth/demo`.

Errors return JSON `{ "detail": "..." }`. Authenticated and `/api/auth/*` responses include `Cache-Control: no-store`. Request bodies are capped at `MAX_REQUEST_BYTES` (default `1048576` bytes / 1 MiB) returning HTTP `413` if exceeded.

---

## Health & Readiness (Public)

| Method | Path | Description | Responses |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Process liveness probe (does not query DB). | `200 {"status": "ok"}` |
| `GET` | `/api/ready` | Database readiness probe (`SELECT 1`). | `200 {"status": "ok"}`, `503` |

---

## Authentication (`/api/auth`, Public unless noted)

| Method | Path | Rate Limit | Request Body | Response |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/register` | 30/min per client | `{ email, password }` (password ≥ 12 chars, max 256) | `200 { owner, email, demo: false, token, project: null }`; `409` duplicate/reserved demo email; `422` invalid |
| `POST` | `/api/auth/login` | 30/min per client | `{ email, password }` | `200 { owner, email, demo, token, project }`; `401` invalid credentials |
| `GET` | `/api/auth/demo` | None | — | `200 { email, password \| null }` (demo credentials when `DEMO_PASSWORD` is configured) |
| `POST` | `/api/auth/demo` | 30/min per client | — | `200 { owner, email, demo: true, token, project }` (seeds fresh sample projects); `503` if unset |
| `GET` | `/api/auth/me` | None (Bearer required) | — | `200 { owner, email, demo }`; `401` invalid/expired token |
| `POST` | `/api/auth/logout` | None (Bearer required) | — | `204 No Content` (deletes session; also deletes demo account's seeded projects) |

Demo accounts (`demo: true`) are read-only for AI-generating actions (`POST /api/analyse`, `POST .../simulations/{id}/generate`, `POST .../scope/submissions`, `POST .../definition-of-done/criteria/generate`), returning `403`.

---

## Analyses & Exports (Bearer required, owner-isolated)

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/attachments/extract?filename=...` | Extracts plain text from an uploaded intake reference file (`Content-Type: application/octet-stream`, raw bytes, stateless — bytes are never stored on disk or DB). Supports text PDFs (≤50 pages, unencrypted), DOCX (`word/document.xml` ≤2 MB uncompressed, no DTD/ENTITY), and UTF-8/UTF-8-SIG TXT up to 1 MB (`1,000,000` bytes). Images and scanned PDFs without selectable text return `422` stating OCR is unavailable. Demo accounts return `403`. Rate limited to 20/min per owner. Returns `200 { "text": "..." }` with `Cache-Control: no-store`. |
| `POST` | `/api/analyse` *(alias: `POST /api/analyses`)* | Creates and saves a new AI-extracted brief (`{ project_name, source_text, project_type?, analysis_depth? }`). `project_type` is one of `Website` (default), `Mobile app`, `Dashboard`, `Internal tool`; `analysis_depth` is `quick` (default), `standard`, or `thorough`. Rate limited by `ANALYSIS_RATE_LIMIT` / `ANALYSIS_RATE_WINDOW_SECONDS` (default 10/60s). Deduplicates identical `(owner, project_name, source_text, project_type[, analysis_depth])` via `request_key`. Returns `201 AnalysisResponse`; `403` demo; `422` invalid; `429` rate limit; `502`/`503`/`504` provider errors. |
| `GET` | `/api/analyses?limit=50&offset=0` | Lists owner's briefs ordered by `project_name, analysis_id`. `limit`: 1–100, `offset`: 0–100000. |
| `GET` | `/api/analyses/{analysis_id}` | Returns full `AnalysisDetail` including `source_text`, `items` (with `original_description`), `vague_terms`, `questions`, and `checklist`. |
| `PATCH` | `/api/analyses/{analysis_id}` | Updates `project_name` and/or `checklist`. Validates referenced `requirement_ids` exist on the analysis. Tracks dismissed generated deliverables automatically. |
| `DELETE` | `/api/analyses/{analysis_id}` | Deletes analysis and cascades to all child records (`200`). |
| `PATCH` | `/api/items/{item_id}` | Updates item `description` (stored in `edited_description`, preserving `original_description`) and/or `user_status` (`pending`, `accepted`, `rejected`). Regenerates linked draft/approved deliverables. |
| `PATCH` | `/api/questions/{question_id}` | Updates `user_status`, `answer`, and/or `resolution` (`open`, `resolved`, `skipped`). Rejects blank/non-alphanumeric resolution answers (`422`); keeps vague/ambiguous answers `open`; appends to `history`; resets linked non-rejected item to `pending` on answer/resolution change. |
| `POST` | `/api/analyses/{analysis_id}/deliverables` | Regenerates deliverable checklist from current requirements/answers. Body optional: `{ reset_dismissed: boolean }`. |
| `GET` | `/api/analyses/{analysis_id}/export` | Exports UTF-8 Markdown (`text/markdown`) including requirements, evidence quotes, vague terms, clarification questions, resolved answers, latest approved scope version (if any), deliverables, and Definition of Done criteria (if any). |
| `GET` | `/api/analyses/{analysis_id}/export.pdf?scope_version=` | Exports searchable A4 PDF BRD (`application/pdf`, `Content-Disposition: attachment`). Optional `scope_version` (>= 1) exports that approved snapshot. |
| `POST` | `/api/example/export.pdf` | Renders PDF for the client-supplied `AnalysisResponse` example payload. |
| `POST` | `/api/analyses/{analysis_id}/assistant` | Project Q&A helper (`{ question }` 1–400 chars). Rate limited to 20/min per owner. Answers directly from the saved brief, latest approved `ScopeVersion`, recent `ScopeSubmission` proposals, and `VerificationCriterion` checks (requirements, ambiguous wording, scope changes, Definition of Done), using `GUIDE_API_KEY`/`GUIDE_MODEL` when set for remaining matched questions and explicitly stating when a detail is missing. |

---

## Misunderstanding Simulator (`/api/analyses/{analysis_id}/simulations`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `.../simulations` | Lists open, evidence-backed clarification candidates and any saved simulations. |
| `GET` | `.../simulations/{question_id}` | Retrieves saved simulation, interpretations, status, `revision`, `question_revision`, `latest_scope_version`, `scope_review`, and `history`. |
| `POST` | `.../simulations/{question_id}/generate` | Calls AI provider (`InterpretationDrafts`) to generate 2–3 distinct, evidence-grounded interpretations. Idempotent if a simulation already exists. Demo accounts return `403`. |
| `PATCH` | `.../simulations/{question_id}` | Updates human decision with optimistic locking (`expected_revision`, `expected_question_revision`). Actions: `select` (requires `interpretation_id`), `reject_all`, `request_clarification`, `record_answer` (requires `client_answer`), `resolve` (requires recorded non-ambiguous answer; stages a `ScopeSubmission` if an approved scope baseline exists for the linked requirement). Returns `409` on revision conflict. |

---

## Scope Time Machine (`/api/analyses/{analysis_id}/scope`)

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `.../scope/versions` | Publishes accepted requirements as immutable Version `1`. Returns `201 ScopeVersionResponse` or `409` if already published or no requirements are accepted. |
| `GET` | `.../scope/versions?limit=50&offset=0` | Lists approved scope version summaries (newest first). |
| `GET` | `.../scope/versions/latest` | Returns the latest `ScopeVersionResponse` (`404` if no baseline published). |
| `GET` | `.../scope/versions/{version}` | Returns a specific historical `ScopeVersionResponse`. |
| `POST` | `.../scope/submissions` | Submits `{ source_text }` (new client message), extracts structured changes against the latest approved scope, and stores classified diffs + impact targets. Demo returns `403`. Deduplicates identical `(analysis_id, base_version, source_digest)`. |
| `GET` | `.../scope/submissions?limit=50&offset=0` | Lists submission summaries (newest first). |
| `GET` | `.../scope/submissions/{submission_id}` | Returns full `ScopeSubmissionResponse` with `source_text` and `changes`. |
| `PATCH` | `.../scope/submissions/{submission_id}/changes/{change_id}` | Reviews a change with `{ decision: "approved" \| "rejected", expected_version }`. Blocks approving `contradiction` or `uncertain` changes (`409`). On `approved`, publishes next `ScopeVersion` atomically and flags impacted Definition of Done criteria. |

---

## Definition of Done (`/api/analyses/{analysis_id}/definition-of-done`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `.../criteria?requirement_id=&scope_version=&limit=50&offset=0` | Lists acceptance criteria (current and historical scope-impacted). |
| `POST` | `.../criteria/generate` | Body: `{ requirement_id, expected_scope_version }`. Drafts grounded acceptance checks via AI (`CriterionDrafts`). Idempotent if active criteria already exist for the requirement. Demo returns `403`. |
| `GET` | `.../criteria/{criterion_id}` | Returns one `CriterionResponse`. |
| `POST` | `.../criteria/{criterion_id}/evidence` | Body: `{ expected_revision, label, notes?, url? }`. Requires status `in_progress` and at least one of `notes` or credential-free `http`/`https` `url`. Appends evidence metadata and increments `revision`. |
| `PATCH` | `.../criteria/{criterion_id}` | Body: `{ expected_revision, action, note?, definition? }`. Actions: `edit_definition` (only when `not_started`, requires `definition`), `approve_definition` (only when `not_started`), `start` (from `not_started` after definition approval, `failed`, or `needs_review`), `submit` (from `in_progress`, requires evidence attached since last rejection), `approve` (from `needs_review` → `passed`), `reject` (from `needs_review` → `failed`, requires `note`). Returns `409` if scope changed or revision mismatched. |

---

## Evidence Offset Semantics

All verified quotes satisfy `source_text[start_offset:end_offset] == evidence_quote` using zero-based Unicode code-point indexing (`end_offset` exclusive). Unverifiable claims are downgraded to `status: "unclear"` with `evidence_quote: null`, `start_offset: null`, `end_offset: null`, and `evidence_status: "unverified"`.

## Provider Error Status Codes

| Status | Meaning |
| --- | --- |
| `429` | Rate limit or provider quota exhausted (`Retry-After` header set for local limiter). |
| `502` | Provider rejected request (`upstream_rejected`) or returned invalid/ungrounded output. |
| `503` | Provider not configured, network error, or upstream outage (`500/502/503/529`). |
| `504` | Provider or total extraction budget timed out. |
