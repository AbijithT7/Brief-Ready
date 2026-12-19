# BriefReady — Final Live Production Verification Report

**Audit Date:** 2026-12-19  
**Live Frontend:** `https://www.mybriefready.cv/` (apex `https://mybriefready.cv/` → `308` redirect to `www`)  
**Live Backend:** `https://briefready-backend-two.vercel.app`  
**Git Actions / Deployments Performed:** None (local fixes staged only; stopped for final approval per instructions).  
**Final Verdict:** **`READY WITH MINOR LIMITATIONS`**

---

## Executive Summary

BriefReady is **live and functional end-to-end** on the existing Vercel + Neon infrastructure. The previous **CORS blocker is resolved and verified live** under strict TLS verification for both `https://www.mybriefready.cv` and `https://mybriefready.cv` (with untrusted and localhost origins rejected with HTTP `400`, zero wildcard `*`).

All live production UAT workflows passed using isolated disposable synthetic accounts (all created synthetic briefs were deleted and accounts logged out afterward):
- Registration, `/me`, logout (`401` after revoke), re-login, and brief-list persistence.
- TXT, DOCX, and PDF attachment extraction (`200`, `Cache-Control: no-store`); PNG image rejection (`422` clear message).
- All **4 project types** (`Website`, `Mobile app`, `Dashboard`, `Internal tool`) and all **3 analysis depths** (`quick`, `standard`, `thorough`).
- **Scope Time Machine** (`v1` published `201`), **Misunderstanding Simulator** (`200`, 2 interpretations in `13.57s`), **Definition of Done** (`200`, `10.39s` on concrete Mobile app requirement; see note below on strict `502` anti-hallucination rejection on fragmentary Website requirement).
- **Markdown** (`200`) and **PDF** (`200`, valid `%PDF-`, 809 KB) exports.
- **Abira assistant**: all 6 API prompts (`200`), grounded accurately, refused to invent missing fact (`"What is the zebra code?"`), and confirmed production uses **deterministic `guide.py` fallback** (`GUIDE_API_KEY` / `GUIDE_MODEL` unset or inactive).
- **Cross-owner isolation**: all **7** unauthorized cross-user requests returned **`404`**.
- **Live frontend Playwright audit**: `8 routes × 8 viewports` (`320`–`1440px`, 64 checks) → **`0` overflows**, **`0` console errors**, **`0` failed requests**, all **6 Abira tour steps** and **5 rendered tour mascot poses** loaded cleanly.

Three safe local hardening changes are **staged locally (not yet committed, pushed, or deployed)**:
1. `backend/vercel.json`: raised `maxDuration` from `60` to `150` seconds to cover the full 120s AI processing budget under Vercel Fluid Compute (Hobby cap is `300s`).
2. `frontend/vercel.json`: added `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and a scoped `Content-Security-Policy` (tested locally against built `frontend/dist` with zero WebGL/font/Abira/CSP breakage).
3. `backend/app/main.py`: added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy` to API responses (`16/16` backend regression tests pass).

---

## 1. Live CORS & Infrastructure Verification (Strict TLS)

