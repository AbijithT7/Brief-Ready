# BriefReady

BriefReady turns client conversations into structured, traceable project briefs. It extracts requirements, verifies evidence quotes and character offsets against the original message, highlights vague language and missing details, generates prioritized clarification questions, builds linked deliverable checklists, and exports share-ready Markdown or PDF briefs.

## Features

- **AI requirement extraction:** Extracts structured requirements, vague terms, missing details, suggestions, and clarification questions through **Google Gemini** (`gemini`) or **Adaption Labs** (`adaption`).
- **Evidence verification:** Verifies exact and NFKD-normalized quotes against `source_text` with Unicode character offsets (`start_offset`, `end_offset`), downgrading unverifiable claims to `unclear` with `evidence_status: "unverified"`.
- **Classification & review workflow:** Groups items as `confirmed`, `unclear`, `missing`, or `suggested`, while tracking independent human review decisions (`pending`, `accepted`, `rejected`) and preserving original AI wording when descriptions are edited.
- **Clarification resolution:** Consolidates duplicate decision questions ordered `P1`–`P4`, tracks `open` / `resolved` / `skipped` state with answer history, and re-queues linked requirements for review when answers change.
- **Linked deliverables & exports:** Generates and updates deliverable checklists from approved scope and resolved clarifications, supports manual checklist items, and exports UTF-8 Markdown (`GET /api/analyses/{id}/export`) and A4 PDF briefs (`GET /api/analyses/{id}/export.pdf`, `POST /api/example/export.pdf`).
- **Interactive web workspace:** React + Vite workspace with an intake landing page, New Brief form, Workspace hub, Example brief (`VITE_DATA_MODE=mock` or API mode), Brief library search/rename/delete, and split-pane source highlighting.
- **API hardening:** Enforces input length limits, raw request body byte limits before JSON parsing, and per-IP rate limiting on analysis creation.

## Architecture

```text
React + Vite SPA (frontend/)
  ├── Landing / New Brief / Workspace Hub / Brief Library / Review Workspace
  ├── src/services/api.js          API adapter & browser-local demo mode (mock)
  └── src/utils/review.js          Evidence offset lookup, checklist & Markdown helpers
          │
          │ HTTP / JSON, text/markdown, application/pdf
          ▼
FastAPI Backend (backend/)
  ├── app/main.py                  App factory, CORS, request size middleware, lifespan DB setup
  ├── app/api/                     REST routes (/api/health, /api/ready, /api/analyse, /api/analyses, /api/items, /api/questions)
  ├── app/services/
  │     ├── gemini.py / adaption.py  Provider adapters behind a shared schema (GeminiExtraction)
  │     ├── extraction.py            Deterministic verification, deduplication, and classification
  │     ├── evidence.py / scope.py   Quote/offset indexing and exclusion/scope checks
  │     ├── vagueness.py / wording.py Subjective phrase detection and question consolidation
  │     ├── deliverables.py          Checklist generation and state preservation
  │     ├── project_document.py      Shared section assembly for exports
  │     ├── markdown.py / pdf.py     Markdown and A4 PDF rendering (with embedded grayscale logo)
  │     └── rate_limit.py            In-process sliding-window rate limiter
  ├── app/models/ & migrations.py  SQLAlchemy ORM models + additive startup schema upgrades
  └── app/database.py              SQLite (local default) & PostgreSQL (psycopg 3) engine setup
```

### Repository layout

```text
backend/
  app/              FastAPI application, models, schemas, services, and print assets
  tests/            Offline unit, integration, workflow, PDF, and browser server tests
  scripts/          Live provider evaluation runner (evaluate_providers.py)
  Procfile          Production process command for Render
  requirements.txt  Python dependencies
frontend/
  src/              React components, pages, hooks, API/storage services, and styles
  tests/            Playwright end-to-end tests (review.spec.js, api.spec.js)
  public/           Static favicon
docs/
  contract.md       API contract and status semantics
  providers.md      Gemini and Adaption provider configuration
  backend-review.md Security/operational review and production priorities
scripts/
  start-local.ps1   Windows local launcher for backend + frontend
start.cmd           Double-click Windows launcher calling scripts/start-local.ps1
```

