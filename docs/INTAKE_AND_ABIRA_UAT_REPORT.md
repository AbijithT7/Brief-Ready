# BriefReady — Intake Polish, Functionality Audit & Abira UAT Report

**Date:** 2026-12-19  
**Scope:** Continuation and completion of Codex's uncommitted intake, attachment, project-type, Abira, and header navigation work, plus regression verification. No deployment performed.

---

## 1. UI Improvements (Intake Composer)

The intake composer (`MosaicPromptTemplate.tsx`, `BriefComposer.jsx`, `composer.css`) was audited and refined while preserving the approved dark theme and BriefReady visual identity:

- **Segmented project-type selector**: All four options (`Website`, `Mobile app`, `Dashboard`, `Internal tool`) now sit inside a cohesive 4-column desktop / 2-column mobile segmented container with icons, subtle hover/selected transitions (`prefers-reduced-motion` respected), and focus-visible rings.
- **Aligned options & grouped actions**: `Load example` and the `Analysis depth` selector (`Quick scan`, `Standard`, `Thorough`) sit aligned in `.mpt-toolbar-options` / `.intake-options`; `Attach files` and `Analyse request` are visually grouped inside `.mpt-toolbar-submit` / `.composer-cta-group`.
- **Attachment UI & honest limits**: `IntakeAttachments.jsx` renders clear inline limit copy (`Text PDFs, DOCX and TXT files are supported up to 1 MB each. Add up to four files.`), file chips with remove buttons, and live progress feedback (`Reading attachment 1 of N…` → `Analysing request…`).
- **Typography & responsive fixes**: Fixed a typo in `MosaicPromptTemplate.tsx` default progress label (`"Analysing request?"` → `"Analysing request…"`), replaced the overflowing `.sr-only` radio input with a full-area `.type-option-input` overlay, and added `flex-wrap: wrap` + compact padding under `380px` so `.mpt-toolbar-submit` fits inside `320px` viewports.

## 2. Project-Type Functionality Results (Live Gemini Verified)

All four project types were tested live against **Gemini (`gemini-3.5-flash-lite`)** with distinct, realistic client requests (`analysis_depth="standard"`), plus unit tests verifying `project_type` and `analysis_depth` reach the provider as context without fabricating requirements:

| Project Type | Sample Request | Latency | Confirmed | Unclear | Missing | Vague Terms | Questions | Exact Offsets |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | :---: |
| **Website** | Alder Bakery Website (pages, menu, catering form, exclusion, photo dependency, open budget) | `2.98s` | 4 | 2 | 1 | `responsive`, `modern` | 5 | Yes |
| **Mobile app** | StrideRun Mobile App (GPS, push notifications, offline sync, open iOS/Android choice, exclusion) | `2.34s` | 5 | 1 | 0 | `fast` | 2 | Yes |
| **Dashboard** | HarborOps Fleet Dashboard (live locations, fuel spend, alerts, CSV export, telematics API, TBD KPI owner) | `2.65s` | 5 | 1 | 0 | `quickly` | 2 | Yes |
| **Internal tool** | Northport Approval Desk (finance PO review >$2,500, vendor quotes, audit log, SSO, ERP exclusion) | `1.94s` | 4 | 0 | 0 | *(none)* | 0 | Yes |

- **Distinctness & persistence**: `test_project_type.py` (13 tests, all passed) verifies `Website` default, all 4 types persist independently with distinct `request_key`s, invalid types are rejected before AI calls (`422`), and `analysis_depth` (`quick`/`standard`/`thorough`) changes the live provider instruction and retry identity.
- **Cross-feature compatibility**: Core backend regression tests (`test_simulation.py`, `test_scope_history.py`, `test_definition_of_done.py`, `test_workflow.py`, `test_markdown_export.py`) and Playwright `api.spec.js` confirm all three flagship features and Markdown/PDF exports persist cleanly.

## 3. File Attachment Functionality Results

Stateless attachment extraction is implemented via `POST /api/attachments/extract` (`backend/app/services/attachments.py`, `pypdf 6.21.4`) and `frontend/src/components/IntakeAttachments.jsx`.