| Check | Target / Origin | Result |
| --- | --- | --- |
| Frontend HTTPS | `GET https://www.mybriefready.cv/` | **`200 OK`** (`Server: Vercel`, edge `bom1`, `HSTS: max-age=63072000`) |
| Apex redirect | `GET https://mybriefready.cv/` | **`308`** → `https://www.mybriefready.cv/` |
| SPA fallback | `GET https://www.mybriefready.cv/workspace` | **`200 OK`** |
| Backend liveness | `GET /api/health` | **`200 OK`** `{"status":"ok"}` (`Server: Vercel`, `bom1::iad1`, `HSTS: max-age=63072000; includeSubDomains; preload`) |
| Backend readiness | `GET /api/ready` | **`200 OK`** `{"status":"ok"}` |
| HTTP → HTTPS | `http://briefready-backend-two.vercel.app/api/health` | **`308`** → HTTPS |
| Auth gate | `GET /api/analyses` (unauthenticated) | **`401`** `{"detail":"Please sign in to continue."}` |
| Demo metadata | `GET /api/auth/demo` | **`200 OK`**, `email: judge@briefready.example`, **`password_set: false`** (`Cache-Control: no-store`) |
| **CORS preflight (`www`)** | `OPTIONS /api/analyse`, `/api/auth/login`, `/api/attachments/extract` (`Origin: https://www.mybriefready.cv`) | **`200 OK`**, `ACAO: https://www.mybriefready.cv`, `Vary: Origin, ...` |
| **CORS preflight (apex)** | `OPTIONS /api/analyse`, `/api/auth/login` (`Origin: https://mybriefready.cv`) | **`200 OK`**, `ACAO: https://mybriefready.cv`, `Vary: Origin, ...` |
| **CORS negative tests** | `OPTIONS /api/analyse` (`evil.example`, `localhost:5173/5187/3000`, `briefready.vercel.app`, `brief-ready.vercel.app`) | **`400`**, `ACAO: None` (no wildcard `*`) |
| **CORS simple GETs** | `GET /api/health` & `/api/analyses` with `www`/`apex`/`evil`/no-origin | Exact origin echoed for `www` & `apex`; `ACAO: None` for `evil` & no-origin; `Vary: Origin` present |

---

## 2. Actual Hosting Architecture & Timeout Resolution

| Layer | Actual Host | Region / Configuration |
| --- | --- | --- |
| **Frontend SPA** | **Vercel** (`https://www.mybriefready.cv/`) | Edge `bom1`, `frontend/vercel.json` (SPA rewrites + staged local security headers & CSP) |
| **Backend API** | **Vercel Python Serverless** (`https://briefready-backend-two.vercel.app`) | Serverless region `iad1` (US East), `backend/vercel.json` (live: `maxDuration: 60`; **local staged: `maxDuration: 150`**) |
| **Database** | **Neon Serverless PostgreSQL** | Staging verified on `ep-odd-mud-bif9w4wb` (**PostgreSQL 18.7**, `ap-southeast-1`); prod `/api/ready` returns `200` and created records persist across requests |
| **File / Evidence Storage** | Stateless / JSON metadata | Intake PDF/DOCX/TXT bytes processed in memory only; DoD evidence stored as JSON metadata |

### Timeout Resolution Decision: **Keep Vercel (No Render Migration Required)**

Vercel's **Fluid Compute** runtime (enabled by default for Python/FastAPI projects) supports a **300-second default and maximum duration on the Hobby plan** (and up to `800s` on Pro/Enterprise). The backend's existing `backend/vercel.json` artificially capped `maxDuration` at **`60` seconds**, cutting off requests before `ADAPTION_TIMEOUT_SECONDS=75` and `EXTRACTION_TOTAL_TIMEOUT_SECONDS=120`.

- **Local fix applied:** Raised `backend/vercel.json` `maxDuration` from **`60` → `150`** (full 120s AI budget + 30s cold-start/DB/serialization headroom), retaining existing Vercel hosting with zero extra cost or infrastructure duplication.
- **Note:** Only recommend moving to Render (`backend/Procfile`) if Fluid Compute is explicitly disabled on the Vercel project (which would revert Hobby to a 60s hard cap). Note also that Vercel proxy/gateway timeouts around 120s can still apply on non-streaming responses, which matches `EXTRACTION_TOTAL_TIMEOUT_SECONDS=120`.
- **Performance observation (non-blocking):** Live deterministic Abira replies took `5.54s`–`6.14s` each because the backend runs in `iad1` (US East) while Neon staging is in `ap-southeast-1` (Singapore) with `NullPool` opening fresh connections per invocation. Moving the Vercel backend region closer to Neon (e.g., `sin1`) is an optional future optimization.

---

## 3. Deployed Version vs. Local Working Tree

