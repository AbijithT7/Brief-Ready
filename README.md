# BriefReady

BriefReady turns messy client conversations and reference documents into structured, evidence-backed project briefs. It extracts requirements, verifies verbatim quotes and character offsets against the original source text, flags vague language and missing details, simulates plausible misunderstandings, tracks approved scope versions over time, manages Definition of Done verification with human sign-off, and exports share-ready Markdown or PDF briefs.

## Implemented Features

- **Structured AI Requirement Extraction**: Extracts requirements, exclusions, missing details, suggestions, vague terms, and prioritized clarification questions (`P1`–`P4`) through **Google Gemini** (`gemini`) or **Adaption Labs** (`adaption`), with configurable retry/timeout budget and optional provider fallback.
- **Four Project Types & Analysis Depth**: Supports `Website`, `Mobile app`, `Dashboard`, and `Internal tool` as extraction context (never fabricated as client requirements), plus `quick`, `standard`, and `thorough` analysis depths.
- **Stateless Intake Attachments**: Supports up to 4 text-layer PDFs, DOCX, or UTF-8/UTF-8-SIG TXT files (up to 1 MB each) via `POST /api/attachments/extract` (`pypdf`). Extracted text is combined with the typed request as `[Attachment N: filename]` inside `source_text`; raw file bytes are never persisted. Images and scanned PDFs without selectable text are explicitly rejected (`422`, OCR unavailable).
- **Evidence Traceability**: Verifies exact and NFKD-normalized quotes against `source_text` using zero-based Unicode character offsets (`start_offset`, `end_offset`). Unverifiable claims are downgraded to `unclear` with `evidence_status: "unverified"`.
- **Misunderstanding Simulator**: Generates 2–3 distinct, speculative, evidence-grounded interpretations for open ambiguous clarification questions, rejects ungrounded expansions/numbers, tracks human selection and recorded client answers, and stages pending scope changes when an approved baseline exists.
- **Scope Time Machine**: Publishes immutable approved scope baselines (`v1`), compares follow-up client messages against approved scope, classifies diffs (`new`, `modified`, `replaced`, `removed`, `unchanged`, `contradiction`, `uncertain`) with impact targets, blocks approval of contradictions/uncertain updates, creates versioned snapshots (`v2`, `v3`, …), and flags affected Definition of Done criteria.
- **Definition of Done**: Generates grounded acceptance criteria from approved scope versions and approved clarifications, enforces explicit human sign-off (`not_started` → definition approval → `in_progress` → attach evidence metadata/URL → `needs_review` → `passed` / `failed`), and preserves scope-change re-verification history.
- **Abira Guide & Onboarding Tour**: Context-aware guide powered by the original 7-pose Abira artwork (`frontend/src/assets/briefly/`), featuring a 6-step interactive product tour and project-aware chat covering requirements, ambiguous wording, scope changes, Definition of Done, and honest missing-detail responses.
- **Authentication & Multi-User Isolation**: Email/password registration and login (`PBKDF2-HMAC-SHA256`, 600,000 iterations), SHA-256-hashed bearer session tokens, isolated ephemeral hackathon demo accounts (`DEMO_PASSWORD`), and strict owner-scoped API routes (`404` on cross-owner access).
- **Deliverables & Exports**: Linked draft/approved deliverable checklists, UTF-8 Markdown export (`GET /api/analyses/{id}/export`), and searchable A4 PDF BRD exports (`GET /api/analyses/{id}/export.pdf`, optional `?scope_version=`).
- **API Hardening**: Pre-parse raw body byte limit (`MAX_REQUEST_BYTES`), conversation length cap (`MAX_CONVERSATION_LENGTH`), sliding-window rate limits (auth, extraction, assistant, attachments), `Cache-Control: no-store` on authenticated responses, sanitized error logging, and strict Pydantic validation.

## Quick Start

### Prerequisites

- **Python 3.14** (verified with the backend test suite)
- **Node.js & npm** (for the React + Vite frontend and Playwright tests)

### 1. Backend

