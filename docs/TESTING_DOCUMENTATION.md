# BriefReady Testing Documentation

This document explains how to run every test layer in BriefReady and records the exact results verified during the pre-launch audit.

## Test Suites

### 1. Backend Tests (`pytest`)

Offline unit, integration, API hardening, extraction evaluation, PDF/Markdown export, attachment extraction, guide, simulation, scope history, and Definition of Done tests run against isolated SQLite databases with mocked AI transports.

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
```

To run the PostgreSQL / Neon staging migration suite (`tests/test_postgres_migrations.py`), provide a **direct (non-pooler)** URL for an isolated staging branch (must differ from `DATABASE_URL`):

```powershell
cd backend
$env:POSTGRES_STAGING_DATABASE_URL = "postgresql://<user>:<pass>@<direct-staging-host>/<db>?sslmode=require"
.\.venv\Scripts\python.exe -m pytest tests/test_postgres_migrations.py -v
```

Each test creates and drops its own unique schema and verifies fresh creation, advisory locking, JSON round-tripping, concurrent scope approval serialization, legacy upgrades, and full cross-feature persistence across restarts. Note: `test_postgres_migrations.py` reads `os.environ` directly and does **not** load `backend/.env` automatically; export the variable in your shell or pass it via a Python wrapper using `dotenv_values(".env")`.

### 2. Frontend Lint & Build

```powershell
cd frontend
npm run lint
npm run build
```

- `npm run lint` runs `oxlint` across `frontend/src`.
- `npm run build` runs `vite build` producing `frontend/dist/`.

### 3. Playwright End-to-End Tests (`desktop`, `mobile`, `api`)

```powershell
cd frontend
npx playwright test --reporter=list
# Tip: on CPU-constrained machines running SwiftShader WebGL, use --workers=1
npx playwright test --workers=1 --reporter=list
```

`playwright.config.js` starts three servers automatically:
- `127.0.0.1:5185` — Frontend (`VITE_DATA_MODE=mock`) for `desktop` (`1440×900`) and `mobile` (`Pixel 7`) projects (`tests/review.spec.js`).
- `127.0.0.1:5186` — Frontend (`VITE_DATA_MODE=api`) for `api` project (`tests/api.spec.js`).
- `127.0.0.1:8018` — Real FastAPI backend (`backend/tests/browser_server.py`) backed by temp SQLite with only external LLM inference stubbed.

### 4. Live AI Provider Verification

Live extraction benchmarks can be run with `backend/scripts/evaluate_providers.py` (requires `GEMINI_API_KEY` and/or `ADAPTION_API_KEY` in `backend/.env`). See [`docs/providers.md`](providers.md) and [`docs/stage3-evaluation.md`](stage3-evaluation.md).

---

## Verified Audit Results (2026-12-19)

| Suite / Check | Result | Notes |
| --- | --- | --- |
| Full backend `pytest` (pre-attachment/guide edits) | **`389 passed, 5 skipped`** (`734.95s`) | 5 skipped: `test_postgres_migrations.py` (`POSTGRES_STAGING_DATABASE_URL` unset). |
| Targeted backend `pytest` (post-attachment/guide/zip-bomb edits) | **`115 passed`** (`197.02s`) | Covered `test_analyses_api`, `test_backend_hardening`, `test_definition_of_done`, `test_scope_history`, `test_simulation`, `test_markdown_export`, `test_workflow`, `test_intake_attachments`, `test_intake_guide`, `test_project_type`. |
| Frontend `npm run lint` (`oxlint`) | **`0 errors, 12 warnings`** | Warnings are pre-existing Fast Refresh / `exhaustive-deps` / `set-state-in-effect` hints. |
| Frontend `npm run build` (`vite build`) | **Passed** (`1.79s`) | Outputs `dist/assets/index-BseI3Wxi.js` (`640.45 kB` / `201.46 kB` gzip) and CSS (`133.01 kB`). Non-blocking >500 kB chunk warning. |
| Playwright E2E — initial full run (59 tests) | `47 passed, 12 failed` (`9.1m`) | Caught 3 genuine UI/auth bugs (`.sr-only` radio overflow/interception, 320px toolbar overflow, `/account` sign-out redirect race) + stale selectors. |
| Playwright E2E — targeted re-runs after fixes | **`7 passed`** + **`5 passed`** (all 12 previously failing tests passed) | Re-ran with `--workers=1` for final 5 tests to avoid SwiftShader CPU contention. Note: a single unbroken 59/59 re-run was not repeated after individual re-runs passed. |
| Responsive overflow audit (production build + `/new` fix) | **0 overflows** across `320`, `360`, `375`, `390`, `430`, `768`, `1024`, `1440` | Verified on `/`, `/new`, `/workspace`, `/account`, `/library`, `/login`, `/register`, `/example` tabs, and DoD multi-viewport loop. |
| Live Gemini (`gemini-3.5-flash-lite`) | **Passed** | Extraction (`3.89s`), Simulation (`2.81s`), DoD (`1.69s`), all 4 project types (`1.94s–2.98s`), combined PDF+DOCX+TXT (`2.14s`), auth-failure sanitization (`502`). |
| Live Adaption (`deepseek-v4.1-flash-1017`) | **Passed** | Extraction (`37.59s`), Simulation (`6.58s`), DoD (`6.08s`), auth-failure sanitization (`502`). |
| Live Fallback (`gemini` → `adaption`) | **Passed** (`41.68s`) | Forced primary invalid key failed over cleanly to Adaption. |
| SQLite DB, migration & auth regression tests | **`11 passed`** (`12.09s`) | `test_database.py`, `test_migration_robustness.py`, `test_auth.py` (local SQLite preserved). |
| PostgreSQL / Neon staging suite (`PostgreSQL 18.7`) | **`5 passed`** (`151.26s`) | Ran against isolated Neon staging direct endpoint `ep-odd-mud-bif9w4wb` (`neondb`, `sslmode=require`). Verified fresh schema, advisory lock, concurrent scope approval, legacy upgrades (`[False]`/`[True]`), full cross-feature persistence + restart + criterion upgrade. Zero leftover temp schemas; `public` untouched. |

## Environment vs. Application Failure Notes

- Running Playwright with `--workers=2` on Windows with SwiftShader WebGL occasionally triggers `60s` teardown timeouts during `browserContext.close()` on heavy WebGL landing routes. Running with `--workers=1` completed those exact tests cleanly (`7.4s–31.3s`).
- Playwright tests use `127.0.0.1:5185`, `5186`, and `8018` with `reuseExistingServer: false`; stop any prior lingering Playwright/Vite processes on those ports before re-running.