- **Already live on `https://www.mybriefready.cv/`**: commit `eb7bf19` (`index-DOPfJ2BE.js`, `index-C-0QU0rB.css`), including `/api/attachments/extract`, `analysis_depth`, Misunderstanding Simulator, Scope Time Machine, Definition of Done, transparent scroll-aware overlay header (`is-overlay` / `is-scrolled`), `.type-option-input` radio overlay, centered `.intake-attachment-limits` spacing, mobile nav fix, `signedOut` redirect fix, and Abira.
- **Staged locally (uncommitted, NOT yet deployed):**
  - `backend/vercel.json` — `maxDuration: 60` → `150`
  - `frontend/vercel.json` — security headers + CSP
  - `backend/app/main.py` — API security headers in `private_responses`
  - `frontend/tests/api.spec.js:1441-1442` — strict-mode duplicate-reply selector fix for test #59
  - Updated docs (`DEPLOYMENT_GUIDE.md`, `FINAL_PRE_LAUNCH_REPORT.md`, `SYSTEM_ARCHITECTURE.md`, `TESTING_DOCUMENTATION.md`, `FINAL_PRODUCTION_VERIFICATION_REPORT.md`)

---

## 4. PostgreSQL Verification Status

- **Staging (`B-1`, resolved earlier):** All **5/5** tests in `backend/tests/test_postgres_migrations.py` passed against **Neon PostgreSQL 18.7** (`ep-odd-mud-bif9w4wb`, `neondb`, `sslmode=require`, `channel_binding=require`, `151.26s`). Not re-run because no database schema/migration code changed.
- **Production runtime verification:** `GET /api/ready` returned `200`, synthetic account registration/logout/re-login persisted properly, and `GET /api/analyses` returned the newly created brief across separate serverless requests — proving non-ephemeral database persistence.
- **Manual dashboard confirmation still needed:** Confirm in Vercel/Neon that production `DATABASE_URL` uses Neon's **pooled** (`-pooler`) hostname, is isolated from staging, sets `VERCEL=1` (enables `NullPool` + `X-Forwarded-For` parsing in `rate_limit.py`), and has desired PITR backup retention enabled.

---

## 5. Live Production UAT Results (Strict TLS, Disposable Accounts)

| Workflow | Live Result | Latency / Details |
| --- | --- | --- |
| Register (`POST /api/auth/register`) | **`200 OK`** | `3.46s`, `Cache-Control: no-store` |
| Session check (`GET /api/auth/me`) | **`200 OK`** | Email matches registered user |
| Logout → revoked check → re-login | **`204` → `401` → `200`** | Session invalidation confirmed |
| Attachment: TXT (`notes.txt`) | **`200 OK`** | Extracted cleanly, `Cache-Control: no-store` |
| Attachment: DOCX (`spec.docx`) | **`200 OK`** | Extracted cleanly |
| Attachment: PDF (`brd.pdf` from export) | **`200 OK`** | Extracted cleanly |
| Attachment: PNG rejected (`pic.png`) | **`422`** | Clear message: `"Attach a text PDF, DOCX, or UTF-8 TXT file. Images and OCR are unsupported."` |
| **Website (`standard`)** extraction | **`201 Created`** | `9.8s` (6 items, 3 vague terms, 4 questions) |
| **Mobile app (`quick`)** extraction | **`201 Created`** | `8.69s` (4 items, 1 vague term, 2 questions) |
| **Dashboard (`standard`)** extraction | **`201 Created`** | `15.12s` (3 items, 1 vague term, 1 question) |
| **Internal tool (`thorough`)** extraction | **`201 Created`** | `7.84s` (6 items, 0 vague terms, 1 question) |
| Markdown export | **`200 OK`** | `# Audit Northline UAT` heading present |
| PDF export | **`200 OK`** | Valid `%PDF-` (`809,168` bytes) |
| Accept confirmed requirement | **`200 OK`** | Saved cleanly |
| Scope Time Machine baseline `v1` | **`201 Created`** | `version: 1` published |
| Misunderstanding Simulator | **`200 OK`** | 3 candidates, generated 2 interpretations (`13.57s`) |
| **Definition of Done (concrete req)** | **`200 OK`** | Mobile app brief (`10.39s`), grounded with exact verbatim `evidence_quote` |
| **Definition of Done (fragment req)** | **`502`** (anti-hallucination) | Website brief's first extracted item was fragment `"with a project gallery"` (`7.8s`); `definition_of_done.py:153-154` strictly rejects checks that fail grounding without `clarification_needed`. Not a crash/outage, though extraction fragment wording warrants future polish. |
| Cross-owner isolation (User 2) | **`7/7 → 404`** | `get_analysis`, `export_md`, `export_pdf`, `scope_versions`, `simulations`, `dod_criteria`, `assistant` all returned `404` |
| Brief list persistence (`GET /api/analyses`) | **`200 OK`** | Created brief persisted across requests |
| Synthetic teardown | **`200` / `204`** | All 4 synthetic briefs deleted and both accounts logged out |

