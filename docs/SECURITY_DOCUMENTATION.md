# BriefReady Security Documentation

This document summarizes the **implemented security controls**, audit findings, and remaining hardening items in BriefReady.

## Authentication & Session Security (`backend/app/api/auth.py`)

- **Password hashing**: `PBKDF2-HMAC-SHA256` with a random 16-byte per-account salt (`secrets.token_hex(16)`) and **600,000 iterations**. Constant-time verification via `hmac.compare_digest`. Missing accounts still run a dummy PBKDF2 hash to reduce timing differences.
- **Session tokens**: `secrets.token_urlsafe(32)` returned to the client once; only the **SHA-256 digest** is persisted in `login_sessions`. Sessions expire after `SESSION_SECONDS` (default 8 hours / `28800`s) and expired rows are purged on token issuance.
- **Token transport**: Sent via `Authorization: Bearer <token>` (not cookies), eliminating classic CSRF risks on API endpoints. Frontend stores the token in `localStorage` (`briefready.session`).
- **Cache control**: `private_responses` middleware attaches `Cache-Control: no-store` to authenticated responses and all `/api/auth/*` endpoints.
- **Demo isolation**: Each demo login creates a fresh unique `owner` UUID with seeded sample projects; demo accounts receive `403` on AI-generating endpoints and their seeded data is deleted on logout or expiration.

## Authorization & Multi-User Data Isolation

- Every project, item, question, simulation, scope, and Definition of Done router uses `dependencies=[Depends(auth.authorize)]`.
- `auth.authorize` verifies the Bearer session token and enforces that any `analysis_id`, `item_id`, or `question_id` path parameter belongs to `record.owner`, returning `404` (not `403`) on mismatches to avoid resource enumeration.
- All list queries (`GET /api/analyses`) filter explicitly on `Analysis.owner == session.info.get("owner")`.
- All mutating project transactions call `analyses.lock_project(session, analysis_id)`, which filters on both `analysis_id` and `owner`.
- Child identifiers (`submission_id`, `change_id`, `criterion_id`) are queried scoped to the already-authorized `analysis_id`.
- `request_key` deduplication hashes `(owner, project_name, source_text, project_type)`, so identical briefs submitted by two different users remain isolated.

## Secrets & Git History

- API keys and passwords use Pydantic `SecretStr` with `repr=False`.
- `.gitignore` excludes `.env`, `.env.*` (except `!.env.example`), `*.pem`, `*.key`, `*.db`, `*.local`, and `.vercel/`.
- Only `backend/.env.example` and `frontend/.env.example` are tracked in Git.
- Git history scan for real key patterns (`AIza...`, `sk-...`, `adp_...`, `ghp_...`, credentialed `postgresql://` URIs) found **no real leaked credentials**. One historical commit (`b564be1`, since removed) contained only synthetic unit-test placeholders (`sk-test...`, `sk-agen...`, `sk-supe...`).
- **No credential rotation is required** based on this repository audit.

## Input Validation, Injection & XSS Protection

