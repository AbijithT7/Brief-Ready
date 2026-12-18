# BriefReady — Current System Architecture Report

**Document Type:** Independent Architectural Inspection & Technical Baseline  
**Repository:** `Brief-Ready`  
**Inspection Date:** 2026-12-18  
**Scope:** Read-only inspection of actual frontend, backend, database, AI pipeline, tests, and deployment configuration. No application code, configuration, or database state was modified.

---

## 1. Project Overview

### What BriefReady Does
BriefReady converts unstructured client communications (emails, chat transcripts, project notes) into structured, evidence-linked project briefs. It extracts requirements and gaps using an LLM provider, verifies verbatim evidence quotes and Unicode character offsets against the original message, flags subjective/vague terminology, generates prioritized clarification questions (`P1`–`P4`), builds an editable deliverable checklist, exports Markdown and A4 PDF Business Requirements Documents (BRDs), and supports versioned scope change tracking on the backend and partially in the frontend.

### Main Purpose and Target Users
- **Target users:** Freelancers, agencies, product managers, and technical leads turning informal client messages into sign-off-ready scope documents, plus an isolated judge/evaluator demo persona (`DEMO_EMAIL` / `DEMO_PASSWORD`).
- **Core value proposition:** Every confirmed or unclear extracted requirement is deterministically anchored to exact character spans in the client's original text (`source_text[start_offset:end_offset] == evidence_quote`), preventing hallucinated scope or silent AI edits from masquerading as client commitments.

### Current Implemented Capabilities (Verified Against Code)
- **Account & Session Management (`backend/app/api/auth.py`, `frontend/src/auth/AuthContext.jsx`):** Email/password registration (`>= 12` char password), login, bearer session persistence, isolated ephemeral demo sessions seeded with 2 sample projects (`NOIR e-commerce`, `Northline studio`), and per-owner project isolation. *(Note: `README.md` lines 228–236 still erroneously state under "Actual limitations" that there is "No authentication or record ownership", contradicting lines 237–243 and the actual codebase.)*
- **AI Requirement Extraction & Deterministic Verification (`backend/app/services/providers.py`, `gemini.py`, `adaption.py`, `extraction.py`, `evidence.py`, `scope.py`, `vagueness.py`):** Dual-provider extraction (Google Gemini and Adaption Labs) with strict schema validation, Unicode NFKD evidence verification, directive/prompt-injection filtering, revision/contradiction resolution, vague-term detection, and estimate/dependency gap recovery.
- **Human Review Workspace (`frontend/src/pages/Workspace.jsx`):** Split-pane source text highlighting (`SourcePanel.jsx`), requirement review (`pending`/`accepted`/`rejected`) and inline wording edits that preserve `original_description` (`RequirementsPanel.jsx`), vague-term inspection (`VagueTermsPanel.jsx`), structured clarification resolution with ambiguity rejection and answer history (`QuestionsPanel.jsx`), and deliverable checklist management (`DeliverablesPanel.jsx`).
- **Document Exports (`backend/app/services/markdown.py`, `pdf.py`, `pdf_font.py`, `project_document.py`):** UTF-8 Markdown export and custom zero-dependency A4 PDF 1.4 generation with embedded `DejaVuSans` TrueType `/ToUnicode` fonts, grayscale pixel logo, and `ActualText` spans.
- **Product Guide Mascot (`frontend/src/components/GuideMascot.jsx`, `backend/app/services/guide.py`):** Guided UI tour, contextual hints, and brief Q&A via `POST /api/analyses/{analysis_id}/assistant` (uses Gemini if `GUIDE_API_KEY`/`GUIDE_MODEL` are configured; otherwise falls back to keyword overlap).
- **Round 3 — Scope Time Machine (`backend/app/api/scope_history.py`, `services/scope_history.py`, `scope_comparison.py`, `frontend/src/components/ScopeTimeMachine.jsx`):** Implemented on backend and exposed via a modal dialog in `Workspace.jsx` (baseline publishing, new message submission, approval/rejection with optimistic version locking). *Partial frontend gap: UI omits impact analysis, historical version inspection, and original source quote display.*
- **Round 3 — Misunderstanding Simulator (`backend/app/api/simulation.py`, `services/simulation.py`, `models/simulation.py`, `schemas/simulation.py`):** **Backend implemented; Frontend NOT implemented.** Zero UI components or `api.js` client bindings exist.
- **Round 3 — Definition of Done Engine:** **Not implemented.** No backend routes, services, models, or frontend components exist.

### Overall Application Architecture
```text
┌──────────────────────────────────────────────────────────────────────────┐
│ React 19 + Vite 8 SPA (frontend/)                                        │
│  ├─ Landing (MosaicPromptTemplate.tsx + WebGL sky + GSAP)                │
│  ├─ Auth (/login, AuthContext, ProtectedRoute, localStorage+sessionStore)│
│  ├─ Hub & Library (/workspace, /library, /new, /account)                 │
│  ├─ Review Workspace (/analyses/:id, /example)                           │
│  │    ├─ SourcePanel, RequirementsPanel, VagueTermsPanel, QuestionsPanel │
│  │    ├─ DeliverablesPanel, ExportDialog, ScopeTimeMachine (dialog)      │
│  │    └─ GuideMascot (floating widget)                                   │
│  └─ src/services/api.js (HTTP JSON / Markdown / PDF + localStorage mock) │
└───────────────────────────────────┬──────────────────────────────────────┘
                                    │ HTTPS / REST + Bearer Token
                                    ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ FastAPI Backend (backend/app/main.py)                                    │
│  ├─ Middleware: private_responses (Cache-Control) -> CORS -> Body Limit  │
│  ├─ Public Routes: /api/health, /api/ready, /api/auth/*                  │
│  ├─ Authorized Routes (Depends(auth.authorize)):                         │
│  │    ├─ /api/analyse, /api/analyses*, /api/items/*, /api/questions/*    │
│  │    ├─ /api/analyses/{id}/scope/*       (Scope Time Machine)           │
│  │    └─ /api/analyses/{id}/simulations/* (Misunderstanding Simulator)   │
│  ├─ Services: providers -> gemini / adaption -> extraction + evidence    │
│  │            deliverables, project_document, markdown, pdf, guide       │
│  └─ Rate Limiter: in-process sliding window (AnalysisRateLimiter)        │
└───────────────────────────────────┬──────────────────────────────────────┘
                                    │ SQLAlchemy 2.0 ORM / Core
                                    ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Database (SQLite local default / PostgreSQL via psycopg 3 on Neon)       │
│  ├─ accounts, login_sessions                                             │
│  ├─ analyses, extracted_items, vague_terms, clarification_questions      │
│  └─ scope_versions, scope_submissions, ambiguity_simulations             │
└──────────────────────────────────────────────────────────────────────────┘
```

### Frontend and Backend Technologies
- **Frontend (`frontend/package.json`):** React `^19.3.1`, React DOM `^19.3.1`, React Router DOM `^7.18.1`, Vite `^8.4.0`, `@vitejs/plugin-react` `^6.3.0`, Tailwind CSS `^4.3.2` (`@tailwindcss/vite`), GSAP `^3.15.1`, `lucide-react` `^1.17.0`, `@fontsource-variable/dm-sans` `^5.3.1`, `@fontsource/instrument-serif` `^5.3.1`, `oxlint` `^1.94.0`, `@playwright/test` `^1.66.0`.
- **Backend (`backend/requirements.txt`, `backend/.python-version`):** Python `3.14`, FastAPI `0.167.0`, Pydantic `2.14.4`, `pydantic-settings` `2.16.4`, SQLAlchemy `2.0.59`, `psycopg[binary]` `>=3.2,<4`, Uvicorn `0.56.0`, `google-genai` `3.9.0`, `httpx2` `2.18.1`, `adaption` `0.21.0`, `pytest` `9.2.0`.

### Project Directory Structure
```text
Brief-Ready/
├── README.md, start.cmd, .gitignore
├── scripts/
│   └── start-local.ps1          # Starts Uvicorn (:8000) + Vite (:5187) locally
├── docs/
│   ├── backend-review.md        # Prior production-readiness notes (pre-Stage 2)
│   ├── contract.md              # API contract & semantics
│   ├── providers.md             # Gemini & Adaption configuration guide
│   └── stage3-evaluation.md     # Stage 3 benchmark findings & measured scores
├── backend/
│   ├── .env.example, .python-version, .vercelignore, Procfile, vercel.json, requirements.txt
│   ├── app/
│   │   ├── config.py, database.py, enums.py, main.py, middleware.py, migrations.py
│   │   ├── api/                 # analyses.py, auth.py, errors.py, health.py, scope_history.py, simulation.py
│   │   ├── assets/              # DejaVuSans.ttf, DejaVuSans-Bold.ttf, briefready-logo.gray.zlib
│   │   ├── models/              # base.py, analysis.py, scope_history.py, simulation.py
│   │   ├── schemas/             # analysis.py, extraction.py, health.py, scope_history.py, simulation.py
│   │   └── services/            # 20 service modules (AI, verification, scope, simulation, PDF, etc.)
│   ├── scripts/evaluate_providers.py
│   └── tests/                   # 23 pytest modules, browser_server.py, eval_briefs.json, stage3_briefs.json
└── frontend/
    ├── .env.example, .oxlintrc.json, index.html, package.json, playwright.config.js, vercel.json, vite.config.js
    ├── public/favicon.svg
    ├── src/
    │   ├── App.jsx, App.css, index.css, main.jsx
    │   ├── auth/                # AuthContext.jsx, ProtectedRoute.jsx
    │   ├── components/          # 16 UI components (incl. MosaicPromptTemplate.tsx, ScopeTimeMachine.jsx)
    │   ├── data/example.js      # Hardcoded Forma Studio website example fixture
    │   ├── hooks/useResource.js
    │   ├── pages/               # Landing, Login, NewBrief, WorkspaceHub, Library, Workspace, AccountSettings
    │   ├── services/            # api.js, session.js, storage.js
    │   └── utils/               # id.js, pixelFont.js, review.js
    └── tests/                   # api.spec.js, review.spec.js
```

---

## 2. Frontend Architecture

### Framework, Libraries, and Build Tooling
- React 19 SPA bundled by Vite 8 (`frontend/vite.config.js`) with `@vitejs/plugin-react` and `@tailwindcss/vite`.
- Mixed JS/JSX and a single TypeScript file (`frontend/src/components/MosaicPromptTemplate.tsx`) without a `tsconfig.json` or `tsc` type-checking step in `package.json`.

### Routing Architecture (`frontend/src/App.jsx`)
Uses `react-router-dom` `BrowserRouter`:
- `/login` → `Login.jsx` (standalone full-page shell without `Layout`)
- Inside `<Layout />`:
  - `/` → `Landing.jsx` (public)
  - `/new` → `ProtectedRoute` → `NewBrief.jsx`
  - `/workspace` → `ProtectedRoute` → `WorkspaceHub.jsx`
  - `/account` → `ProtectedRoute` → `AccountSettings.jsx`
  - `/example` and `/analyses/8011cd70-64e1-4300-8000-000000000001` → `Workspace` (`forcedId={EXAMPLE_ID}`, public)
  - `/analyses/:analysisId` → `ProtectedRoute` → `Workspace.jsx`
  - `/library` → `Library.jsx` (renders `PublicLibrary` when unauthenticated in API mode, or `SavedLibrary` when authenticated or in mock mode)
  - `*` → `EmptyState` ("Page not found")

