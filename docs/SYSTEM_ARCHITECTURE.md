# BriefReady System Architecture

This document describes the **actual implemented architecture** of BriefReady in this repository.

## High-Level Overview

BriefReady is a full-stack web application consisting of:

1. **Frontend (`frontend/`)** — React 19 + Vite 8 SPA styled with custom CSS (`design-system.css`, `App.css`, `Workspace.css`, `WorkspaceReview.css`, etc.) and Tailwind CSS v4, routed by React Router v7.
2. **Backend (`backend/`)** — FastAPI REST API (`app/main.py`) with Pydantic v2 schemas, SQLAlchemy 2 ORM, additive startup migrations (`app/migrations.py`), and dual AI provider adapters (Google Gemini and Adaption Labs).
3. **Database** — SQLite locally (`sqlite:///./briefready.db`) or PostgreSQL/Neon in production via `psycopg` v3 (`postgresql+psycopg://`).
4. **AI Providers** — Google Gemini (`google-genai`) and Adaption Labs (`adaption`), accessed behind a shared schema, retry/timeout budget, and optional fallback dispatcher (`backend/app/services/providers.py`).

```mermaid
flowchart LR
  User["User / Judge Browser"] --> SPA["React + Vite SPA (frontend/)"]
  SPA -->|"HTTPS / Bearer Token\nJSON, Markdown, PDF"| API["FastAPI API (backend/app/main.py)"]
  API --> Auth["Auth & Ownership Dependency\n(app/api/auth.py)"]
  Auth --> Routers["Feature Routers\nanalyses, simulation,\nscope_history, definition_of_done"]
  Routers --> Services["Domain Services\nextraction, evidence, scope,\nvagueness, deliverables, pdf, markdown"]
  Routers --> DB[("SQLite / PostgreSQL (Neon)")]
  Services --> Dispatcher["Provider Dispatcher\n(app/services/providers.py)"]
  Dispatcher --> Gemini["Google Gemini API"]
  Dispatcher --> Adaption["Adaption Labs API"]
```

## Request Lifecycle & Middleware Stack

In `backend/app/main.py`, middleware wraps requests from outermost to innermost:

1. **`CORSMiddleware`** — Permits configured `CORS_ORIGINS` with any method/header and `allow_credentials=False` (authentication uses `Authorization: Bearer <token>`, not cookies).
2. **`private_responses`** — Catches unhandled exceptions via `errors.internal_error` (logging exception type and stack frames only, never SQL parameters or secrets) and sets `Cache-Control: no-store` on authenticated and `/api/auth/*` responses.
3. **`RequestSizeLimitMiddleware`** — Enforces `MAX_REQUEST_BYTES` (default 1 MiB) before JSON parsing for both `Content-Length` and chunked request bodies.
4. **Router Dependencies**:
   - Public: `/api/health`, `/api/ready`, `/api/auth/*`.
   - Protected (`Depends(auth.authorize)`): `/api/analyse`, `/api/analyses/*`, `/api/items/*`, `/api/questions/*`, `/api/analyses/{analysis_id}/simulations/*`, `/api/analyses/{analysis_id}/scope/*`, `/api/analyses/{analysis_id}/definition-of-done/*`, `/api/example/export.pdf`.

## Backend Module Structure

| Layer | Path | Responsibility |
| --- | --- | --- |
| App factory & lifespan | `backend/app/main.py` | Configures settings, rate limiters, middleware, routers, and runs `migrate(engine, initialize=True)` on startup. |
| Settings | `backend/app/config.py` | `pydantic-settings` configuration using `SecretStr` for secrets and `backend/.env` locally. |
| Database | `backend/app/database.py` | Normalizes `postgres://` and `postgresql://` to `postgresql+psycopg://`; enables `PRAGMA foreign_keys=ON` on SQLite, `pool_pre_ping=True` on PostgreSQL, and `NullPool` when `VERCEL` is set. |
| Migrations | `backend/app/migrations.py` | Idempotent additive migrations serialized via `pg_advisory_xact_lock(728391)` (PostgreSQL) or `BEGIN IMMEDIATE` (SQLite). |
| API Routers | `backend/app/api/` | `health.py`, `auth.py`, `analyses.py`, `simulation.py`, `scope_history.py`, `definition_of_done.py`, `errors.py`. |
| Models | `backend/app/models/` | `analysis.py`, `scope_history.py`, `simulation.py`, `definition_of_done.py` (plus `Account` and `LoginSession` in `api/auth.py`). |
| Schemas | `backend/app/schemas/` | Strict Pydantic v2 request, response, and private AI draft schemas. |
| Core Services | `backend/app/services/` | `analyses.py`, `attachments.py`, `extraction.py`, `evidence.py`, `vagueness.py`, `wording.py`, `scope.py`, `scope_comparison.py`, `scope_history.py`, `simulation.py`, `definition_of_done.py`, `deliverables.py`, `project_document.py`, `markdown.py`, `pdf.py`, `pdf_font.py`, `guide.py`, `demo.py`, `rate_limit.py`. |
| AI Providers | `backend/app/services/` | `providers.py` (budget/retry/fallback), `gemini.py`, `adaption.py`, `prompts.py`. |
| Print Assets | `backend/app/assets/` | Bundled `DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`, and grayscale print logo `briefready-logo.gray.zlib`. |

## Three Core Feature Flows & Integration

All three core features share the same project record (`Analysis`), locking primitive (`analyses.lock_project`), and deterministic evidence index (`EvidenceIndex`).