## Installation

### Prerequisites

- **Python 3.14** (verified with the backend test suite)
- **Node.js & npm** (for the React + Vite frontend and Playwright tests)

### 1. Backend setup

From the repository root:

```powershell
cd backend
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

On macOS/Linux, use `python3.14 -m venv .venv`, `cp .env.example .env`, and `.venv/bin/python`.

Edit `backend/.env` to choose a provider and set credentials (never commit `.env`). Start the API server from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API docs: <http://127.0.0.1:8000/docs>
- Liveness: <http://127.0.0.1:8000/api/health>
- Database readiness: <http://127.0.0.1:8000/api/ready>

### 2. Frontend setup

From `frontend/`:

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open the local URL printed by Vite (typically <http://localhost:5173>).

### Windows quick start

After installing dependencies and configuring `backend/.env` and `frontend/.env.local`, double-click `start.cmd` (or run `scripts/start-local.ps1`), which starts Uvicorn on `127.0.0.1:8000`, waits for `/api/ready`, and launches Vite on `127.0.0.1:5187`.

## Environment variables

### Backend (`backend/.env`, see [`backend/.env.example`](backend/.env.example))

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./briefready.db` | Database URL (`sqlite:///` or `postgresql://` / `postgres://`) |
| `EXTRACTION_PROVIDER` | `gemini` | Active AI extraction provider (`gemini` or `adaption`) |
| `GEMINI_API_KEY` | *(unset)* | Google Gemini Developer API key (required when provider is `gemini`) |
| `GEMINI_MODEL` | `""` (`gemini-3.5-flash-lite` in `.env.example`) | Gemini model ID with available quota |
| `GEMINI_TIMEOUT_SECONDS` | `45` | Gemini request timeout in seconds |
| `ADAPTION_API_KEY` | *(unset)* | Adaption Labs API key (required when provider is `adaption`) |
| `ADAPTION_MODEL` | `deepseek-v4.1-flash-1017` | Adaption hosted model ID (see [`docs/providers.md`](docs/providers.md)) |
| `ADAPTION_TIMEOUT_SECONDS` | `45` | Adaption request timeout in seconds |
| `CORS_ORIGINS` | Localhost ports `5173`, `5187`, `3000` | JSON array or comma-separated list of allowed frontend origins |
| `MAX_CONVERSATION_LENGTH` | `100000` | Maximum `source_text` length in characters |
| `MAX_REQUEST_BYTES` | `1048576` | Maximum HTTP request body size in bytes before JSON parsing |
| `ANALYSIS_RATE_LIMIT` | `10` | Maximum analysis creation requests per client IP per window |
| `ANALYSIS_RATE_WINDOW_SECONDS` | `60` | Sliding rate-limit window duration in seconds |
| `RENDER` | `false` | Enables forwarded IP trust (`X-Forwarded-For`) behind Render proxy |
| `VERCEL` | `false` *(auto `1` on Vercel)* | Enables serverless `NullPool` for PostgreSQL and forwarded IP trust behind Vercel |

### Frontend (`frontend/.env.local`, see [`frontend/.env.example`](frontend/.env.example))

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_DATA_MODE` | `api` | `api` to use the FastAPI backend, or `mock` for browser-only demo mode |
| `VITE_API_BASE_URL` | `http://localhost:8000` | Base URL of the FastAPI backend |

## API summary