- **SQL injection**: All runtime queries use SQLAlchemy ORM / bound parameters. `migrations.py` uses only static hardcoded table/column names for additive `ALTER TABLE` statements and advisory locks.
- **XSS**: Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval()`, or `new Function` in `frontend/src`. React escapes all rendered text (including client briefs, quotes, AI outputs, notes, and assistant chat).
- **Evidence URL validation**: `EvidenceAttachmentRequest.url` enforces Pydantic `HttpUrl` (only `http:` / `https:`) and rejects URLs containing embedded username/password credentials (`_no_credentials`). Rendered links use `rel="noreferrer"` and `target="_blank"`.
- **Prompt injection defense**: AI prompts explicitly instruct models to treat brief contents as data, disable automatic function calling (`AutomaticFunctionCallingConfig(disable=True)` on Gemini), require verbatim `supporting_quote` verification against `source_text`, reject unsupported numbers/capabilities/client-attribution phrases, and strip directive passages.
- **Request size limits**: `RequestSizeLimitMiddleware` rejects bodies exceeding `MAX_REQUEST_BYTES` (default 1 MiB) with HTTP `413` before JSON parsing, covering both `Content-Length` and chunked transfer encodings.
- **Conversation length limits**: `validate_conversation` enforces `MAX_CONVERSATION_LENGTH` (default 100,000 characters).
- **Safe redirect handling**: Frontend `safeDestination()` restricts post-login `?next=` redirects to same-origin allowlisted app routes.
- **File uploads (intake attachments)**: `POST /api/attachments/extract` processes bytes strictly in memory (`BytesIO`), never stores files on disk or in the database, requires authentication (non-demo), rate-limits to 20/min per `owner`, sets `Cache-Control: no-store`, caps file size at `1,000,000` bytes (1 MB) plus `MAX_REQUEST_BYTES` (1 MiB) at middleware, enforces `.pdf`/`.docx`/`.txt` allowlist, rejects encrypted PDFs and PDFs >50 pages or with page stream >2 MB, rejects DOCX with `<!DOCTYPE`/`<!ENTITY` or `word/document.xml` >2 MB uncompressed (bounded `stream.read(2_000_001)` against spoofed ZIP headers), rejects non-printable binary characters, and rejects unsupported images/OCR with `422`. Extracted text is appended to the owner-isolated `source_text`. Definition of Done evidence remains structured JSON metadata (`label`, `notes`, optional validated `url`).

## CORS & Rate Limiting

- **CORS**: `CORSMiddleware` allows only explicit origins listed in `CORS_ORIGINS` (default localhost only) with `allow_credentials=False`. `CORSMiddleware` wraps the app outermost so error responses retain CORS headers.
- **Rate limiting** (`AnalysisRateLimiter`):
  - Auth endpoints (`/register`, `/login`, `/demo`): 30 requests / 60s per client IP.
  - AI extraction/generation endpoints (`/analyse`, simulation generate, scope submission, DoD generate): `ANALYSIS_RATE_LIMIT` / `ANALYSIS_RATE_WINDOW_SECONDS` (default 10 / 60s per client IP).
  - Assistant endpoint (`/assistant`) and attachment extraction endpoint (`/attachments/extract`): 20 requests / 60s each per `owner`.
  - Proxy-aware client IP extraction parses the rightmost hop of `X-Forwarded-For` only when `RENDER` or `VERCEL` is set and peer IP is private/unknown.

## Sensitive Logging Prevention

- `backend/app/api/errors.py` logs only exception class name, HTTP method, route template path, and stack frame file/line/function names — never exception messages, SQL statements, bound values, or request bodies.
- `gemini.py`, `adaption.py`, and `providers.py` log only HTTP status codes, safe error categories/reasons, schema name, and model name — never raw upstream error text or keys.

## Known Security Considerations & Hardening Backlog

| Severity | Item | Status / Recommendation |
| --- | --- | --- |
| **MEDIUM** | `GET /api/auth/demo` exposes plaintext `DEMO_PASSWORD` without auth | Intentional for the hackathon demo login panel. Leave `DEMO_PASSWORD` unset (or disable the endpoint) in strict non-demo production environments. |
| **MEDIUM** | Process-local in-memory rate limiting | Resets on restart and is not shared across multiple replicas/workers. Move rate limits to Redis/Upstash before scaling horizontally. |
| **MEDIUM** | `localStorage` bearer token storage | Any future XSS vulnerability could read `briefready.session`. Migrate to `HttpOnly; Secure; SameSite=Lax` cookies plus CSRF protection for higher-sensitivity deployments. |
| **LOW** | Missing HTTP security response headers on API responses | Add `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Strict-Transport-Security` (at proxy/TLS edge). |
| **LOW** | Defense-in-depth owner filters inside `services/analyses.py` | `update_project`, `regenerate_deliverables`, `get_analysis`, and `delete_analysis` rely on the router's `auth.authorize` dependency rather than repeating `Analysis.owner == owner` in their own SQL clauses. |
| **LOW** | `ProjectUpdate` schema lacks `extra="forbid"` | Unlike other request schemas, extra keys sent to `PATCH /api/analyses/{id}` are silently ignored rather than rejected with `422`. |
| **LOW** | Password policy minor mismatch | Frontend checks `password.trim().length >= 12` and `password != email`; backend checks `len(password) >= 12`. |