1. **Misunderstanding Simulator (`simulation.py`)**:
   - Identifies open, evidence-backed clarification questions linked to ambiguous wording or `unclear` requirements.
   - Uses AI (`InterpretationDrafts`) to propose 2–3 distinct, speculative readings, then deterministically verifies verbatim `supporting_quote`, rejects ungrounded capabilities/numbers/client-attribution phrasing, and removes duplicate readings.
   - Humans select/reject readings, request clarification, record the client's answer, and resolve the question.
   - Resolving a question on an already-baselined requirement automatically calls `scope_history.propose_clarification(...)` to stage a pending scope change review.

2. **Scope Time Machine (`scope_history.py`)**:
   - Publishes accepted requirements (with any resolved simulation `interpretation_decisions`) as immutable `ScopeVersion` v1.
   - Accepts new client messages, runs `extract_requirements` with `scope_context` (without holding DB locks), and stores classified diffs (`new`, `modified`, `replaced`, `removed`, `unchanged`, `contradiction`, `uncertain`) plus impact targets (`deliverable`, `requirement`, `dependency`, `acceptance_criterion`, `project_decision`) in `ScopeSubmission`.
   - Approving a non-contradictory/non-uncertain change increments `ScopeVersion` atomically (guarded by `expected_version` optimistic concurrency) and calls `definition_of_done.flag_scope_impact(...)` to mark active criteria for changed requirements as needing re-verification.

3. **Definition of Done (`definition_of_done.py`)**:
   - Drafts acceptance criteria (`CriterionDrafts`) grounded strictly in approved scope wording, client evidence quotes, and approved clarification answers (including `source_submission_id`).
   - Enforces a strict human-controlled state machine: `not_started` → (edit/approve definition) → `in_progress` → (attach evidence notes/URL) → `needs_review` → (human `approve`/`reject`) → `passed` / `failed`.
   - Rejected checks require a written review note and can be restarted. Flagged historical criteria remain linked to their originating scope version and triggering scope change submission.

## Frontend Architecture

- **Routing (`frontend/src/App.jsx`)**:
  - Public: `/`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/example`, `/analyses/example-northline`, `/library` (public view when signed out).
  - Protected (`ProtectedRoute`): `/workspace`, `/new`, `/account`, `/analyses/:analysisId`.
- **State & API Layer**:
  - `src/auth/AuthContext.jsx` + `src/services/session.js`: Bearer token stored in `localStorage` under `briefready.session`, verified via `GET /api/auth/me`.
  - `src/services/api.js`: Single adapter supporting `VITE_DATA_MODE=api` (live backend) and `VITE_DATA_MODE=mock` (browser-local demo storage).
  - `src/context/BrieflyContext.jsx`: Context for the **Abira** assistant drawer and page guidance.
- **Visual System**: Dark theme with pixel-grid background, `@fontsource-variable/space-grotesk` + `@fontsource/instrument-serif` typography, global sticky header (`GlobalHeader.jsx`), original purple Abira mascot assets (`BrieflyAvatar.jsx`), and workspace review dashboards (`Workspace.jsx`, `MisunderstandingSimulator.jsx`, `ScopeTimeMachine.jsx`, `AcceptanceCriteria.jsx`).
- **Build Output**: Static bundle in `frontend/dist/` served as an SPA (rewrites all routes to `/index.html`).

## Current Deployed Production Architecture

- **Frontend**: Vercel (`https://www.mybriefready.cv/`, edge `bom1`; apex `https://mybriefready.cv/` redirects `308` to `www`).
- **Backend**: Vercel Python Serverless (`https://briefready-backend-two.vercel.app`, region `iad1`, `maxDuration: 60`).
- **Database**: Neon Serverless PostgreSQL (`GET /api/ready` returns `200`; staging verified on PostgreSQL 18.7).
- See [`docs/FINAL_PRODUCTION_VERIFICATION_REPORT.md`](FINAL_PRODUCTION_VERIFICATION_REPORT.md) for live audit findings (including the `CORS_ORIGINS` mismatch on `briefready-backend-two.vercel.app`).

## Known Architectural Constraints

- **In-memory rate limiting**: `AnalysisRateLimiter` lives in process memory; quotas reset on restarts and are not shared across replicas or serverless instances.
- **Synchronous AI requests**: Extraction, simulation, scope comparison, and criteria generation run inline inside HTTP requests bounded by `EXTRACTION_TOTAL_TIMEOUT_SECONDS` (default 120s). On Vercel Hobby/Pro, function `maxDuration` is configured to `60` seconds in `backend/vercel.json`, which can cut off slower Adaption calls.
- **Startup migrations**: Schema upgrades run inside FastAPI `lifespan` instead of a separate Alembic step.
- **Project assistant (`POST /api/analyses/{id}/assistant`)**: Answers directly from saved brief facts, latest approved `ScopeVersion`, recent `ScopeSubmission` proposals, and `VerificationCriterion` checks; uses `GUIDE_API_KEY` + `GUIDE_MODEL` (Gemini) for matched open-ended questions when configured, and states explicitly when a detail is not found in the brief.
- **Intake attachments vs. DoD evidence**: Intake reference files (`.pdf` text layer, `.docx`, `.txt` up to 1 MB each, max 4 files) are extracted statelessly via `POST /api/attachments/extract` (`pypdf`) and combined into `source_text` as `[Attachment N: filename]\n...`. Definition of Done evidence attachments are stored as metadata (`label`, `notes`, optional validated `http`/`https` `url`) in JSON columns in PostgreSQL/SQLite. Images/OCR are not supported.