See [`docs/contract.md`](docs/contract.md) for request/response schemas, evidence offset semantics, and error codes.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Process liveness |
| `GET` | `/api/ready` | Database connectivity check (`503` if unavailable) |
| `POST` | `/api/analyse` | Extract, verify, and persist a new analysis (`POST /api/analyses` alias) |
| `GET` | `/api/analyses?limit=50&offset=0` | Paginated list of saved analyses |
| `GET` | `/api/analyses/{analysis_id}` | Retrieve full analysis, source text, and checklist |
| `PATCH` | `/api/analyses/{analysis_id}` | Update `project_name` and/or `checklist` |
| `DELETE` | `/api/analyses/{analysis_id}` | Delete an analysis and its child records |
| `PATCH` | `/api/items/{item_id}` | Edit requirement description or `user_status` |
| `PATCH` | `/api/questions/{question_id}` | Update question `user_status`, `answer`, or `resolution` |
| `POST` | `/api/analyses/{analysis_id}/deliverables` | Regenerate deliverable checklist from approved scope |
| `GET` | `/api/analyses/{analysis_id}/export` | Download the brief as UTF-8 Markdown |
| `GET` | `/api/analyses/{analysis_id}/export.pdf` | Download the brief as an A4 PDF |
| `POST` | `/api/example/export.pdf` | Render an unsaved `AnalysisResponse` payload as PDF |

## Verification

### Backend tests