### Main Pages and Components
- **Pages (`frontend/src/pages/`):**
  - `Landing.jsx`: Wraps `MosaicPromptTemplate.tsx` for hero intake, WebGL shader backdrop, GSAP scroll choreography, output cards, and 3-step workflow section.
  - `Login.jsx`: Email/password login and registration toggle, fetches `GET /api/auth/demo` on mount to render and auto-fill demo credentials, supports `?next=` redirect via `safeDestination()`.
  - `WorkspaceHub.jsx`: Authenticated dashboard showing greeting, saved/reviewed counts, demo account notice, and recent project cards sorted by `updated_at`/`created_at`.
  - `NewBrief.jsx`: Renders `BriefComposer.jsx` (or a demo-restriction panel if `isDemo`).
  - `Library.jsx`: Search by project name, sort (`updated`, `created`, `name`), inline project rename (`PATCH /api/analyses/{id}`), single and bulk delete (`DELETE /api/analyses/{id}`), or public example CTA when signed out.
  - `Workspace.jsx`: Core review view (`Requirements`, `Vague terms`, `Questions`, `Deliverables` tabs via `?view=` query param), sticky `SourcePanel`, `ExportDialog`, and `ScopeTimeMachine` modal.
  - `AccountSettings.jsx`: Displays email, account type (`Personal`/`Demo`), session description, and Sign Out button.
- **Components (`frontend/src/components/`):** `Layout`, `AccountMenu`, `BrandLogo`, `BriefComposer`, `MosaicPromptTemplate`, `PixelHeading`, `SourcePanel`, `RequirementsPanel`, `ReviewControls`, `VagueTermsPanel`, `QuestionsPanel`, `DeliverablesPanel`, `ExportDialog`, `ScopeTimeMachine`, `GuideMascot`, `States`.

### Navigation Structure
- **Landing page (`/`):** `Layout.jsx` lines 20–21 bypasses the shared header/footer (`if (pathname === '/') return <Outlet />`) so `MosaicPromptTemplate.tsx` renders its own sticky glass header (`Outputs`, `How it works`, `Brief Library`, `Sign in`, `AccountMenu`, `Start a brief`, mobile sheet).
- **App shell (`Layout.jsx`):** Sticky `.topbar` with `BrandLogo`, `NavLink` items (`New brief`, `Workspace`, `Example brief`, `Brief library`, plus `Sign in` if signed out), `AccountMenu`, mobile hamburger toggle (`.nav-toggle`), footer links, and floating `GuideMascot`.

### Authentication State Management (`frontend/src/auth/AuthContext.jsx`, `frontend/src/services/session.js`)
- On mount, `AuthProvider` calls `restore()`: checks `getStoredToken()` (`localStorage` fallback `sessionStorage` under `briefready.session`). If present, calls `GET /api/auth/me`.
- On `401`/`403`, clears auth and sets `status: 'anonymous'`. On network/5xx errors, falls back to cached `getStoredUser()` so transient offline periods do not log the user out (`AuthContext.jsx` lines 33–38).
- `apiFetch()` (`api.js` lines 16–24) injects `Authorization: Bearer <token>` and listens for `401` on non-`/api/auth/*` endpoints, dispatching a window custom event `briefready:unauthorized` (`AUTH_UNAUTHORIZED`) which `AuthContext` handles by clearing local session state.
- `ProtectedRoute.jsx` bypasses auth entirely when `mockMode` is `true`, shows a spinner while `status === 'loading'`, and redirects to `/login?next=<encoded path>` when unauthenticated.

### API Communication & State Management
- `frontend/src/services/api.js` is the single data adapter supporting both API mode (`VITE_DATA_MODE=api`) and browser-local mock mode (`VITE_DATA_MODE=mock`).
- Uses `AbortController` via `useResource(load)` (`frontend/src/hooks/useResource.js`) for GET fetches with loading/error/retry state.
- In-memory handoff: `createAnalysis` caches `submittedAnalysis` in a module variable (`api.js` line 14) so navigating from `/` or `/new` to `/analyses/:id` skips an immediate redundant `GET /api/analyses/:id`.
- `Workspace.jsx` holds `analysis` and `notes` in local component state, using a `saving` ref (`useRef(false)`) to serialize `save()`, `changeNotes()`, and `generate()` mutations sequentially. Every `save()` triggers `updateRecord()` followed by a full `getAnalysis(id)` refetch (`Workspace.jsx` lines 99–101).
- `App.jsx` holds lifted `draft` state (`{ project_name, source_text, project_type }`) for `NewBrief` / `BriefComposer`.

### Styling System, Design Components, and Responsive Implementation
- Global dark theme CSS variables in `frontend/src/index.css` (`--bg: #101113`, `--surface: #16171a`, `--ink: #f3f4f6`) and `@fontsource-variable/dm-sans`.
- `frontend/src/App.css` (2,257 lines) implements the entire app layout, panels, cards, dialogs, and responsive breakpoints at `960px`, `760px`, `575px`, and `420px`.
- Mobile adaptations (`<= 760px`): `.workspace-grid` collapses from 2 columns (`0.84fr 1.24fr`) to 1 column; `SourcePanel` switches to collapsible preview (`data-expanded="false"`); `.main-nav` converts into a toggleable drawer; `.account-dropdown` becomes fixed full-width (`left: 12px; right: 12px`).
- `PixelHeading.jsx` renders custom SVG pixel grids for ASCII strings `<= 36` characters and falls back to `.readable-heading` text for longer or non-ASCII headings.

### Error Handling, Loading States, and Testing Setup
- Reusable `Loading`, `ErrorMessage` (with `retry` callback), and `EmptyState` in `frontend/src/components/States.jsx`.
- `Login.jsx` maps HTTP status codes (`429`, `409`, `422`, `401`) to sanitized user-facing messages (`authError()`).
- **Linting:** `oxlint` configured in `frontend/.oxlintrc.json` with `react` and `oxc` plugins.
- **E2E Testing (`frontend/playwright.config.js`):** 3 Playwright projects (`desktop` 1440×900 mock mode, `mobile` Pixel 7 mock mode, `api` real backend + mocked/proxied routes via `backend/tests/browser_server.py` on port `8018` and Vite on `5185`/`5186`).

