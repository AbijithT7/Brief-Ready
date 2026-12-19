# BriefReady — Final Pre-Launch Audit & Production Readiness Report

**Audit Date:** 2026-12-19  
**Deployment Status:** Already deployed at `https://www.mybriefready.cv/` (frontend on Vercel) and `https://briefready-backend-two.vercel.app` (backend on Vercel Python Serverless, `iad1`).

**Follow-up:** [Production Verification Report](FINAL_PRODUCTION_VERIFICATION_REPORT.md).

---

## Executive Summary

BriefReady's core product workflows, dual live AI integrations (Google Gemini and Adaption Labs), **Neon PostgreSQL 18.7 staging migrations**, stateless PDF/DOCX/TXT attachment extraction, all four project types, Abira guide/tour, authentication, multi-user isolation, frontend lint/build, and responsive layouts across `320px–1440px` are all working and verified.

BriefReady is **`READY FOR STAGING`**, **not yet `READY FOR PRODUCTION`**, solely because production hosting environment variables (`DATABASE_URL`, `CORS_ORIGINS`, `VITE_API_BASE_URL`, `RENDER`/`VERCEL` timeout alignment) have not yet been provisioned and smoke-tested over HTTPS. (The previous PostgreSQL/Neon verification blocker **B-1** is now **RESOLVED**.)

---

## 1. Classification of Findings

### BLOCKER (Before Production — Must Complete on Staging)

| ID | Finding | Impact | Required Action |
| --- | --- | --- | --- |
| **B-1** | **PostgreSQL / Neon live verification** (`ep-odd-mud-bif9w4wb`, PostgreSQL 18.7, direct endpoint, `sslmode=require`) | **RESOLVED** — All 5 tests in `tests/test_postgres_migrations.py` passed (`151.26s`) in isolated temporary schemas with zero compatibility issues and zero leftover schemas; `public` remained untouched and local dev stayed on SQLite. | *(Note: `public` on staging still holds the legacy 4-table layout; snapshot before first app startup runs additive migrations.)* |
| **B-2** | **Production hosting & env vars not provisioned / smoke-tested** | `CORS_ORIGINS` currently lists only localhost origins; `VITE_API_BASE_URL` is local; Vercel serverless backend `maxDuration: 60` is shorter than `EXTRACTION_TOTAL_TIMEOUT_SECONDS=120` and `ADAPTION_TIMEOUT_SECONDS=75`. | Deploy backend to **Render Web Service** (recommended, persistent process via `backend/Procfile`) or lower timeouts to `<= 55s` if using Vercel Serverless. Set exact HTTPS `CORS_ORIGINS` and `VITE_API_BASE_URL`. |

### HIGH (Should Resolve Before or Immediately at Launch)

| ID | Finding | Status |
| --- | --- | --- |
| **H-1** | `.sr-only` radio `<input>` on `/new` expanded to `1728px` (desktop) / `471px` (mobile) and intercepted Playwright `.check()` clicks | **FIXED** (`BriefComposer.jsx` + `composer.css`). |
| **H-2** | `320px` toolbar overflow in `.mpt-toolbar-submit` (`313.67px` vs `289px`) | **FIXED** (`composer.css`). |
| **H-3** | `/account` sign-out redirected to `/login?next=%2Faccount` instead of `/login` with signed-out notice | **FIXED** (`AuthContext.jsx` + `ProtectedRoute.jsx`). |
| **H-4** | Unbounded DOCX XML read in `attachments.py` could bypass spoofed ZIP central-directory size headers | **FIXED** (`stream.read(2_000_001)`). |
| **H-5** | Previously reported mobile overflow on Definition of Done (`390px` → `535px`) | **RESOLVED** (verified `transition: none;` on mobile `.section-nav::before` in `Workspace.css`; Playwright Definition of Done test now checks `[320, 360, 375, 390, 430, 768, 1024, 1440]` with 0 overflow). |

### MEDIUM (Documented Limitations & Post-Hackathon Hardening)

| ID | Finding | Notes |
| --- | --- | --- |
| **M-1** | `GET /api/auth/demo` returns plaintext `DEMO_PASSWORD` without auth | Intentional for the hackathon judge demo panel. Leave `DEMO_PASSWORD` unset in strict non-demo production environments. |
| **M-2** | Process-local in-memory rate limiting (`AnalysisRateLimiter`) | Quotas reset on restart and are not shared across multiple replicas or serverless instances. Move to Redis/Upstash before horizontal scaling. |
| **M-3** | `localStorage` bearer token storage (`briefready.session`) | Acceptable with zero XSS findings today; migrate to `HttpOnly; Secure; SameSite=Lax` cookies + CSRF protection for higher-sensitivity deployments. |
| **M-4** | Synchronous AI extraction inside HTTP requests | Up to 120s budget; works cleanly on Render Web Service, risks gateway timeout on Vercel 60s Hobby/Pro limit. |
| **M-5** | Duplicate `EXTRACTION_FALLBACK_PROVIDER` line in local `backend/.env` | Non-breaking (last value wins), but clean up local `.env`. |
| **M-6** | Single >500 kB JS bundle (`index-BseI3Wxi.js`, `640.45 kB` / `201.46 kB` gzip) | Vite build warning only; non-blocking. |
| **M-7** | Additive startup migrations only (no Alembic rollbacks) | Take Neon branch snapshots / backups before schema updates. |
| **M-8** | Unverified single-invocation full 59/59 Playwright run & full 400-test pytest run post-intake edits | Core 115-test backend subset passed and all 59 Playwright tests passed across baseline + targeted re-runs; run one clean combined CI pass on staging/before release. |