```powershell
cd backend
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit backend/.env to add GEMINI_API_KEY (and optional ADAPTION_API_KEY / DEMO_PASSWORD)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- OpenAPI docs: <http://127.0.0.1:8000/docs>
- Liveness: <http://127.0.0.1:8000/api/health>
- Readiness: <http://127.0.0.1:8000/api/ready>

### 2. Frontend

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

### Windows One-Click Launcher

After installing dependencies and configuring `.env` / `.env.local`, double-click `start.cmd` (runs `scripts/start-local.ps1`, starting FastAPI on `127.0.0.1:8000`, waiting for `/api/ready`, and launching Vite on `127.0.0.1:5187`).

## Repository Layout

```text
backend/
  app/
    api/          FastAPI routers (auth, health, analyses, simulation, scope_history, definition_of_done, errors)
    assets/       Bundled DejaVuSans Unicode fonts and grayscale print logo
    models/       SQLAlchemy ORM models
    schemas/      Pydantic v2 request, response, and AI extraction schemas
    services/     AI providers, extraction, attachments, guide, exports, rate limiting, domain logic
    config.py     pydantic-settings configuration
    database.py   SQLite & PostgreSQL/Neon (psycopg 3) engine setup
    main.py       FastAPI app factory, middleware, lifespan migrations
    migrations.py Idempotent additive startup migrations with advisory locking
  scripts/        evaluate_providers.py (live provider benchmark runner)
  tests/          Unit, integration, workflow, attachment, guide, hardening, and PostgreSQL staging tests
  Procfile        Render start command
  vercel.json     Vercel Python serverless configuration
frontend/
  src/
    assets/briefly/  Original 7-pose purple Abira artwork
    auth/            AuthContext, AuthFrame, ProtectedRoute
    components/      GlobalHeader, BriefComposer, IntakeAttachments, BrieflyChat, core feature panels/dialogs
    context/         BrieflyContext (Abira state, draft checks, project context)
    pages/           Landing, NewBrief, WorkspaceHub, Workspace, Library, Login, AccountSettings, AuthRecovery
    services/        api.js, session.js, storage.js
    styles/          design-system.css, composer.css, account.css, auth.css, briefly.css, interactions.css
    utils/           review.js, motion.js, pixelFont.js, id.js
  tests/             Playwright E2E tests (review.spec.js, api.spec.js)
  vercel.json        SPA rewrite configuration
docs/                Architecture, API, DB, env, deployment, security, testing, user guide, and audit reports
```

## Documentation

- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Database Documentation](docs/DATABASE_DOCUMENTATION.md)
- [Environment Variables](docs/ENVIRONMENT_VARIABLES.md)
- [Deployment Guide](docs/DEPLOYMENT_GUIDE.md)
- [Security Documentation](docs/SECURITY_DOCUMENTATION.md)
- [Testing Documentation](docs/TESTING_DOCUMENTATION.md)
- [User Guide](docs/USER_GUIDE.md)
- [Final Pre-Launch Report](docs/FINAL_PRE_LAUNCH_REPORT.md)
- [Intake & Abira UAT Report](docs/INTAKE_AND_ABIRA_UAT_REPORT.md)
- [End-to-End UAT Brief](docs/uat/BriefReady_End_to_End_UAT_and_Workflow_Acceptance_Brief.md)
- [Three-Feature Reliability UAT](docs/uat/BriefReady_Three_Feature_End_to_End_Reliability_UAT.md)
- [Production Verification Report](docs/FINAL_PRODUCTION_VERIFICATION_REPORT.md)
- [Round 3 Submission Guidelines](docs/ROUND_3_SUBMISSION_GUIDELINES.md)
- [Extraction Providers](docs/providers.md) & [Stage 3 Evaluation](docs/stage3-evaluation.md)

## Key Environment Variables

See [docs/ENVIRONMENT_VARIABLES.md](docs/ENVIRONMENT_VARIABLES.md) for the complete reference.

- **Backend**: `DATABASE_URL`, `CORS_ORIGINS`, `EXTRACTION_PROVIDER` (`gemini`/`adaption`), `EXTRACTION_FALLBACK_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ADAPTION_API_KEY`, `ADAPTION_MODEL`, `DEMO_EMAIL`, `DEMO_PASSWORD`, `GUIDE_API_KEY`, `GUIDE_MODEL`.
- **Frontend**: `VITE_DATA_MODE` (`api` or `mock`), `VITE_API_BASE_URL`.

## Tests

```powershell
# Backend
cd backend
.\.venv\Scripts\python.exe -m pytest -q

# Frontend
cd frontend
npm run lint
npm run build
npm run test:e2e
```

## Current Limitations

- `backend/.env` defaults to SQLite for local development; production requires PostgreSQL/Neon (`DATABASE_URL`).
- Rate limiting is in-memory per process (not shared across multiple workers or serverless replicas).
- AI requests run synchronously inside HTTP calls (`backend/vercel.json` enables Fluid Compute with `maxDuration: 150` to cover the 120s processing budget; persistent hosting such as Render remains an alternative).
- Intake attachments do not support images or OCR for scanned PDFs.
- `GET /api/auth/demo` returns demo credentials when `DEMO_PASSWORD` is configured (intended for hackathon judge demos; leave unset to disable).
- Additive startup migrations run automatically; destructive schema migrations and rollbacks require backups/Alembic.