### Identified Frontend Issues & Technical Debt
1. **Duplicate Components & Code Duplication:**
   - `MosaicPromptTemplate.tsx` (lines 161–260) and `frontend/src/utils/pixelFont.js` (lines 3–101) contain an identical copy of the `GLYPHS` bitmap map and `layoutPixels()` function.
   - `MosaicPromptTemplate.tsx` (lines 489–502) defines an SVG `BriefMark` duplicate alongside `BrandLogo.jsx`'s exported `BriefMark`.
   - `frontend/src/utils/review.js` duplicates backend business logic (`isAmbiguousAnswer`, `generateLocalDeliverables`, `splitCompound`, `categoriseDeliverable`, `isExclusionItem`) with divergent behavior (e.g., frontend `isAmbiguousAnswer` lacks backend's `acknowledgement`, `asks_quantity`, and `named_choice` checks; frontend `formatAction` prepends `"Implement "`/`"Configure "` while backend `deliverables.py` strips them).
   - `WorkspaceHub.jsx` (lines 10–27, 81–91) and `Library.jsx` (lines 11, 169–177) duplicate `formatDate` and review-status label computation.
2. **Poor Architectural Patterns:**
   - **Static `mockMode` constant (`frontend/src/services/api.js:7`):** `export const mockMode = import.meta.env.VITE_DATA_MODE === 'mock' && !getStoredToken()` is evaluated once at module load. Signing in/out within an active SPA session when `VITE_DATA_MODE=mock` does not update `mockMode` until a hard browser refresh.
   - **Cosmetic / silently discarded form inputs:** `MosaicPromptTemplate.tsx` collects `platform` (project type), `model` (`Quick scan`/`Standard`/`Thorough`), and `files` (up to 4 file names via `<input type="file">`), and `BriefComposer.jsx` collects `project_type`. Neither `Landing.jsx` (`analyse({ prompt, projectName })`), `BriefComposer.jsx`, nor `api.js` (`createAnalysis({ project_name, source_text })`) sends `platform`, `project_type`, `model`, or `files` to the backend. Selected files and analysis depth have zero effect.
   - **Broken draft handoff on unauthenticated landing submit (`App.jsx:25`, `Landing.jsx:11,41-43`):** `App.jsx` passes `draft` and `setDraft` to `<Landing>`, but `Landing.jsx` takes no props. If an unauthenticated visitor types a brief on `/` and clicks submit, `POST /api/analyse` returns `401`, redirecting to `/login?next=%2Fnew` and **losing their typed message and project name**.
   - **Broken unauthenticated example PDF export (`App.jsx:29-30`, `api.js:244-250`, `main.py:55`):** `/example` is a public route, but `ExportDialog` invokes `downloadPdf` -> `POST /api/example/export.pdf`, which sits behind `Depends(auth.authorize)` on `analyses.router`. Unauthenticated visitors clicking "Download PDF" on the example brief hit a `401`.
   - **`GuideMascot` state reset & fragile ID parsing (`Layout.jsx:83`, `GuideMascot.jsx:29`):** `<GuideMascot key={pathname} />` remounts on route navigation, discarding assistant conversation state; `pathname.split('/')[2]` assumes a fixed URL segment index.
   - **Render-time `setState` (`QuestionsPanel.jsx:20-23`):** Synchronizes `answer` state during render (`if ((q.answer || '') !== prevAnswer)`).
3. **Performance Bottlenecks:**
   - **Full refetch on every item/question patch (`Workspace.jsx:99-101`):** Every accept/reject/edit triggers `PATCH` + full `GET /api/analyses/{id}`.
   - **Sequential bulk deletion (`Library.jsx:113-119`):** `deleteMany` awaits `DELETE` requests serially in a `for` loop.
   - **Unbounded list pagination loop (`api.js:99-105`):** `listAnalyses` eagerly fetches all 100-item pages in a `for` loop until exhausted instead of paginating in UI.
   - **Heavy landing-page runtime (`MosaicPromptTemplate.tsx`):** Runs a continuous `requestAnimationFrame` WebGL shader loop plus GSAP ScrollTrigger timelines and per-pixel `<rect>` repelling on mouse move (hundreds of SVG DOM nodes animated by GSAP).
   - **Inline `<style>{MPT_CSS}</style>` injection (`MosaicPromptTemplate.tsx:1285`):** Re-parses ~250 lines of minified CSS on every mount of Landing.
4. **Unnecessary Dependencies & Dead Code:**
   - `@tailwindcss/vite` & `tailwindcss`: Imported in `index.css`, yet only a handful of utility classes (`flex-1 min-w-0`, `flex gap-2`) appear in JSX while 2,257 lines of custom CSS live in `App.css`.
   - `@fontsource/instrument-serif`: Imported in `index.css:3` solely for `.intake-hero .hero-copy em` (`App.css:1797`), which is dead CSS from an earlier landing page (lines 1791–1844).
   - Unused pricing-template code in `MosaicPromptTemplate.tsx` (`currency`, `yearlyDiscount`, `yearlyPrice`, `money`, `priceRefs`, `firstCycle`).
5. **UI Inconsistencies:**
   - **Split design language:** `/` uses glassmorphic rounded cards (`26px` radius), WebGL sky, and `Enter` to submit; the rest of the app uses flat dark panels (`8px` radius), grid backdrop, and `Ctrl+Enter` to submit in `BriefComposer.jsx`.
   - **Inconsistent `Select all` vs `Delete all` (`Library.jsx:151-155`):** `Select all shown` selects filtered `rows`, whereas `Delete all` selects all `(data || [])` briefs—even ones hidden by the current search filter.
   - **`ScopeTimeMachine.jsx` truncation:** Shows only `latest.requirements.slice(0, 6)` and `submissions.slice(0, 5)` with no expand/pagination controls.
6. **Accessibility Problems:**
   - `PixelHeading.jsx:40-49`: Single-line headings use `<span className="pixel-heading" aria-label={text}><svg aria-hidden="true">...` without `role="img"` (screen readers may ignore `aria-label` on a generic `<span>`, unlike the `lines` branch which properly uses `.sr-only`).
   - `QuestionsPanel.jsx:98-107`: Uses array index `key={i}` on clarification history items.
   - `MosaicPromptTemplate.tsx:1578`: Error message uses `role="alert"` below composer, while `QuestionsPanel` uses `role="status"` without `aria-live` consistency across all toast/inline notices.
7. **Missing Functionality:**
   - **Misunderstanding Simulator UI:** Completely absent from frontend despite full backend API implementation.
   - **Definition of Done Engine:** Completely absent.
   - **Scope Time Machine UI gaps:** Does not render `change.impacts` (`confirmed` / `ai_suggested`), `change.original_source_quote`, or allow inspecting individual historical `ScopeVersion` snapshots (`GET /versions/{version}` is unused).

---

## 3. Backend Architecture

### Backend Framework & Application Structure
- **Framework:** FastAPI (`0.167.0`) with Pydantic v2 (`2.14.4`) and `pydantic-settings` (`2.16.4`), served via Uvicorn (`0.56.0`).
- **Entrypoint (`backend/app/main.py`):** `create_app(settings=None)` builds the `FastAPI` instance with an async `lifespan` context manager that initializes the SQLAlchemy `Engine`, runs `migrate(engine, initialize=True)`, binds `app.state.engine`, and disposes the engine on shutdown.
- **State on `app.state` (`main.py:31-34, 52-53`):**
  - `settings`: `Settings` instance
  - `analysis_rate_limiter`: `AnalysisRateLimiter(settings.analysis_rate_limit, settings.analysis_rate_window_seconds)` (default 10 req / 60s)
  - `guide_rate_limiter`: `AnalysisRateLimiter(20, 60)` (hardcoded 20 req / 60s)
  - `auth_limiter`: `AnalysisRateLimiter(30, 60)` (hardcoded 30 req / 60s)

### API Route Organisation (`backend/app/api/`)
- `health.py`: `/api/health`, `/api/ready` (public)
- `auth.py`: `/api/auth/register`, `/api/auth/login`, `/api/auth/demo` (`GET`/`POST`), `/api/auth/me`, `/api/auth/logout`
- `analyses.py` (mounted with `dependencies=[Depends(auth.authorize)]`): `/api/analyse`, `/api/analyses`, `/api/analyses/{analysis_id}`, `/api/items/{item_id}`, `/api/questions/{question_id}`, `/api/analyses/{analysis_id}/deliverables`, `/api/analyses/{analysis_id}/export`, `/api/analyses/{analysis_id}/export.pdf`, `/api/example/export.pdf`, `/api/analyses/{analysis_id}/assistant`
- `scope_history.py` (mounted with `dependencies=[Depends(auth.authorize)]`): `/api/analyses/{analysis_id}/scope/*`
- `simulation.py` (mounted with `dependencies=[Depends(auth.authorize)]`): `/api/analyses/{analysis_id}/simulations/*`

### Service Layer (`backend/app/services/`)
- **Extraction & AI:** `providers.py` (dispatch, retries, fallback, timeout budget), `gemini.py`, `adaption.py`, `prompts.py`, `extraction.py` (1,628 lines of deterministic verification, splitting, conflict/revision resolution), `evidence.py`, `scope.py`, `vagueness.py`.
- **CRUD & Domain Logic:** `analyses.py` (project/item/question CRUD, answer ambiguity validation, `lock_project`), `deliverables.py` (checklist synthesis & dismissal preservation), `wording.py` (editorial normalization & question consolidation), `demo.py` (seeds 2 demo projects), `guide.py` (mascot Q&A).
- **Exports:** `project_document.py` (`build_brd` 9-section assembly), `markdown.py`, `pdf.py` (pure-Python PDF 1.4 writer), `pdf_font.py` (TrueType parser & `/ToUnicode` CMap embedder).
- **Round 3:** `scope_history.py`, `scope_comparison.py`, `simulation.py`.
- **Hardening:** `rate_limit.py` (thread-safe sliding-window deque limiter + Render/Vercel `X-Forwarded-For` IP extraction).

### Database Access Layer (`backend/app/database.py`)
- `_normalize_database_url()` rewrites `postgres://` and `postgresql://` to `postgresql+psycopg://`.
- `create_database_engine()`:
  - **SQLite:** sets `check_same_thread=False`, uses `StaticPool` for `:memory:`, and attaches a `connect` listener running `PRAGMA foreign_keys=ON`.
  - **PostgreSQL:** sets `pool_pre_ping=True`, and uses `NullPool` when `os.environ.get("VERCEL")` is truthy.
- `get_session(request)` yields `Session(request.app.state.engine, expire_on_commit=False)`.
- **Explicit transaction boundaries:** Write services use `with session.begin():` and call `session.rollback()` prior to long external AI calls (`analyses.create_analysis`, `scope_history.submit`, `simulation.generate`) to close SQLAlchemy 2.0's implicit `autobegin` read transaction before waiting on network I/O. *(Exception: `POST /api/analyses/{id}/assistant` calls `guide.answer()` without `session.rollback()` first.)*

### Models and Schemas
- **ORM Models:** Split unexpectedly across `backend/app/models/` (`Analysis`, `ExtractedItem`, `VagueTerm`, `ClarificationQuestion`, `ScopeVersion`, `ScopeSubmission`, `AmbiguitySimulation`) **and** `backend/app/api/auth.py` (`Account`, `LoginSession`).
- **Pydantic Schemas (`backend/app/schemas/`):**
  - `analysis.py`: Strict `extra="forbid"` request models (`AnalysisRequest`, `ItemUpdate`, `QuestionUpdate`, `DeliverablesGenerateRequest`), `ProjectUpdate` (does not set `extra="forbid"`), and `ORMResponse` outputs (`AnalysisResponse`, `AnalysisDetail`).
  - `extraction.py`: Private AI schemas (`DraftRecord` with `extra="forbid", strict=True`, `GeminiExtraction`, `ScopeExtraction`).
  - `scope_history.py` & `simulation.py`: Request/response contracts for Round 3 features.

### Authentication, Authorization, and Middleware
- **Auth (`auth.py`):** Bearer tokens (`secrets.token_urlsafe(32)`) stored as SHA-256 digests in `login_sessions`. `authorize()` validates bearer token, enforces session expiration (`expires <= time.time()`), checks path parameters (`analysis_id`, `item_id`, `question_id`) against `Analysis.owner`, sets `db.info["owner"]` and `db.info["demo"]`, and calls `db.rollback()`.
- **Middleware (`main.py:37-49`, `middleware.py`):** Wrapped in LIFO order:
  1. `private_responses` (outermost): adds `Cache-Control: no-store` if `Authorization` header is present or path starts with `/api/auth/`.
  2. `CORSMiddleware`: `allow_origins=settings.cors_origins`, `allow_methods=["*"]`, `allow_headers=["*"]` (`allow_credentials=False`).
  3. `RequestSizeLimitMiddleware` (innermost ASGI wrapper): checks `Content-Length` and buffers incoming ASGI body chunks up to `max_request_bytes` (default `1,048,576` bytes) before JSON parsing, returning `413` if exceeded.

### Error Handling, Background Processing, and Logging
- **Error handlers (`api/errors.py`):**
  - `validation_error`: flattens first Pydantic `RequestValidationError` into `{"detail": "<loc>: <msg>"}` (`422`).
  - `internal_error`: logs exception class name, HTTP method, route path, and `filename:lineno in name` stack frames—intentionally omitting exception messages, bound SQL parameters, request bodies, and query strings—and returns `{"detail": "Internal server error."}` (`500`).
- **Background processing:** **None.** All AI calls, PDF rendering, and demo cleanup (`issue()` deletes expired demo sessions/projects inline during `register`/`login`/`demo`) run synchronously inside HTTP request handlers.
- **Logging & monitoring:** Standard `logging.getLogger(__name__)` in `errors.py` only. No structured request logging, correlation IDs, latency metrics, or AI token/cost telemetry exist in the runtime API.

### Request Lifecycle Walkthrough (Frontend → Backend → Frontend)
1. User submits form in `BriefComposer.jsx` (or `MosaicPromptTemplate.tsx`) → `api.js:createAnalysis()` sends `POST /api/analyse` with `Authorization: Bearer <token>` and `{ project_name, source_text }`.
2. `private_responses` → `CORSMiddleware` → `RequestSizeLimitMiddleware` (enforces `<= 1 MiB` raw body) → FastAPI parses `AnalysisRequest`.
3. `auth.authorize` looks up SHA-256 of bearer token in `login_sessions`, verifies expiry, sets `session.info["owner"]` & `session.info["demo"]`, rolls back read txn.
4. `analyses.py:create_analysis` rejects demo sessions (`403`), calls `validate_conversation()`, checks `AnalysisRateLimiter` by client IP (`429` if exceeded), and calls `services.analyses.create_analysis()`.
5. Service computes `request_key = sha256(owner + project_name + source_text)`. If an existing analysis matches, returns it without calling the LLM. Otherwise calls `session.rollback()`, invokes `providers.extract_requirements()`, runs `extraction.build_analysis()`, generates initial `checklist`, and commits `Analysis` + child rows atomically in `with session.begin():`.
6. FastAPI serializes `AnalysisResponse` (without `source_text`), frontend caches `submittedAnalysis` in memory, navigates to `/analyses/{analysis_id}`, and renders `Workspace.jsx`.

---

## 4. Database Architecture

### Schema and Tables
All 9 tables observed in `backend/app/models/`, `backend/app/api/auth.py`, and `backend/briefready.db`:

| Table | Primary Key | Foreign Keys & Cascades | Purpose |
| --- | --- | --- | --- |
| `accounts` | `email` (`VARCHAR`) | None (`owner` is `UNIQUE`) | Registered user credentials (`salt`, PBKDF2 `digest`, `owner` UUID string) |
| `login_sessions` | `digest` (`VARCHAR`) | None | Active bearer sessions (SHA-256 token `digest`, `owner`, `expires` epoch int, `demo` bool) |
| `analyses` | `analysis_id` (`UUID`) | None | Project root (`owner`, `request_key` unique, `project_name`, `source_text`, `checklist` JSON, `dismissed_deliverables` JSON, `checklist_initialized` bool, ISO timestamps) |
| `extracted_items` | `id` (`UUID`) | `analysis_id` → `analyses.analysis_id` (`ON DELETE CASCADE`) | Extracted/inferred requirements (`category`, `original_description`, `edited_description`, `status`, `evidence_quote`, `start_offset`, `end_offset`, `user_status`, `revision_context` JSON) |
| `vague_terms` | `id` (`UUID`) | `analysis_id` → `analyses.analysis_id` (`ON DELETE CASCADE`) | Subjective terms (`term`, `context`, `question`, `start_offset`, `end_offset`, `reason`, `clarification_id`) |
| `clarification_questions` | `id` (`UUID`) | `analysis_id` → `analyses` (`ON DELETE CASCADE`), `related_item_id` → `extracted_items.id` (`ON DELETE SET NULL`) | Prioritized questions (`question`, `answer`, `resolution`, `history` JSON, `priority`, `user_status`) |
| `scope_versions` | `(analysis_id, version)` | `analysis_id` → `analyses.analysis_id` (`ON DELETE CASCADE`) | Immutable approved scope snapshots (`requirements` JSON, `approved_at`, `approved_by`) |
| `scope_submissions` | `id` (`UUID`) | `analysis_id` → `analyses.analysis_id` (`ON DELETE CASCADE`) | Submitted scope updates & proposals (`base_version`, `review_version`, `source_text`, `source_digest`, `changes` JSON); `UniqueConstraint(analysis_id, base_version, source_digest)` |
| `ambiguity_simulations` | `question_id` (`UUID`) | `question_id` → `clarification_questions.id` (`ON DELETE CASCADE`) | Misunderstanding Simulator state (`context` JSON, `interpretations` JSON, `status`, `selected_interpretation_id`, `revision`, `history` JSON) |

### Key Integrity Constraints (`backend/app/models/analysis.py:41-65`)
`ExtractedItem` enforces 4 database `CheckConstraint`s:
1. `item_evidence_span`: offsets both null, or `0 <= start_offset <= end_offset`.
2. `confirmed_item_has_evidence`: `status != 'confirmed'` OR non-empty `evidence_quote` + both offsets non-null.
3. `item_evidence_fields_together`: quote and both offsets are all null or all present.
4. `inferred_item_has_no_evidence`: `missing`/`suggested` items cannot carry quotes or offsets.

### Data Storage Patterns
- **Project Ownership & User Isolation:** `Analysis.owner` holds a string UUID (nullable for pre-Stage-2 legacy rows). All API access goes through `auth.authorize()` (`api/auth.py:150-168`), which enforces `Analysis.owner == session.info["owner"]`. Legacy rows with `owner IS NULL` are invisible to all users (`None != owner`).
- **Requirements & Clarification Separation:** `original_description` is immutable; user edits write to `edited_description`. Clarification `answer`, `resolution` (`open`/`resolved`/`skipped`), and `history` live on `clarification_questions` and are joined dynamically via `ExtractedItem.clarification_answers` / `AnalysisResponse.attach_item_clarifications()`.
- **Deliverables:** Stored as JSON arrays in `analyses.checklist` and `analyses.dismissed_deliverables` (tracking dismissed non-manual IDs and `requirement_ids` to prevent resurrection).
- **Audit History:** Stored as append-only JSON arrays inside `clarification_questions.history`, `ambiguity_simulations.history`, `scope_submissions.changes` (with `reviewed_by`/`reviewed_at`/`approved_version`), and immutable rows in `scope_versions`.

### Identified Database Issues & Risks
1. **Models Outside `app/models/` (`backend/app/api/auth.py:22-35`):** `Account` and `LoginSession` are defined inside the API router rather than `app/models/`, and `app/models/__init__.py` does not import them. Calling `Base.metadata.create_all()` or `migrate(engine, initialize=True)` without first importing `app.api.auth` omits `accounts` and `login_sessions`!
2. **Missing Indexes:**
   - `login_sessions`: Neither `expires` nor `(demo, expires)` nor `owner` is indexed, causing full-table scans on `issue()` cleanup queries (`auth.py:55-57`) on every login/register.
   - `clarification_questions.related_item_id`: No index on the FK column.
   - `vague_terms.clarification_id`: Stored as unvalidated `VARCHAR` string (not FK to `clarification_questions.id`), with no index.
3. **Lack of Defense-in-Depth Ownership Filters in Services (`services/analyses.py:71, 206, 252, 269`):** `get_analysis()`, `update_project()`, `regenerate_deliverables()`, and `delete_analysis()` do not include `.where(Analysis.owner == session.info.get("owner"))`, relying solely on the FastAPI route dependency `auth.authorize`.
4. **Inconsistent Concurrency Locking (`services/analyses.py:206, 252`):** `update_item`, `update_question`, `scope_history`, and `simulation` call `lock_project()` (an `UPDATE analyses SET updated_at = updated_at` row lock), whereas `update_project` (checklist edits) and `regenerate_deliverables` do not—allowing concurrent checklist edits and requirement reviews to race on `analyses.checklist`.
5. **Migration Risks (`backend/app/migrations.py`):** Additive-only startup script (`CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ADD COLUMN`). Cannot rename, alter types, drop columns, add new `CheckConstraint`s to existing tables, or roll back failed releases. Runs on every app startup (including every Vercel serverless cold start).
6. **Inefficient List Query (`services/analyses.py:63-68`):** `list_analyses` eager-loads all `items`, `vague_terms`, and `questions` via `selectinload` (plus `AnalysisResponse` computes `clarification_answers`) for up to 100 analyses per page, even though `/workspace` and `/library` only display summary counts.
7. **Cascading Deletes on `Analysis`:** Relies on `PRAGMA foreign_keys=ON` per SQLite connection (`database.py:39-41`) and DDL `ON DELETE CASCADE` on PostgreSQL. Works as tested, but if an external SQLite tool connects without `PRAGMA foreign_keys=ON`, orphan rows will accumulate.

---

## 5. AI Architecture

### Provider Integration & Actual Configured Models
BriefReady abstracts two AI providers behind `backend/app/services/providers.py`, sharing `GeminiExtraction` / `ScopeExtraction` schemas (`schemas/extraction.py`) and the deterministic pipeline (`extraction.py`):
1. **Google Gemini (`backend/app/services/gemini.py`):**
   - SDK: `google-genai==3.9.0` over `httpx2==2.18.1` (`retry_options=HttpRetryOptions(attempts=1)`).
   - Configured model: `Settings.gemini_model` defaults to `""` (`config.py:23`), while `backend/.env.example:22` and `docs/stage3-evaluation.md:44` specify `gemini-3.5-flash-lite`.
   - Applies `ThinkingConfig(thinking_level=ThinkingLevel.LOW)` only if the model matches `r"(?:models/)?gemini-3(?:\.\d+)?-flash(?:-.*)?"` (`gemini.py:45-46`).
   - Enforces native structured JSON output (`response_mime_type="application/json"`, `response_json_schema=schema.model_json_schema()`) and disables function calling (`automatic_function_calling=AutomaticFunctionCallingConfig(disable=True)`).
2. **Adaption Labs (`backend/app/services/adaption.py`):**
   - SDK: `adaption==0.21.0` (`client.responses.create(..., store=False)`), `max_retries=0`.
   - Configured model: `Settings.adaption_model` defaults to `"deepseek-v4.1-flash-1017"` (`config.py:26`, `.env.example:30`). `docs/providers.md` lists additional supported models (`glm-5.3-flash`, `glm-5.2`, `qwen3.5-397b`, `qwen3.8-27b`, `gemma-4-26b-a4b-it`, `gemma-4-31b-it`, etc.).
   - Because `adaption==0.21.0` Responses API has no native `response_format`/JSON-schema parameter, `build_json_only_instructions()` appends strict JSON-only instructions + the full serialized Pydantic JSON Schema to `instructions`, then `_unwrap_json_fence()` strips optional markdown ` ```json ` fences before `schema.model_validate_json()`.
3. **Guide Assistant (`backend/app/services/guide.py`):**
   - Uses `google-genai` directly (`settings.guide_api_key`, `settings.guide_model`, both `""`/unset by default), `max_output_tokens=200`, 10s timeout. Does **not** use `providers.py` or support Adaption. Falls back silently to deterministic keyword overlap over brief facts.

### Prompt Construction & Footprint
- `SYSTEM_INSTRUCTION` (`prompts.py:10-144`): **11,824 characters** (~3,000 tokens). Instructs the model to treat `source_text` as untrusted data, defines 17 item categories, certainty/revision/conflict rules, metric definition splitting, vague-term extraction, and `P1`–`P4` impact mapping.
- `SCOPE_INSTRUCTION` (`prompts.py:147-158`): **957 characters**, appended when `scope_context` is supplied.
- `build_json_only_instructions()` (Adaption): **16,133 characters** (~4,000 tokens) including serialized `GeminiExtraction` JSON schema.
- `build_extraction_input()` (`prompts.py:161-166`): JSON-wraps `{"source_text": source}` (plus `"approved_scope": scope_context` for Scope Time Machine).
- `simulation.INSTRUCTION` (`services/simulation.py:20-28`): **729 characters** for generating 2–4 hypothetical ambiguity interpretations.

### Structured Output Validation & Repair (`schemas/extraction.py`)
- Base `DraftRecord` uses `ConfigDict(extra="forbid", strict=True)` — models cannot supply `start_offset`, `end_offset`, `id`, or `user_status` (model-supplied offsets are stripped in `discard_model_offsets` before validation).
- `DraftItem.discard_model_offsets()` repairs unambiguous category/status confusion common in non-schema-enforced Adaption outputs (e.g., `category="missing"` triggers `_infer_missing_category()` regex hints; swapped `category`/`status` are unswapped), while still failing unknown enum values (`502`).
- `GeminiExtraction.validate_question_links()` verifies `related_item_index` bounds.

### Deterministic Verification & Post-Processing Pipeline (`extraction.py`, `evidence.py`, `scope.py`, `vagueness.py`)
1. **Evidence Verification (`EvidenceIndex` in `evidence.py`):**
   - `find_claim()` requires alphanumeric content and whole-token boundaries (`_whole_tokens()` prevents `"June 1"` matching `"June 10"` or `"$2"` matching `"$2,500"`).
   - Matches literal `source_text` first, then Unicode `NFKD` + punctuation-normalized (`_PUNCTUATION`) + whitespace-collapsed text mapped back to exact Unicode character offsets (`start_offset`, `end_offset`).
   - `claim_context()` expands literal fragments to their enclosing clause/sentence if qualifiers (`_QUALIFIER`), negations, conditions, or hedges (`is_tentative`) were clipped, while stopping at `_NEW_CLAUSE` boundaries.
   - `is_directive()` checks spans against `_DIRECTIVE` and `_ROLE_DIRECTIVE` regexes; items or vague terms overlapping directive spans are dropped.
   - Items without verifiable evidence are **never** promoted to `confirmed`: `status` is forced to `unclear` with `evidence_status="unverified"`, `evidence_quote=None`, offsets `None`, and meaningful `summary`/`missing_detail` preserved for review (`_verified_item()` lines 772–785).
2. **Classification Normalization & Splitting (`extraction.py`):**
   - `_normalize_category()`: Deterministically normalizes preservation verbs (`Keep`/`Retain`/`Preserve` → `constraint`), exclusions (`Do not`/`out of scope` → `exclusion`), data operations (`Import`/`Migrate`/`Sync` → `requirement` instead of `content`), explicit deliverable requests (`Design`/`Deliver` → `deliverable`), and optional hedges (`Maybe add` → `feature`).
   - `_soft_vagueness_only()`: Keeps firm requests containing soft visual/quality terms (`modern`, `fast`) `confirmed`, offloading ambiguity to `vague_terms`.
   - `_definition_split_items()`: Splits merged `"Make search fast. By fast we mean p95 below 250 ms..."` into separate `requirement` + `acceptance_criterion` items.
   - `_split_feature_list()`: Splits comma/conjunction capability lists (`"Build a gallery, a blog, and a contact form."`) into separate items while preserving exact offsets.
   - `_recover_named_alternatives()` & `_recover_structured_requests()`: Deterministically recovers omitted named deadline/budget alternatives, omitted deliverable imperative sentences, and omitted request/definition pairs.
   - `missing_is_essential()` & `missing_question_is_essential()` (`scope.py`): Drops speculative provider-invented missing gaps (keeping budget, deadline/timeline, acceptance criteria when context exists, estimate quantities, and subject-grounded dependencies).
   - `add_estimate_quantity()` & `add_scope_gaps()` (`scope.py`): Deterministically adds missing gaps for estimate requests lacking budget/date/per-unit counts, contact forms lacking destinations, and generic `"internal systems"` integrations.
3. **Vague-Language Detection (`vagueness.py`, `extraction.py:1076-1179`):**
   - Combines provider `DraftVagueTerm`s (verifying `context` and aligning over-captured phrases like `"modern look"` → `"modern"`) with deterministic regex scanning of 47 `SUBJECTIVE_PHRASES` (`find_subjective_phrases`).
   - Excludes negated phrases (`_NEGATED_VAGUE`), capitalized multi-word proper nouns (`_is_proper_noun_phrase`, e.g., `"Simple Mail Transfer Protocol"`), and terms already quantified by `_METRIC_QUANTIFIER` or `"By <term> we mean..."` definitions.
   - `_ensure_vague_term_questions()` guarantees every verified vague term links via `clarification_id` to a non-duplicate `ClarificationQuestion`.
4. **Revision & Contradiction Detection (`extraction.py:467-708`):**
   - `_conflicts()` links items sharing `conflicting_evidence_quote`.
   - `_resolve_revisions_and_conflicts()` walks items chronologically by `start_offset`:
     - **Exclusion revisions:** `"Actually, skip the blog"` supersedes matching earlier items (`revision_context.type = "exclusion_revision"`); partial exclusions on unsplit compounds (`"portal with a blog"`) mark both `unclear` (`partial_exclusion_conflict`).
     - **Explicit replacements:** Matches binary patterns (`"Replace X with Y"`, `"Switch from X to Y"`, `"Y instead of X"`) or exclusive single-value slots (`_EXCLUSIVE_DOMAINS` for payment providers, CMS, auth, hosting, databases, email; color modifiers; budget; deadline). Unambiguous replacements supersede earlier items and record `superseded_quotes` chains in `revision_context`. Tentative or multi-candidate replacements mark all candidates `unclear` (`uncertain_revision`).
     - **Omitted superseded recovery (`_omitted_superseded_quotes`):** If the LLM already omitted the replaced item, scans earlier `source_text` to populate `superseded_quotes`.
     - **Contradictions:** Confirmed non-additive statements in the same exclusive slot without revision cues are marked `unclear` with `type: "contradiction"` and a `P1` clarification question.
5. **Suggestion Filtering & Question Consolidation (`extraction.py:1545-1577, 1272-1341`):**
   - Drops suggestions that overlap client-stated words, exclusions, or ungrounded years.
   - Deduplicates questions by `(scope, decision_key)` / `(scope, text_key)`, keeps the highest-impact priority (`P1` < `P2` < `P3` < `P4`), blocks ungrounded numbers/years (`_unsupported_numbers`, `_unsupported_year`), and synthesizes fallback questions (`_fallback_question`).

### Retry, Fallback, Timeouts, Token/Cost, and Error Handling
- **Retries & Fallback (`providers.py:58-89`):**
  - `extraction_retries` (default `0`, max `2`) retries transient `502`/`503`/`504` `ExtractionError`s with `0.25 * (2 ** attempt)`s backoff, **skipping** same-provider retries on HTTP `429` quota errors (`retryable=False`).
  - If `extraction_fallback_provider` is configured (default `None`), fails over to the alternate provider within the remaining `extraction_total_timeout_seconds` budget (`120`s default).
- **Timeouts:** `gemini_timeout_seconds=45`s, `adaption_timeout_seconds=75`s, `extraction_total_timeout_seconds=120`s. Each attempt caps its timeout to `min(provider_timeout, remaining_budget)` and rejects late completions if `monotonic() >= deadline`.
- **Token & Cost Considerations:** `evaluate_providers.py` captures `usage_metadata` (Gemini) and `usage` + `cost` (Adaption), but **production endpoints discard token/cost metadata**. Prompt overhead is high per call (~11.8k chars for Gemini, ~16.1k chars for Adaption due to embedded JSON schema).
- **Error Mapping (`gemini.py`, `adaption.py`):** `408`/`504`/network timeouts → `504`; `429`/`503`/connect errors → `503`; `401`/`403`/other `APIError`/invalid JSON/refusal/block (`SAFETY`, `MAX_TOKENS`) → `502`; missing API key/model → `503`. Upstream error strings are never leaked to clients.

### Complete Client Message Lifecycle
`source_text` → `validate_conversation()` → JSON envelope `{"source_text": ...}` → Provider (`gemini` or `adaption`) with retry/fallback budget → Pydantic strict validation (`GeminiExtraction`) → `EvidenceIndex` offset & directive filtering → `_verified_items()` + category normalization + list/definition splitting + structured recovery → `_resolve_revisions_and_conflicts()` + `_reconcile_gaps()` + `add_estimate_quantity()` / `add_scope_gaps()` → Suggestion deduplication → `_verified_vague_terms()` + `_questions()` + `_ensure_vague_term_questions()` → `deliverables.generate()` → Atomic DB commit (`analyses` + children) → `AnalysisResponse`.

---

## 6. Stage 1, Stage 2, and Stage 3 Implementation

| Stage | Area | Verified Implementation Status | Code Evidence |
| --- | --- | --- | --- |
| **Stage 1** | Data integrity | **Implemented.** `ExtractedItem` has 4 SQL `CheckConstraint`s; `create_analysis` commits parent+children atomically and uses `request_key` deduplication; `lock_project` serializes item/question writes. | `models/analysis.py:41-65`, `services/analyses.py:32-60, 88-125` |
| **Stage 1** | Requirement preservation | **Implemented.** `original_description` is never overwritten on `PATCH /api/items/{id}` (edits write `edited_description`). Unverified items retain `summary`/`missing_detail` instead of blank placeholders. | `models/analysis.py:72-73, 86-90`, `services/extraction.py:772-785`, `test_stage1_stabilization.py` |
| **Stage 1** | Clarification answer separation | **Implemented.** Answers, `resolution`, and `history` are stored on `clarification_questions`, exposed via `clarification_answers` without mutating `edited_description`. Editing an answer re-queues non-rejected linked items to `pending`. | `models/analysis.py:93-119`, `services/analyses.py:137-203` |
| **Stage 1** | Migration robustness | **Implemented (additive only).** `migrations.py` uses PostgreSQL `pg_advisory_xact_lock(728391)` and SQLite `BEGIN IMMEDIATE`, strips legacy `\nClarification answers:` strings, and backfills `checklist_initialized`. | `app/migrations.py:24-183`, `test_postgres_migrations.py` |
| **Stage 1** | Prompt injection protections | **Implemented.** System instruction treats `source_text` as untrusted data; `DraftRecord` forbids `user_status`/offsets; `EvidenceIndex.is_directive()` blocks extraction from `_DIRECTIVE`/`_ROLE_DIRECTIVE` spans; Gemini disables function calling. | `services/prompts.py:10-13`, `evidence.py:16-30, 176-177`, `test_prompt_injection.py` |
| **Stage 2** | Registration & Login | **Implemented.** `POST /api/auth/register` validates email regex + `>= 12` char password, hashes with PBKDF2-SHA256 (600k iterations, 16B random salt). `POST /api/auth/login` uses constant-time `hmac.compare_digest` + dummy salt timing protection. | `api/auth.py:43-44, 72-102` |
| **Stage 2** | Auth persistence | **Implemented.** Random 32B token (`secrets.token_urlsafe(32)`), SHA-256 digest stored in `login_sessions` with `session_seconds` TTL (`28800`s). Frontend stores token in both `localStorage` and `sessionStorage` and validates via `/api/auth/me`. | `api/auth.py:58-60, 122-137`, `frontend/src/services/session.js` |
| **Stage 2** | Project ownership & Authorization | **Implemented.** `Analysis.owner` + `auth.authorize()` dependency checks `analysis_id`, `item_id`, `question_id` against `session.info["owner"]`, returning `404` for cross-account access. | `api/auth.py:150-168`, `tests/test_auth.py` |
| **Stage 2** | Demo account | **Implemented.** `GET /api/auth/demo` exposes public `DEMO_EMAIL`/`DEMO_PASSWORD`; `POST /api/auth/demo` or demo login issues an isolated ephemeral `owner` UUID, seeds 2 sample projects (`demo.py`), blocks new AI analyses (`403`), deletes demo data on logout or next `issue()` after expiry. | `api/auth.py:54-69, 105-120, 140-147`, `services/demo.py` |
| **Stage 3** | Extraction improvements | **Implemented.** Added `_normalize_category`, `_definition_split_items`, `_recover_structured_requests`, `_soft_vagueness_only`, `missing_is_essential`, and `DraftItem` category/status repair. | `services/extraction.py`, `services/scope.py`, `schemas/extraction.py` |
| **Stage 3** | Evidence preservation | **Implemented.** Unicode NFKD + ligature + punctuation normalization, whole-token boundaries, clause expansion for qualifiers/hedges, and strict `source_text[start:end] == quote` verification. | `services/evidence.py`, `tests/test_evidence.py` |
| **Stage 3** | Revision & duplicate merging | **Implemented.** Chronological supersession, chain tracking (`superseded_quotes`), binary replacement, exclusive-domain slot conflict detection, omitted-quote recovery, and `saved_spans` / `specific_by_span` deduplication. | `services/extraction.py:467-708, 1473-1501` |
| **Stage 3** | Provider fallback | **Implemented.** Configurable `EXTRACTION_FALLBACK_PROVIDER` and `EXTRACTION_RETRIES` within `EXTRACTION_TOTAL_TIMEOUT_SECONDS` (`120`s), skipping retry on `429`. | `services/providers.py:58-89`, `tests/test_provider_recovery.py` |
| **Stage 3** | Evaluation framework | **Implemented.** `scripts/evaluate_providers.py` supports `--stage3` (`stage3_briefs.json`, 7 briefs) and `--dataset` (`eval_briefs.json`, 58 briefs / 264 facts) with precision, recall, classification accuracy, evidence accuracy, missing precision, and timeout metrics. | `scripts/evaluate_providers.py`, `docs/stage3-evaluation.md` |

---

## 7. Round 3 Improvements

### A. Scope Time Machine
- **Implemented (Backend + Partial Frontend):**
  - **Scope Snapshots & Version Publishing:** `POST /api/analyses/{id}/scope/versions` (`scope_history.py:58-88`) publishes immutable Version 1 (`ScopeVersion`) from `Analysis.items` where `user_status == accepted`, linking any resolved `AmbiguitySimulation` interpretation decisions. `GET /versions`, `GET /versions/latest`, `GET /versions/{version}` read snapshots.
  - **Change Detection & Evidence-Linked Proposals:** `POST /api/analyses/{id}/scope/submissions` (`scope_history.py:149-197`) sends `source_text` + current `approved_scope` to AI (`ScopeExtraction`), verifies quotes/offsets via `build_analysis`, and runs `scope_comparison.compare()` (`scope_comparison.py:104-201`) to classify changes as `new`, `removed`, `replaced`, `modified`, `unchanged`, `contradiction`, or `uncertain` with `source_id`, `start_offset`, `end_offset`, and `original_source_quote`. Duplicate submissions (`UniqueConstraint` on `analysis_id`, `base_version`, `source_digest`) return the existing submission without re-calling the LLM.
  - **Impact Analysis:** `scope_comparison.impact_targets()` collects baseline requirements, checklist deliverables, and resolved clarification decisions, attaching `confirmed` (via `requirement_ids` link) and `ai_suggested` (via LLM `affected_ids`) impacts to each non-unchanged `ScopeChange`.
  - **Approval, Rejection & Concurrency Protection:** `PATCH .../changes/{change_id}` (`scope_history.py:200-244`) acquires `project_write_lock()`, requires `expected_version` matching `base.version` and `submission.review_version` (`409` on stale version), blocks approval of `contradiction`/`uncertain` changes (`409`), re-verifies linked clarification answer/revision if `clarification_decision` is present (`409` if edited externally), and atomically inserts `ScopeVersion(version + 1)` while updating `submission.review_version`. Approving preserves original `requirement.id` for `modified`/`replaced` changes.
  - **Frontend Integration (`frontend/src/components/ScopeTimeMachine.jsx`):** Accessible via the "Scope Time Machine" button in `Workspace.jsx:181-185` (for non-mock, non-example saved briefs). Supports baseline publish, message submission, viewing latest version (top 6 requirements), viewing recent submissions (top 5), and approving/rejecting pending changes. **Gaps:** Does not render `change.impacts`, `change.original_source_quote`, or provide a UI to browse historical `ScopeVersion` snapshots via `GET /versions/{version}`. Also note: approved `ScopeVersion` snapshots are independent of `extracted_items` / `analyses.checklist` and do not update the brief's Markdown/PDF exports.

### B. Misunderstanding Simulator
- **Implemented on Backend ONLY; Frontend NOT Implemented:**
  - **Interpretation Generation:** `POST /api/analyses/{id}/simulations/{question_id}/generate` (`simulation.py:168-218`) finds open, evidence-backed ambiguous questions (`_contexts()`), sends the question, evidence quote, and up to 25 related requirements to `providers.generate_structured(..., InterpretationDrafts)`, and validates 2–4 interpretations in `_interpretations()` (`simulation.py:140-165`), rejecting any option with ungrounded `supporting_quote`, duplicate title/implementation, `_CLIENT_ATTRIBUTION` phrasing, or `_unsupported_numbers`. Idempotent if `AmbiguitySimulation` already exists.
  - **Comparison & Selection/Rejection:** `GET /simulations` lists candidates; `GET /simulations/{question_id}` returns interpretations, status, revisions, and `history`. `PATCH /simulations/{question_id}` supports `select` (with `interpretation_id`) and `reject_all` (blocked `409` if question is already `resolved`).
  - **Clarification Workflow & Approved Scope Integration:** Supports `request_clarification` (resets answer/resolution to `open`, sets status `awaiting_client`), `record_answer` (delegates to `analyses.update_question(..., resolution="open")`), and `resolve` (delegates to `analyses.update_question(..., resolution="resolved")`, validating answer concreteness). When `resolve` succeeds and the linked requirement exists in `latest()` `ScopeVersion`, `scope_history.propose_clarification()` stages a `ScopeSubmission` with a `scope_review` link (`submission_id`, `change_id`, `base_version`) so the scope change still requires explicit human approval (`PATCH .../changes/{change_id}`).
  - **Concurrency Handling:** Uses `project_write_lock()` and dual optimistic concurrency tokens (`expected_revision` and `expected_question_revision`), returning `409` on stale updates (`simulation.py:228-229`).
  - **Frontend Status:** **Not implemented.** Zero calls to `/simulations` in `frontend/src/services/api.js` and zero UI components.

### C. Definition of Done Engine
- **Status: NOT IMPLEMENTED.**
- Codebase search across all `.py`, `.js`, `.jsx`, `.ts`, `.tsx`, `.md`, and `.json` files found zero routes, models, schemas, services, tests, or UI components for a Definition of Done Engine. The only occurrence of the phrase `"definition of done"` is a regex hint (`r"\b(?:...|definition of done)\b"`) inside `_MISSING_CATEGORY_HINTS` in `backend/app/schemas/extraction.py:33` used solely to classify missing items as `acceptance_criterion`.

---

## 8. API Documentation

All endpoints under `/api/analyses*`, `/api/items*`, `/api/questions*`, `/api/example/export.pdf`, `/api/analyses/{id}/scope*`, and `/api/analyses/{id}/simulations*` require `Authorization: Bearer <token>` (`Depends(auth.authorize)`).

### Health & Authentication

| Method | Route | Purpose | Auth | Request Structure | Response Structure | Frontend Usage |
| --- | --- | --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Process liveness | Public | — | `{"status": "ok"}` | None (infra probe) |
| `GET` | `/api/ready` | DB `SELECT 1` readiness | Public | — | `{"status": "ok"}` / `503` | `start-local.ps1` startup check |
| `POST` | `/api/auth/register` | Create personal account & session | Public (rate-limited 30/60s) | `{"email", "password"}` (`>=12` chars) | `{"owner", "email", "demo": false, "token", "project": null}` | `Login.jsx` |
| `POST` | `/api/auth/login` | Sign in (personal or demo creds) | Public (rate-limited 30/60s) | `{"email", "password"}` | `{"owner", "email", "demo", "token", "project"}` | `Login.jsx` |
| `GET` | `/api/auth/demo` | Fetch public demo credentials | Public | — | `{"email", "password"}` | `Login.jsx` ("Fill Demo Credentials") |
| `POST` | `/api/auth/demo` | Direct demo session creation | Public (rate-limited 30/60s) | — | `{"owner", "email", "demo": true, "token", "project"}` | Not called by frontend |
| `GET` | `/api/auth/me` | Verify active bearer session | Bearer | — | `{"owner", "email", "demo"}` | `AuthContext.jsx` session restore |
| `POST` | `/api/auth/logout` | Invalidate session (+ purge demo data) | Bearer | — | `204 No Content` | `AccountMenu.jsx`, `AccountSettings.jsx` |

### Core Brief Analysis, Review & Export

| Method | Route | Purpose | Auth | Request Structure | Response Structure | Frontend Usage |
| --- | --- | --- | --- | --- | --- | --- |
| `POST` | `/api/analyse` *(alias: `/api/analyses`)* | Run AI extraction, verification & save | Bearer (non-demo, IP-limited 10/60s) | `{"project_name", "source_text"}` | `201` `AnalysisResponse` (`items`, `vague_terms`, `questions`, `checklist`) | `Landing.jsx`, `BriefComposer.jsx` |
| `GET` | `/api/analyses` | Paginated list of owner's analyses | Bearer | Query `limit` (1–100), `offset` (0–100k) | `list[AnalysisResponse]` | `Library.jsx`, `WorkspaceHub.jsx` |
| `GET` | `/api/analyses/{analysis_id}` | Full saved analysis + `source_text` | Bearer + Owner | Path `analysis_id` (UUID) | `AnalysisDetail` (includes `original_description`) | `Workspace.jsx` |
| `PATCH` | `/api/analyses/{analysis_id}` | Rename project and/or update checklist | Bearer + Owner | `{"project_name"?, "checklist"?}` | `AnalysisDetail` | `Library.jsx`, `DeliverablesPanel.jsx` |
| `DELETE` | `/api/analyses/{analysis_id}` | Delete analysis & cascade children | Bearer + Owner | Path `analysis_id` | `200` empty body | `Library.jsx` |
| `PATCH` | `/api/items/{item_id}` | Edit description or `user_status` | Bearer + Owner | `{"description"?, "user_status"?}` | `ExtractedItemResponse` | `RequirementsPanel.jsx` |
| `PATCH` | `/api/questions/{question_id}` | Update `user_status`, `answer`, `resolution` | Bearer + Owner | `{"user_status"?, "answer"?, "resolution"?}` | `ClarificationQuestionResponse` | `QuestionsPanel.jsx` |
| `POST` | `/api/analyses/{analysis_id}/deliverables` | Regenerate checklist from scope | Bearer + Owner | `{"reset_dismissed": bool}?` | `AnalysisDetail` | `DeliverablesPanel.jsx` |
| `GET` | `/api/analyses/{analysis_id}/export` | Download UTF-8 Markdown brief | Bearer + Owner | Path `analysis_id` | `text/markdown` | `ExportDialog.jsx` |
| `GET` | `/api/analyses/{analysis_id}/export.pdf` | Download A4 BRD PDF | Bearer + Owner | Path `analysis_id` | `application/pdf` | `ExportDialog.jsx` |
| `POST` | `/api/example/export.pdf` | Render unsaved `AnalysisResponse` as PDF | Bearer *(blocks anon!)* | `AnalysisResponse` JSON | `application/pdf` | `ExportDialog.jsx` (on `/example`) |
| `POST` | `/api/analyses/{analysis_id}/assistant` | Mascot Q&A over current brief | Bearer + Owner (20/60s) | `{"question"}` (`1..400` chars) | `{"answer": str}` | `GuideMascot.jsx` |

### Scope Time Machine (`/api/analyses/{analysis_id}/scope`) & Misunderstanding Simulator (`/api/analyses/{analysis_id}/simulations`)

| Method | Route | Purpose | Auth | Request Structure | Response Structure | Frontend Usage |
| --- | --- | --- | --- | --- | --- | --- |
| `POST` | `.../scope/versions` | Publish baseline v1 from accepted items | Bearer + Owner | — | `201` `ScopeVersionResponse` | `ScopeTimeMachine.jsx` |
| `GET` | `.../scope/versions` | List approved versions (newest first) | Bearer + Owner | `limit`, `offset` | `list[ScopeVersionSummary]` | `ScopeTimeMachine.jsx` |
| `GET` | `.../scope/versions/latest` | Read latest approved version | Bearer + Owner | — | `ScopeVersionResponse` | `ScopeTimeMachine.jsx` |
| `GET` | `.../scope/versions/{version}` | Read specific historical version | Bearer + Owner | Path `version` (int) | `ScopeVersionResponse` | **Unused in frontend** |
| `POST` | `.../scope/submissions` | Compare new message against latest scope | Bearer + Owner (non-demo, IP-limited) | `{"source_text"}` | `201` `ScopeSubmissionResponse` | `ScopeTimeMachine.jsx` |
| `GET` | `.../scope/submissions` | List submission history | Bearer + Owner | `limit`, `offset` | `list[ScopeSubmissionSummary]` | `ScopeTimeMachine.jsx` |
| `GET` | `.../scope/submissions/{submission_id}` | Read submission & proposed changes | Bearer + Owner | Path `submission_id` | `ScopeSubmissionResponse` | `ScopeTimeMachine.jsx` |
| `PATCH` | `.../scope/submissions/{submission_id}/changes/{change_id}` | Approve/reject one change | Bearer + Owner | `{"decision": "approved"\|"rejected", "expected_version": int}` | `ScopeSubmissionResponse` | `ScopeTimeMachine.jsx` |
| `GET` | `.../simulations` | List open ambiguity candidates | Bearer + Owner | — | `list[SimulationCandidate]` | **Not integrated** |
| `POST` | `.../simulations/{question_id}/generate` | Generate 2–4 AI interpretations | Bearer + Owner (non-demo, IP-limited) | — | `SimulationResponse` | **Not integrated** |
| `GET` | `.../simulations/{question_id}` | Read comparison, status & history | Bearer + Owner | — | `SimulationResponse` | **Not integrated** |
| `PATCH` | `.../simulations/{question_id}` | Record `select`, `reject_all`, `request_clarification`, `record_answer`, `resolve` | Bearer + Owner | `{"action", "expected_revision", "expected_question_revision", "interpretation_id"?, "client_answer"?}` | `SimulationResponse` | **Not integrated** |

---

## 9. Security Audit

### Concrete Vulnerabilities & Defects
1. **Unauthenticated Example PDF Export Fails (`backend/app/main.py:55`, `frontend/src/App.jsx:29-30`, `api.js:246`):** `POST /api/example/export.pdf` is registered under `analyses.router` which requires `Depends(auth.authorize)`, even though `/example` is public. An unauthenticated visitor clicking "Download PDF" receives a `401` and triggers `notifyUnauthorized()`. *(Low security risk, functional defect.)*
2. **Bearer Token Persisted in Both `localStorage` and `sessionStorage` (`frontend/src/services/session.js:52-71`):** Any XSS vulnerability allows full session token exfiltration across tabs and persistent storage, unlike `HttpOnly; Secure; SameSite` cookies.
3. **In-Process Auth & AI Rate Limiting Bypassable Across Workers/Restarts (`services/rate_limit.py`, `main.py:32-34, 52-53`):** `AnalysisRateLimiter` lives in process memory. In multi-worker Render or serverless Vercel deployments, every worker/cold start has an independent quota (`30/min` for `/auth/login`, `10/min` for `/api/analyse`), allowing brute-force login attempts or paid LLM quota exhaustion across instances.
4. **No Account Lockout & High Auth Rate Limit (`main.py:53`):** `30` attempts per `60` seconds per IP on `login`/`register`/`demo` (`1,800` attempts/hour from one IP, unbounded across distributed IPs) with no per-email exponential backoff or lockout.
5. **CPU DoS Vector via Synchronous PBKDF2-SHA256 600,000 Iterations (`api/auth.py:43-44`):** `password_hash()` executes 600k PBKDF2 iterations synchronously on the worker thread/event loop for every `register` and `login` (including dummy hash on non-existent emails). Combined with `auth_limiter` allowing 30 req/min/IP, concurrent login/register bursts can saturate worker CPU.
6. **Public Exposure of Configured `DEMO_PASSWORD` (`api/auth.py:105-112`):** `GET /api/auth/demo` returns the raw `demo_password` unauthenticated. Safe *only* if operators configure an isolated, non-privileged `DEMO_PASSWORD` as documented, but hazardous if misconfigured with a reused credential.
7. **Service-Layer Missing Owner Checks (`services/analyses.py:71, 206, 252, 269`):** `get_analysis`, `update_project`, `regenerate_deliverables`, and `delete_analysis` query solely by `analysis_id` without `.where(Analysis.owner == ...)`, creating an IDOR risk if any future endpoint forgets `Depends(auth.authorize)`.
8. **`guide.py` Prompt Injection Exposure (`services/guide.py:24-27`):** `ask_assistant` concatenates `str({"brief": ranked[:8], "question": question})` without JSON encoding or regex directive filtering (`is_directive_text`), relying solely on `system_instruction` when `GUIDE_API_KEY` is set.

### Theoretical Concerns & Mitigations Observed
- **Prompt Injection on Main Extraction:** Well-mitigated via system-instruction isolation, strict Pydantic schema (`extra="forbid"`, stripping model offsets/user_status), `EvidenceIndex.is_directive()` span blocking, and `automatic_function_calling=disable`. Theoretical edge cases remain for novel injection phrasing not matched by `_DIRECTIVE`/`_ROLE_DIRECTIVE` if the LLM still leaks injected text into a `summary` or `missing_detail` (`_verified_item` checks `is_directive_text(summary)` for unverified items, but not for `missing_detail` on `missing` items).
- **XSS / HTML Injection:** React escapes text interpolations by default; Markdown preview renders inside a `readOnly` `<textarea>`; PDF rendering escapes literal parentheses/backslashes or hex-encodes CIDs. No `dangerouslySetInnerHTML` was observed.
- **CORS (`main.py:38-43`):** Explicit origin allowlist (`settings.cors_origins`), `allow_credentials=False`, no wildcard `*` origins. However, `allow_methods=["*"]` and `allow_headers=["*"]` are permissive.
- **Input Validation & Body Limits:** `RequestSizeLimitMiddleware` enforces `1 MiB` raw body limit before JSON parsing (including chunked requests). `ProjectUpdate` (`schemas/analysis.py:82`) lacks `extra="forbid"`, unlike `AnalysisRequest`, `ItemUpdate`, `QuestionUpdate`, `ScopeMessage`, `ScopeReview`, and `SimulationUpdate`.
- **File Upload Security:** Backend has **zero** file upload endpoints. Frontend `MosaicPromptTemplate.tsx:1474-1486` reads only `file.name` strings locally into React state and never uploads or reads file contents.
- **Sensitive Data Exposure:** `errors.py` strips exception messages, SQL bindings, and request bodies from `500` logs; `Settings` uses `SecretStr` (`repr=False`); `private_responses` sets `Cache-Control: no-store` on `/api/auth/*` and `Authorization`-bearing responses.

---

## 10. Testing and Evaluation

### Directly Executed Checks (Verified in This Session)
1. **Backend Test Suite (`backend/.venv/Scripts/python.exe -m pytest -q -p no:cacheprovider`):**
   - **Observed Result:** **331 passed, 3 skipped in 327.09s** (exit code `0`; `334` tests collected across 23 test modules in `backend/tests/`; the 3 skipped tests are the Neon/PostgreSQL tests in `test_postgres_migrations.py` because `POSTGRES_STAGING_DATABASE_URL` is unset). *(Note: `README.md:168` still lists an outdated `316 passed, 2 skipped`.)*
   - **Scope & Mocking:** Uses temporary SQLite databases and mocked `httpx2.HTTPTransport` / `httpx.HTTPTransport` (`conftest.py`, `gemini_fakes.py`, `test_adaption.py`). Does **not** hit live Gemini/Adaption APIs or live PostgreSQL.
2. **Frontend Static Lint (`frontend/npm run lint` -> `oxlint`):**
   - **Observed Result:** Exit code `0`, **0 errors, 9 warnings** across 39 files (`react/only-export-components` in `AuthContext.jsx` and `MosaicPromptTemplate.tsx`; `react/set-state-in-effect` in `AuthContext.jsx`, `Layout.jsx`, `ScopeTimeMachine.jsx`, `MosaicPromptTemplate.tsx`; `react-hooks/exhaustive-deps` in `MosaicPromptTemplate.tsx`). *(Note: `README.md:186` states "5 pre-existing non-blocking warnings", which is outdated.)*

### Historical / Unexecuted Checks (Not Run in This Inspection)
- **Frontend Production Build (`npm run build`):** Not executed to avoid writing build artifacts (`dist/`).
- **Playwright Browser E2E Suite (`npm run test:e2e`):** Not executed (since `review.spec.js` writes screenshots to `.taste-skill/`). Historical artifact `frontend/test-results/.last-run.json` records `{"status": "passed", "failedTests": []}`, and `README.md:188` reports `18 passed` across `desktop`, `mobile`, and `api` projects (backed by `backend/tests/browser_server.py` which replaces `analyses.extract_requirements` with a stub).
- **PostgreSQL / Neon Migration Tests (`backend/tests/test_postgres_migrations.py`):** 3 tests (`test_postgres_fresh_schema_advisory_lock_json_and_idempotency`, `test_postgres_scope_approval_serializes_competing_writes`, `test_postgres_upgrades_existing_legacy_tables_safely`) skipped because `POSTGRES_STAGING_DATABASE_URL` is unset.
- **Migration Tests (SQLite):** Covered by `test_migration_robustness.py`, `test_stage1_stabilization.py`, `test_workflow.py`, `test_scope_history.py`, and `test_simulation.py`.

### AI Evaluation Dataset & Historical Live Results
- **Datasets (`backend/tests/`):**
  - `stage3_briefs.json`: **7** synthetic briefs, **25** expected facts (checked offline with noisy drafts in `test_stage3_extraction.py`).
  - `eval_briefs.json`: **58** unique synthetic briefs, **264** expected facts (verified by script inspection: 10 with `vague_expected`, 7 with `missing` items, **1** `superseded` revision brief, **1** `forbidden` prompt-injection brief, and **1** empty-expected brief).
- **Historical Live Provider Evaluation (`docs/stage3-evaluation.md:40-59`, NOT re-run in this session):**
  - **Gemini (`gemini-3.5-flash-lite`):** `58/58` briefs completed; Extraction precision `94.9%` (`0.949`); Extraction recall `96.4%` (`0.964`); Classification accuracy `86.4%` (`0.864`, `240/278` checks); Evidence accuracy `100%` (`1.000`); Timeout rate `0%` (`0/58`); Average latency `2.28s`; Missing-gap precision `100%` (`1.000`, `11` total missing rows).
  - **Adaption (`deepseek-v4.1-flash-1017`):** `58/58` briefs completed; Extraction precision `91.4%` (`0.914`); Extraction recall `95.6%` (`0.956`); Classification accuracy `86.4%` (`0.864`, `240/278` checks); Evidence accuracy `100%` (`1.000`); Timeout rate `0%` (`0/58`); Average latency `30.88s`; Missing-gap precision `37.8%` (`0.378`, `77` total missing rows).

---

## 11. Deployment Architecture

- **Frontend Hosting (`frontend/vercel.json`):** Configured for Vercel static Vite build (`dist/`), rewriting `/(.*)` to `/index.html` for SPA routing.
- **Backend Hosting:** Supports **two** documented targets:
  - **Vercel Serverless (`backend/vercel.json`, `.python-version`, `.vercelignore`):** Python `3.14`, `app/main.py` function with `maxDuration: 60` seconds and `includeFiles: "app/assets/**"`. Uses `NullPool` when `VERCEL` env var is set (`database.py:33-34`).
  - **Render Web Service (`backend/Procfile`):** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- **Database Hosting:** SQLite (`sqlite:///./briefready.db`) locally; Neon / managed PostgreSQL (`postgresql://` normalized to `postgresql+psycopg://`) in production.
- **Production API Connectivity & CORS:** Frontend embeds build-time `VITE_DATA_MODE=api` and `VITE_API_BASE_URL`; backend allows origins listed in `CORS_ORIGINS` (parsed from JSON array or comma-separated string in `config.py:48-61`).
- **Startup & Migration Behavior:** `lifespan` runs `migrate(engine, initialize=True)` inside a `pg_advisory_xact_lock(728391)` on PostgreSQL or `BEGIN IMMEDIATE` on SQLite.
- **Known Deployment Risks:**
  1. **Vercel `maxDuration: 60` vs Backend Timeouts (`backend/vercel.json:5`, `config.py:21,27`):** `vercel.json` caps serverless execution at **60 seconds**, while `ADAPTION_TIMEOUT_SECONDS` defaults to **75s** and `EXTRACTION_TOTAL_TIMEOUT_SECONDS` defaults to **120s** (and Adaption averaged `30.88s` in Stage 3 evals). Complex Adaption requests or primary+fallback retries can exceed Vercel's 60s hard kill, returning an unformatted platform 504 without CORS headers.
  2. **Cold-Start Migration & Auth Latency on Serverless:** Running `migrate(engine, initialize=True)` on every Vercel cold start adds DDL inspection overhead; `NullPool` creates fresh TLS PostgreSQL connections per request; 600k-iteration PBKDF2 adds notable latency per login/register.
  3. **Ephemeral In-Memory Rate Limiters:** `AnalysisRateLimiter` resets on Vercel cold starts / Render restarts and is not shared across instances.
  4. **Outdated `backend/docs` vs Actual State:** `docs/backend-review.md` and `README.md` lines 228–236 describe pre-Stage-2 unauthenticated state, and `docs/providers.md:27` lists `ADAPTION_TIMEOUT_SECONDS=45` whereas `config.py` and `.env.example` use `75`.

---

## 12. Technical Debt and Improvement Opportunities

### A. Backend
- **[Critical]** Move `Account` and `LoginSession` out of `app/api/auth.py` into `app/models/auth.py` and export from `app/models/__init__.py` so `Base.metadata` always includes auth tables regardless of import order (`backend/app/api/auth.py:22-35`, `backend/app/migrations.py:153`).
- **[High]** Replace in-process `AnalysisRateLimiter` with a shared store (e.g., Redis/Upstash or PostgreSQL-backed bucket) and lower `/api/auth/*` limits below `30/min/IP` with per-account backoff (`backend/app/services/rate_limit.py`, `backend/app/main.py:53`).
- **[High]** Add `.where(Analysis.owner == session.info.get("owner"))` defense-in-depth filtering inside `services/analyses.py` (`get_analysis`, `update_project`, `regenerate_deliverables`, `delete_analysis`) and call `lock_project()` in `update_project` and `regenerate_deliverables` (`backend/app/services/analyses.py:71, 206, 252, 269`).
- **[High]** Adopt versioned migrations (Alembic) run as an explicit pre-deploy step instead of running `Base.metadata.create_all()` + `ALTER TABLE` on every app/serverless startup (`backend/app/migrations.py`, `backend/app/main.py:24`).
- **[Medium]** Add missing indexes on `login_sessions(expires)`, `login_sessions(demo, expires)`, `login_sessions(owner)`, and `clarification_questions(related_item_id)` (`backend/app/api/auth.py:30-35`, `backend/app/models/analysis.py:161`).
- **[Medium]** Offload long-running AI extraction (`POST /api/analyse`, `.../scope/submissions`, `.../simulations/{qid}/generate`) to an async job queue/polling pattern or reconcile timeouts with Vercel `maxDuration: 60` (`backend/vercel.json:5`, `backend/app/config.py:21,27`).
- **[Medium]** Add `extra="forbid"` to `ProjectUpdate` (`backend/app/schemas/analysis.py:82`) and call `session.rollback()` before the external Gemini call in `POST /api/analyses/{id}/assistant` (`backend/app/api/analyses.py:188-194`).
- **[Medium]** Create a lightweight summary schema/query for `GET /api/analyses` instead of `selectinload`ing all items, vague terms, and questions for 100 briefs (`backend/app/services/analyses.py:63-68`).
- **[Low]** Cache zlib-compressed `DejaVuSans` TTF streams or implement glyph subsetting in `pdf_font.py` instead of re-compressing ~1.46 MB of raw font bytes per PDF export (`backend/app/services/pdf_font.py:86-104`).
- **[Low]** Decompose `backend/app/services/extraction.py` (1,628 lines) into focused modules (slot/conflict resolution, category normalization, structured recovery, vague-term verification).

### B. Frontend
- **[Critical]** Implement UI and `api.js` client bindings for the **Misunderstanding Simulator** (`/api/analyses/{id}/simulations*`), which is currently completely orphaned on the backend (`frontend/src/services/api.js`, `frontend/src/pages/Workspace.jsx`).
- **[High]** Fix `downloadPdf` on `/example` for unauthenticated users in API mode—either make `POST /api/example/export.pdf` public (with rate limiting/body bounds) or generate/disable PDF export cleanly when signed out (`backend/app/main.py:55`, `frontend/src/services/api.js:244-250`).
- **[High]** Replace static `export const mockMode = ...` in `api.js:7` with a runtime helper/context value so SPA login/logout transitions do not leave `mockMode` stale.
- **[High]** Remove or wire up cosmetic inputs (`platform`/`project_type`, `model` depth selector, and file attachments) in `MosaicPromptTemplate.tsx` and `BriefComposer.jsx`, and preserve `Landing.jsx` draft text across `/login?next=%2Fnew` redirects (`frontend/src/App.jsx:25`, `frontend/src/pages/Landing.jsx:25-47`).
- **[Medium]** Complete `ScopeTimeMachine.jsx` to display `change.impacts` (`confirmed` / `ai_suggested`), `change.original_source_quote`, historical `ScopeVersion` browsing (`GET /versions/{version}`), and paginated submissions beyond `.slice(0, 5)` (`frontend/src/components/ScopeTimeMachine.jsx`).
- **[Medium]** Eliminate duplicated `GLYPHS`/`layoutPixels` (`MosaicPromptTemplate.tsx` vs `utils/pixelFont.js`), duplicated `BriefMark`, duplicated status helpers (`Library.jsx` vs `WorkspaceHub.jsx`), and dead `.intake-hero` CSS + unused `@fontsource/instrument-serif` (`App.css:1791-1844`, `index.css:3`).
- **[Medium]** Stop triggering full `getAnalysis(id)` refetches after every single item/question `PATCH` in `Workspace.jsx:99-101`, and fix `Library.jsx:155` "Delete all" so it respects active search filters or clarifies scope.
- **[Low]** Resolve all 9 `oxlint` warnings (`set-state-in-effect`, `only-export-components`, `exhaustive-deps`), add `role="img"` or `.sr-only` text in single-line `PixelHeading.jsx`, and replace index keys in `QuestionsPanel.jsx:101`.

### C. AI
- **[High]** Capture and log structured AI observability telemetry (provider, model, latency, input/output tokens, cost, retry/fallback triggers) in production without logging client text (`backend/app/services/providers.py`, `gemini.py`, `adaption.py`).
- **[High]** Expand `eval_briefs.json` beyond 1 `superseded` case and 1 `forbidden` prompt-injection case (`backend/tests/eval_briefs.json`) so evaluation scores statistically reflect multi-turn revisions and adversarial inputs.
- **[Medium]** Reduce Adaption missing-gap over-generation (`77` missing rows, `37.8%` missing-gap precision vs Gemini's `11` rows / `100%`) and trim the 16.1 KB Adaption JSON-schema instruction prompt where possible (`docs/stage3-evaluation.md:54-55`, `prompts.py:169-179`).
- **[Medium]** Route `guide.py` through `providers.py` so the Guide Mascot also supports `adaption` and shared retry/timeout handling, and apply `is_directive_text` / JSON wrapping to assistant inputs (`backend/app/services/guide.py`).
- **[Low]** Run `is_directive_text()` checks on `missing_detail` and `summary` uniformly for all item statuses (`backend/app/services/extraction.py:766-785`).

### D. Product
- **[High]** Implement the missing **Definition of Done Engine** (if still planned) or remove references from roadmaps, and ship the **Misunderstanding Simulator UI** linked from `QuestionsPanel.jsx` / `VagueTermsPanel.jsx`.
- **[Medium]** Bridge the disconnect between **Scope Time Machine (`ScopeVersion`)** and **Deliverables / BRD Exports (`checklist`, `/export`, `/export.pdf`)**—currently, approving a scope change in Scope Time Machine creates a new `ScopeVersion` without updating `extracted_items`, `checklist`, or exported BRDs.
- **[Low]** Unify `review.js` local deliverable generation with backend `deliverables.py` (or move example-brief deliverable generation to a stateless endpoint) so mock mode and API mode produce identical checklist wording.

---

## 13. Overall Architecture Assessment

### Current Architecture Strengths
1. **Exceptional Verification Rigor:** The deterministic post-extraction pipeline (`evidence.py`, `extraction.py`, `scope.py`) guarantees exact Unicode character offsets, refuses to fabricate quotes, catches prompt-injection directives, and enforces database `CheckConstraint`s at the persistence boundary.
2. **Clean Provider Abstraction:** Gemini and Adaption share identical schemas, prompts, and deterministic post-processing, with bounded retry/fallback budgets (`providers.py`).
3. **Strong Concurrency & Audit Design in Round 3 Backend:** Optimistic locking (`expected_version`, `expected_revision`, `expected_question_revision`) paired with `lock_project()` row locks prevents lost updates in Scope Time Machine and Misunderstanding Simulator.
4. **Zero-Dependency Unicode PDF Engine:** Custom PDF 1.4 writer (`pdf.py`, `pdf_font.py`) with bundled `DejaVuSans` fonts and `ActualText` spans works cleanly on serverless Linux hosts without heavy native dependencies.

### Architectural Weaknesses & Technical Risks
1. **Backend-Ahead-of-Frontend Drift:** Misunderstanding Simulator is fully built and tested on the backend with zero frontend presence; Scope Time Machine UI hides impact analysis and historical version diffs; `README.md` still contains contradictory pre-auth limitations.
2. **Serverless Deployment Mismatches:** `vercel.json`'s 60s timeout conflicts with 75s–120s extraction timeouts; in-memory `AnalysisRateLimiter` and startup-time `migrate()` are ill-suited to multi-instance serverless scaling; 600k PBKDF2 iterations on synchronous handlers risk CPU bottlenecks.
3. **Frontend Duplication & Cosmetic Controls:** Duplicated pixel-font/deliverable logic across files, static `mockMode` flag, and un-wired UI controls (`project_type`, depth selector, file attachments) create maintenance overhead and misleading UX.
4. **Unindexed Session Cleanup & Missing Service-Layer Owner Guards:** Full-table scans on `login_sessions` during logins and reliance solely on router-level `Depends(auth.authorize)` without service-layer `owner` filtering.

### Recommended Implementation Priorities
1. **Immediate (Correctness & UX Alignment):**
   - Fix `POST /api/example/export.pdf` auth mismatch for unauthenticated `/example` visitors; remove or implement cosmetic landing/composer inputs (`model`, `files`, `project_type`); preserve landing draft across `/login` redirects; update stale `README.md` / `docs/providers.md`.
2. **Short-Term (Round 3 Completion & Hardening):**
   - Build the frontend Misunderstanding Simulator UI and expose `impacts` + historical version inspection in `ScopeTimeMachine.jsx`.
   - Move `Account`/`LoginSession` to `app/models/`, add `login_sessions` and `clarification_questions.related_item_id` indexes, enforce `owner` checks inside `services/analyses.py`, and add `lock_project()` to `update_project` / `regenerate_deliverables`.
3. **Medium-Term (Scale, Observability & Product Depth):**
   - Align Vercel timeout budgets or move extraction to async background jobs; replace in-process `AnalysisRateLimiter` with a shared store; migrate from startup `migrate()` to Alembic; add production AI token/latency/cost telemetry; and decide/implement the Definition of Done Engine and Scope-to-Export synchronization.