| Format / Case | Supported? | Verified Behavior |
| --- | :---: | --- |
| **TXT (UTF-8 / UTF-8-SIG)** | Yes | Extracts verbatim text, preserves newlines and non-ASCII characters (e.g., `café`). |
| **DOCX** | Yes | Parses `word/document.xml` including tables, tabs, and line breaks. Rejects `<!DOCTYPE`/`<!ENTITY` and >2 MB uncompressed XML (hardened with bounded `stream.read(2_000_001)`). |
| **Text PDF** | Yes | Extracts selectable text (`pypdf`, `strict=True`), rejects encrypted PDFs, >50 pages, and >2 MB page streams. |
| **Images (PNG/JPG/etc.)** | **No** | Explicitly rejected with `422`: *"Attach a text PDF, DOCX, or UTF-8 TXT file. Images and OCR are unsupported."* |
| **Scanned PDF (no text layer)** | **No** | Explicitly rejected with `422`: *"A PDF page has no selectable text. Use a text PDF or paste its text. OCR is unavailable."* |
| **Corrupted / empty / >1 MB / binary** | Rejected | Returns clear `422` errors explaining why (never silently ignored). |
| **Multiple attachments + typed text** | Yes | Combined sequentially as `[Attachment N: filename]\n<text>` inside `source_text`. Live Gemini `thorough` test extracted facts from both DOCX and TXT attachments with **100% exact offsets** and **zero `[Attachment N: ...]` label leakage** into evidence quotes. |
| **Privacy & isolation** | Yes | Raw file bytes are processed in memory (`BytesIO`), never persisted on disk or DB, rate-limited (20/min per owner), demo-blocked (`403`), `Cache-Control: no-store`, and resulting `source_text` is owner-isolated (`404` to other users). |
| **Loading / error UI** | Yes | Shows `Reading attachment X of Y…` → `Analysing request…`, plus clear inline error naming the failing file. Mock mode explicitly explains attachment extraction requires a connected workspace. |

## 4. Abira Testing Results

- **Original artwork preserved**: Every Abira reference (`AuthFrame.jsx`, `BrieflyCallout.jsx`, `BrieflyChat.jsx`, `BrieflyContext.jsx`) routes exclusively through `BrieflyAvatar.jsx`, which loads the original 7 PNG poses from `frontend/src/assets/briefly/` (`welcome`, `speaking`, `thinking`, `analysing`, `success`, `idle`, `confused`).
- **6-step tour & interactions**: Verified on **desktop** and **mobile** in Playwright (`Abira uses the shared artwork and guides through all six tour steps`, `Abira chat sizes to its welcome content and replaces the launcher`, `Phase 1 Abira fits supported widths and responds to keyboard and reduced motion`, `Abira shows the tour and keeps mobile workspace actions reachable`, `Abira shows a typing indicator while a saved brief reply is pending`).
- **Project-aware backend answers (`backend/app/services/guide.py`)**: Verified by `test_intake_guide.py` and `api.spec.js`:
  - Explains saved **requirements** (with status & source quotes).
  - Explains **ambiguous wording** and open **clarification questions**.
  - Explains **Scope Time Machine** baseline & pending/approved **scope changes**.
  - Explains **Definition of Done** checks, statuses, and expected results.
  - Honestly responds *"I couldn't find that detail in this brief."* when asked about missing/unrelated facts (does not hallucinate).
- **Draft-stage context (`NewBrief.jsx` + `BrieflyContext.jsx`)**: Passes live `draft` (`project_type`, etc.) into Abira context so draft-check guidance adapts to `Website`, `Mobile app`, `Dashboard`, and `Internal tool`.

## 5. Navigation Changes (Removed `Explore` / See More Dropdown)