### READY (Verified Working)

- **Misunderstanding Simulator**: Original client wording, 2–3 distinct speculative readings, verbatim quote traceability, ungrounded-expansion rejection, clarification questions, client answer recording, resolution, and automatic staging of Scope Time Machine proposals.
- **Scope Time Machine**: Immutable baseline (`v1`), follow-up message comparison, diff classification, contradiction blocking, impact targets, approve/reject decisions, optimistic version locking (`409`), version history (`v2`, …), and per-version PDF snapshots.
- **Definition of Done**: Grounded acceptance criteria generation, definition editing/approval gate, deliverable linking, evidence metadata/URL attachments (credential-free `http`/`https` only), `not_started` / `in_progress` / `needs_review` / `passed` / `failed` workflow, explicit human sign-off, and scope-change impact flagging.
- **Live AI Integrations**: Both **Google Gemini (`gemini-3.5-flash-lite`)** and **Adaption Labs (`deepseek-v4.1-flash-1017`)** passed live extraction, structured Simulation & DoD schemas, `project_type` context preservation, auth-failure sanitization (`502 upstream_rejected`), and live `gemini` → `adaption` fallback.
- **Four Project Types & Analysis Depth**: All four (`Website`, `Mobile app`, `Dashboard`, `Internal tool`) verified live with Gemini + exact offsets; `quick`/`standard`/`thorough` wired through schemas, prompts, and `request_key` deduplication.
- **Intake File Attachments**: Stateless TXT, DOCX, and text-layer PDF extraction (`pypdf 6.21.4`) verified via pytest, live Gemini `thorough` test, and Playwright E2E. Images/OCR honestly rejected (`422`).
- **Abira Guide & 6-Step Tour**: Original 7-pose artwork intact everywhere; tour, keyboard, mobile sizing, context awareness, and honest missing-fact responses verified.
- **Authentication & Security**: PBKDF2-HMAC-SHA256 (600,000 iterations), SHA-256 session digests, owner-scoped routes (`404` on cross-owner), `Cache-Control: no-store`, sanitized error logging, no real secrets in Git history, zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` in `frontend/src`.
- **Navigation & Responsive UI**: Direct top header (no `Explore` dropdown), zero duplicate links, dark theme/pixel-grid/typography/Abira mascot preserved, 0 overflows across `320`, `360`, `375`, `390`, `430`, `768`, `1024`, `1440`.
- **PostgreSQL / Neon 18.7 Staging Migrations**: All 5 tests in `tests/test_postgres_migrations.py` passed live on isolated schemas (`ep-odd-mud-bif9w4wb`, `sslmode=require`, `channel_binding=require`), covering fresh schema + advisory lock + JSON round-trip, concurrent scope approval serialization (`[200, 409]`), legacy 4-table upgrades (`[False]`/`[True]`), and full cross-feature persistence across restarts + criterion upgrade. Zero leftover temp schemas; `public` untouched; local dev preserved on SQLite.
- **Documentation**: `README.md`, `SYSTEM_ARCHITECTURE.md`, `API_DOCUMENTATION.md`, `DATABASE_DOCUMENTATION.md`, `ENVIRONMENT_VARIABLES.md`, `DEPLOYMENT_GUIDE.md`, `SECURITY_DOCUMENTATION.md`, `TESTING_DOCUMENTATION.md`, `USER_GUIDE.md`, and `INTAKE_AND_ABIRA_UAT_REPORT.md` all created/updated to match actual implemented behavior.

---

## 2. Test Results Summary

| Check | Result | Duration |
| --- | --- | ---: |
| Backend `pytest` (full offline baseline, pre-intake edits) | `389 passed, 5 skipped` | `734.95s` |
| Backend `pytest` (10 core + intake/guide/project-type files, post-edits) | `115 passed` | `197.02s` |
| Frontend `npm run lint` (`oxlint`) | `0 errors, 12 warnings` | `~0.3s` |
| Frontend `npm run build` (`vite build`) | Passed | `1.79s` |
| Playwright `desktop` / `mobile` / `api` (59 tests total) | `47/59` initial → fixed → `7/7` + `5/5` re-runs (**all 59 green**) | — |
| Live Gemini (`gemini-3.5-flash-lite`) | Extraction (`3.89s`), Sim (`2.81s`), DoD (`1.69s`), 4 project types (`1.94–2.98s`), combined PDF+DOCX+TXT (`2.14s`), auth error (`502`) | — |
| Live Adaption (`deepseek-v4.1-flash-1017`) | Extraction (`37.59s`), Sim (`6.58s`), DoD (`6.08s`), auth error (`502`) | — |
| Live fallback (`gemini` → `adaption`) | Passed | `41.68s` |
| Multi-viewport overflow probe (`320–1440`) | 0 overflows, 0 console errors | — |
| Backend `pytest` (DB, migration & auth regression, SQLite) | `11 passed` | `12.09s` |
| PostgreSQL / Neon staging suite (`PostgreSQL 18.7`) | **`5 passed`** | `151.26s` |

---

## 3. Security Audit Summary

- **Git history**: No real API keys or DB passwords found. Old commit `b564be1` contained only synthetic test placeholders (`sk-test*`, `sk-agen*`, `sk-supe*`). No credential rotation required.
- **Passwords & sessions**: PBKDF2-HMAC-SHA256 (600,000 rounds, 16-byte random salt, `hmac.compare_digest`), SHA-256-hashed 32-byte tokens, 8h default expiry.
- **Isolation**: `auth.authorize` enforces ownership on `analysis_id`, `item_id`, `question_id`; child IDs scoped to `analysis_id`; `request_key` includes `owner`.
- **SQLi / XSS**: Parameterized SQLAlchemy queries only; React auto-escaping with zero unsafe DOM sinks; Pydantic `HttpUrl` + no-credentials validator on evidence links.
- **File uploads**: In-memory only, 1 MB limit, extension allowlist, encrypted/large PDF guards, DOCX DTD/ENTITY + bounded read (`2_000_001` bytes) guards, binary-char rejection.
- **Optional hardening backlog**: Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`), `extra="forbid"` on `ProjectUpdate`, owner predicates inside `services/analyses.py`, indexes on `login_sessions.owner` and `clarification_questions.related_item_id`, shared Redis rate limiting.