### Live Frontend Playwright Audit (`https://www.mybriefready.cv/`)

- **Responsive viewports:** `320, 360, 375, 390, 430, 768, 1024, 1440` × 8 routes (`/`, `/login`, `/register`, `/library`, `/example`, `/example?view=terms`, `/example?view=questions`, `/example?view=deliverables` = 64 checks) → **`overflows: []`**.
- **Console / network errors:** **`consoleErrors: []`**, **`failedRequests: []`**.
- **Abira UI & 6-step tour:** Dialog opened cleanly (`abiraVisible: true`), all **6 tour steps** traversed:
  1. `"Start with the client message"`
  2. `"Review confirmed, unclear & missing"`
  3. `"Misunderstanding Simulator"`
  4. `"Ask intelligent follow-up questions"`
  5. `"Scope Time Machine"`
  6. `"Definition of Done"`
- **Abira mascot poses:** `tourPosesOk: true` (5 unique tour poses loaded cleanly: `welcome`, `analysing`, `thinking`, `speaking`, `success`; all 7 PNG assets verified locally in `frontend/src/assets/briefly/`: `analysing`, `confused`, `idle`, `speaking`, `success`, `thinking`, `welcome`).

---

## 6. Abira AI Verification (Phase 3 — Live)

| Prompt | Status | Latency | Behavior |
| --- | --- | ---: | --- |
| `"Explain requirements"` | `200` | `6.14s` | Returned structured requirement bullets with exact source quotes |
| `"Explain ambiguous wording"` | `200` | `5.99s` | Quoted `"responsive"` and `"modern"` with clarification questions |
| `"Explain scope changes"` | `200` | `5.73s` | Correctly cited approved scope version 1 (1 requirement) |
| `"Explain Definition of Done"` | `200` | `5.54s` | Correctly stated v1 has no saved DoD checks yet |
| `"What is the zebra code?"` | `200` | `5.78s` | Refused to invent facts (`"I couldn't find that detail in this brief..."`) |
| `"Summarize the gallery and contact form"` | `200` | `5.64s` | Returned `"Here is the related information saved in this brief:\n- ..."` |

**Finding:** Production Abira is using the **deterministic grounded fallback** in `backend/app/services/guide.py` rather than live Gemini phrasing, indicating `GUIDE_API_KEY` and/or `GUIDE_MODEL` are either unset on Vercel or falling back silently. Responses remain accurate, grounded, and non-hallucinating.

---

## 7. Previously Completed Local Regression Suite (Unchanged Code Not Re-Run)