From `backend/`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
```

- Verified: **331 passed, 3 skipped** using temporary SQLite databases and mocked provider HTTP transports (PostgreSQL migration tests in `tests/test_postgres_migrations.py` run when `DATABASE_URL` or `POSTGRES_STAGING_DATABASE_URL` points to PostgreSQL).
- Stage 3 evaluation dataset: `backend/tests/eval_briefs.json` contains 58 synthetic client briefs with 264 expected facts across extraction, classification, evidence, vague-language, revision, conflict, missing-gap, and prompt-injection checks.
- Optional live provider evaluation (requires live keys in `backend/.env` and incurs API usage):

```powershell
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --providers gemini adaption
```

### Frontend checks & E2E tests

From `frontend/`:

```powershell
npm run lint
npm run build
npm run test:e2e
```

- `npm run lint` (`oxlint`): 0 errors (5 pre-existing non-blocking warnings in `MosaicPromptTemplate.tsx`).
- `npm run build` (`vite build`): builds production bundle into `frontend/dist/`.
- `npm run test:e2e` (`playwright test`): **24 passed** across desktop, mobile, and API-mode projects covering the public site, authentication journeys, account navigation, responsive layouts, Scope Time Machine access, PDF export and real SQLite database persistence via `backend/tests/browser_server.py`. Requires Playwright Chromium (`npx playwright install chromium`) or `PLAYWRIGHT_CHANNEL=chrome`.

## Deployment instructions

### Vercel (two projects: FastAPI backend + Vite frontend + Neon PostgreSQL)

1. **Backend project**
   - **Root Directory:** `backend`
   - **Framework Preset:** `FastAPI` (detected from `requirements.txt` and `app/main.py`; Python pinned via [`backend/.python-version`](backend/.python-version); [`backend/vercel.json`](backend/vercel.json) sets `maxDuration: 60` and bundles `app/assets/**` for PDF exports)
   - **Environment Variables:** `DATABASE_URL` (Neon pooled URL with `?sslmode=require`), `EXTRACTION_PROVIDER` (`gemini` or `adaption`), matching `*_API_KEY` and `*_MODEL`, and `CORS_ORIGINS` (set to your deployed frontend Vercel URL once created).
2. **Frontend project**
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite` (`npm run build`, Output Directory: `dist`; [`frontend/vercel.json`](frontend/vercel.json) rewrites all routes to `/index.html` for SPA routing)
   - **Environment Variables:** `VITE_DATA_MODE=api` and `VITE_API_BASE_URL=https://<your-backend-project>.vercel.app`.
   - After deploying the frontend, add its exact `https://...` origin to `CORS_ORIGINS` on the backend project and redeploy the backend.

### Backend (Render)

1. Create a Web Service with **Root Directory** set to `backend`.
2. **Build Command:** `pip install -r requirements.txt`
3. **Start Command:** from [`backend/Procfile`](backend/Procfile):
   ```sh
   uvicorn app.main:app --host 0.0.0.0 --port $PORT
   ```
4. Configure environment variables:
   - `DATABASE_URL`: Managed PostgreSQL connection string (`postgres://` and `postgresql://` are automatically normalized to `postgresql+psycopg://`).
   - `EXTRACTION_PROVIDER`: `gemini` or `adaption`, plus the corresponding `*_API_KEY` and `*_MODEL`.
   - `CORS_ORIGINS`: JSON array containing the exact deployed frontend origin(s), e.g. `["https://your-frontend.example.com"]`.
   - `RENDER=true`: Enables reading client IP from `X-Forwarded-For` for rate limiting behind Render's proxy.

### Frontend (Static / Vite hosting)

1. Set **Root Directory** to `frontend`.
2. **Build Command:** `npm ci && npm run build`
3. **Publish / Output Directory:** `dist`
4. Set build-time environment variables:
   - `VITE_DATA_MODE=api`
   - `VITE_API_BASE_URL=https://your-backend.onrender.com`
5. Ensure single-page app route fallback (rewriting unknown paths to `index.html`) is enabled on your static host so deep links like `/analyses/{id}` and `/library` load cleanly.

## Actual limitations

- **No authentication or record ownership:** All CRUD and export endpoints operate on a shared collection. CORS does not restrict direct API callers. Add authentication, authorization, and per-user/team ownership checks before exposing private briefs in a shared production deployment (see [`docs/backend-review.md`](docs/backend-review.md)).
- **Startup additive migrations only:** `Base.metadata.create_all()` and `app/migrations.py` create missing tables and add new columns at startup (with a PostgreSQL advisory lock), but do not handle destructive schema edits or versioned rollbacks (e.g., Alembic). Back up databases before schema changes.
- **Process-local rate limiting:** `AnalysisRateLimiter` stores request timestamps in process memory; quotas reset on restart and are not shared across multiple server replicas or workers.
- **Synchronous extraction requests:** AI extraction runs inline inside `POST /api/analyse` HTTP requests (bounded by `GEMINI_TIMEOUT_SECONDS` / `ADAPTION_TIMEOUT_SECONDS`) rather than a durable background job queue.
- **Demo mode (`VITE_DATA_MODE=mock`) limitations:** Browser demo mode stores briefs and review state in `localStorage` and leaves custom user messages as unanalysed drafts; full AI extraction requires the backend API.
- **Verification scope:** All automated backend tests run offline with SQLite and mocked Gemini/Adaption HTTP transports; live provider API availability/quotas, live PostgreSQL connectivity, and multi-worker concurrency were not verified in this environment.

## Accounts and the judges' demo

Start the local app with `start.cmd`. Select **Sign in / Demo** or open `/login`. Personal users register once with their email and a password of at least 12 characters. Judges select **Fill Demo Credentials**, then **Sign in** to open their own editable brief. Each demo sign-in creates a fresh workspace. Logout removes its sample projects. Expired workspaces are collected on the next successful sign-in.

Configure `DEMO_EMAIL` and a dedicated `DEMO_PASSWORD` on the backend. The login page displays these public demo credentials, which grant access to an isolated judge session. Use a password reserved for this demo. Set `SESSION_SECONDS` to adjust the eight-hour session lifetime. Configure `GUIDE_API_KEY` and `GUIDE_MODEL` to enable model-generated answers in the mascot. Without them it answers by retrieving matching facts from the open project.

Startup adds ownership and account storage. Existing projects with no recorded owner remain in the database and are hidden from all accounts. An operator must verify ownership before assigning these records. Use a separate staging database for migration verification. PostgreSQL tests require an explicitly supplied `POSTGRES_STAGING_DATABASE_URL`. The in-process sign-in throttle applies per application worker.