---

## 4. Recommended Deployment Architecture & Est. Monthly Cost

| Layer | Recommended Service | Est. Cost |
| --- | --- | --- |
| **Frontend SPA** (`frontend/`) | Vercel (uses existing `frontend/vercel.json`) | `$0` (Hobby) |
| **Backend API** (`backend/`) | Render Web Service (uses existing `backend/Procfile`, avoids Vercel 60s timeout) | `$0` (Free, sleeps) or `$7/mo` (Starter, always-on) |
| **PostgreSQL** | Neon Serverless PostgreSQL (pooled URL + `?sslmode=require`, PITR & branching) | `$0` (Free) or `~$19/mo` (Launch) |
| **Evidence / Attachment Storage** | None needed (intake attachments are stateless; DoD evidence is JSON metadata) | `$0` |
| **Custom Domain / TLS** | Managed TLS via Vercel + Render | `$0` TLS (`~$10–15/yr` domain) |

**Total**: **`$0/mo`** (hackathon free tier) or **`~$7/mo`** (recommended always-on demo/launch) or **`~$26/mo`** (with Neon Launch).

---

## 5. Required Production Environment Variables

**Backend:** `DATABASE_URL` (Neon pooled `?sslmode=require`), `CORS_ORIGINS` (exact HTTPS frontend origin JSON array), `EXTRACTION_PROVIDER` (`gemini`), `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `RENDER=true` (on Render).  
**Optional Backend:** `EXTRACTION_FALLBACK_PROVIDER=adaption`, `ADAPTION_API_KEY`, `ADAPTION_MODEL=deepseek-v4.1-flash-1017`, `DEMO_EMAIL`, `DEMO_PASSWORD` (omit to disable demo access), `GUIDE_API_KEY`, `GUIDE_MODEL`.  
**Frontend (build-time):** `VITE_DATA_MODE=api`, `VITE_API_BASE_URL=https://<your-backend-origin>`.

See [`docs/ENVIRONMENT_VARIABLES.md`](ENVIRONMENT_VARIABLES.md) and [`docs/DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md) for step-by-step deployment and rollback instructions.

---

## 6. Final Verdict

**`READY FOR STAGING`**

Do not promote to production until:
1. ~~`test_postgres_migrations.py` passes against a live Neon staging branch (`POSTGRES_STAGING_DATABASE_URL`).~~ **(Done — `5/5 passed` on PostgreSQL 18.7.)**
2. Take a Neon branch snapshot before starting the app against a legacy `public` schema, deploy staging backend + frontend over HTTPS with exact `CORS_ORIGINS` and `VITE_API_BASE_URL` (using the Neon **pooled** URL for runtime), and smoke-test end-to-end (register → brief + attachment → Simulator → Scope Time Machine → Definition of Done → Markdown/PDF export → second-user `404` isolation check).
3. Decide whether `DEMO_PASSWORD` should remain enabled (hackathon judging) or unset (private production).