- Removed `<details className="global-header-explore">` and its dropdown JS state from `GlobalHeader.jsx` and `GlobalHeader.css`.
- Top header now directly exposes: **Workspace**, **Brief Library**, **Example brief**, and **How it works** (when signed out), plus right-aligned **Start a Brief** (personal accounts) / **Sign in** & **Sign up** (guests), and **AccountMenu** (`Account Settings`, `Sign out`) positioned outside `.global-header-panel` so mobile keeps account controls accessible beside the hamburger toggle.
- Active route state uses `active` + `aria-current="page"` / `"location"`. Zero duplicate links.
- Verified on `1440`, `1024`, `768`, `390`, and `320` widths (desktop + mobile Playwright header test + `TEST E`).

## 6. Bugs Discovered & Fixed

| Bug | Impact | Fix |
| --- | --- | --- |
| `.sr-only` radio `<input>` inside `.type-option` expanded past viewport (`1728px` on `1440px`, `471px` on `390px`) and intercepted clicks | **High** — horizontal overflow on `/new` at desktop & mobile; Playwright `.check()` failed | Replaced `.sr-only` with `position: relative` on `.type-option` and full-box invisible `.type-option-input` overlay in `BriefComposer.jsx` & `composer.css`. |
| `.mpt-toolbar-submit` overflowed at `320px` (`313.67px` vs `289px`) | **Medium** — mobile button overflow on narrow phones | Added `flex-wrap: wrap` and compact button padding under `380px` in `composer.css`. |
| `/account` sign-out redirect race | **Medium** — signing out from `/account` flashed/landed on `/login?next=%2Faccount` instead of `/login` with signed-out notice | Set `signedOut: true` in `AuthContext.logout()` and redirected cleanly to `/login` (`state: { signedOut: true }`) in `ProtectedRoute.jsx`. |
| Unbounded DOCX XML read in `attachments.py` | **Medium (Security)** — spoofed ZIP central-directory `file_size` could bypass header check | Added bounded `with archive.open(entry) as stream: data = stream.read(2_000_001)` check. |
| Encoding typo in `MosaicPromptTemplate.tsx` default `progress` prop | **Low** — showed `"Analysing request?"` instead of `"Analysing request…"` | Fixed to `"Analysing request…"`. |
| Stale Playwright selectors (`api.spec.js` & `review.spec.js`) | **Test suite** — outdated `aria-checked`, `Explore`/`Outputs`, `Open menu`, single loading status, `sessionStorage`, and `Close Abira AI assistant` assertions | Updated selectors without weakening assertions. |

## 7. Remaining Limitations

- **Images and scanned PDFs (OCR)** are intentionally unsupported and return clear `422` errors.
- **Attachment extraction requires connected API mode** (`VITE_DATA_MODE=api`); mock mode refuses attachments honestly.
- **`guide.py` AI polish**: `GUIDE_API_KEY` is unset in local `backend/.env`, so Abira uses grounded deterministic fact formatting rather than Gemini phrasing (still accurate and hallucination-free).
- **Large Vite bundle warning**: `index-BseI3Wxi.js` is `640.45 kB` (`201.46 kB` gzip); consider code-splitting later.
- **Local DB is SQLite**: PostgreSQL/Neon staging verification remains pending (`POSTGRES_STAGING_DATABASE_URL` unset).

## 8. Test Results Summary

- **Targeted backend `pytest`**: `115 passed` (`197.02s`) — includes `test_intake_attachments.py`, `test_intake_guide.py`, `test_project_type.py`, `test_analyses_api.py`, `test_backend_hardening.py`, `test_definition_of_done.py`, `test_scope_history.py`, `test_simulation.py`, `test_markdown_export.py`, `test_workflow.py`.
- **Full backend `pytest` (baseline prior to intake additions)**: `389 passed, 5 skipped` (`734.95s`).
- **Frontend lint (`oxlint`)**: `0 errors, 12 warnings`.
- **Frontend production build (`vite build`)**: Passed (`1.79s`).
- **Playwright E2E**: All **59 tests verified green** across initial run (`47 passed`), targeted re-run (`7 passed`), and sequential `--workers=1` re-run (`5 passed`).
- **Live Gemini 4-project-type + combined PDF/DOCX/TXT test**: All **5/5 passed** with exact offsets and no label leakage.