| Suite | Result | Duration |
| --- | --- | ---: |
| Backend `pytest` (full offline suite) | **`401 passed, 5 skipped`** | `470.24s` |
| Neon PostgreSQL 18.7 (`test_postgres_migrations.py`) | **`5 passed`** | `151.26s` |
| SQLite DB / migration / auth regression | **`11 passed`** | `12.09s` |
| Targeted backend regression (after `main.py` header edits) | **`16 passed`** | `9.91s` |
| Playwright E2E (`--workers=1` uninterrupted + #59 fix) | **`58/59` + `1/1`** | `9.2m` + `6.7s` |
| Frontend `oxlint` / `vite build` | **`0 errors, 12 warnings` / passed** | `223ms` / `1.29s` |
| Local CSP verification (`verify_csp_local.mjs` against `frontend/dist`) | **Passed** (`0` unexpected CSP violations; WebGL `1080×630`, `Space Grotesk Variable`, Abira images all loaded; blocked non-allowlisted loopback API as intended) | — |

---

## 8. Production Security Review

| Area | Status | Notes |
| --- | --- | --- |
| **CORS** | **VERIFIED** | Exact origins `https://www.mybriefready.cv` & `https://mybriefready.cv` only; no wildcard `*`; untrusted/localhost origins rejected (`400`). |
| **HTTPS / HSTS** | **VERIFIED** | Strict TLS passes on both hosts; HSTS enabled (`max-age=63072000`; backend adds `includeSubDomains; preload`); HTTP `308` → HTTPS. |
| **Security Headers & CSP** | **STAGED LOCALLY** | Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` to both `frontend/vercel.json` and `backend/app/main.py`, plus tested CSP on `frontend/vercel.json`. **Not yet live until deployed.** |
| **Demo Credentials** | **SAFE** | `DEMO_PASSWORD` is unset on prod (`password_set: false`), disabling one-click demo access. Note: if enabled later, `GET /api/auth/demo` intentionally returns it publicly for isolated ephemeral demo sessions. |
| **Owner Isolation & Sessions** | **VERIFIED** | `7/7` cross-user requests returned `404`; logout revokes session immediately (`401`); `Cache-Control: no-store` confirmed on auth & attachment responses. |
| **Rate Limiting** | **MEDIUM** | `AnalysisRateLimiter` is in-memory per Python serverless instance — limits are **not** shared across concurrent Vercel invocations or cold starts. Consider Vercel WAF/Firewall rules if abusive traffic occurs. |
| **External AI Privacy** | **MEDIUM** | Brief text and extracted attachment text are sent to Google Gemini (and Adaption Labs if configured as fallback). Add a concise intake privacy disclosure before onboarding real clients. |
| **Secrets & Git History** | **VERIFIED** | No real secrets in Git history; `SecretStr` used; sanitized error responses verified. |
| **Backups / Recovery** | **MANUAL CHECK** | Confirm Neon PITR history window and snapshot policy in the Neon console. |

---

## 9. Remaining Manual Actions (After Your Approval)

1. **Approve commit, push, and Vercel redeploy** for the staged local hardening fixes:
   - `backend/vercel.json` (`maxDuration: 150`)
   - `frontend/vercel.json` (security headers + CSP)
   - `backend/app/main.py` (API security headers)
   - `frontend/tests/api.spec.js:1441` (test #59 selector fix)
   - Updated docs
2. **Post-deploy quick check:** Confirm Fluid Compute is enabled on `briefready-backend-two` (if `maxDuration: 150` succeeds on deploy, it is), and confirm response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Content-Security-Policy`) appear on `https://www.mybriefready.cv/` and `https://briefready-backend-two.vercel.app/api/health`.
3. **Vercel / Neon dashboard checks:** Verify production `DATABASE_URL` uses Neon's **`-pooler`** hostname (separate from staging), `VERCEL=1` is set, and PITR backups are enabled.
4. **Optional configuration choices:**
   - Set `GUIDE_API_KEY` + `GUIDE_MODEL` on Vercel backend if Gemini-phrased Abira summaries are desired (currently deterministic fallback works accurately).
   - Set a strong random `DEMO_PASSWORD` on Vercel backend only if hackathon judges need the one-click Demo Credentials button.
   - Optionally move Vercel backend function region closer to Neon (`sin1`) to cut ~4–5s of cross-region DB round-trip latency per request.
   - Consider tightening Gemini extraction prompt or DoD error messaging for short fragmentary requirements (`"with a project gallery"`).

---

## 10. Final Verdict

**`READY WITH MINOR LIMITATIONS`**

The live hosted application passed CORS verification, strict TLS checks, live end-to-end backend UAT across all 4 project types / 3 depths / attachments / exports / Scope Time Machine / Misunderstanding Simulator / Definition of Done / Abira / cross-owner `404` isolation, and a clean 64-check live Playwright responsive & Abira tour audit. Once you approve deploying the staged `maxDuration: 150` and security-header/CSP changes (and complete the quick Vercel/Neon dashboard checks above), BriefReady will be ready for production release.
