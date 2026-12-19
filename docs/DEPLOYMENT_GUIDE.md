# BriefReady Deployment Guide

> [!IMPORTANT]
> BriefReady is **already deployed** on **Vercel** (frontend: `https://www.mybriefready.cv/`, backend: `https://briefready-backend-two.vercel.app`, region `iad1`) with **Neon PostgreSQL**. See [`docs/FINAL_PRODUCTION_VERIFICATION_REPORT.md`](FINAL_PRODUCTION_VERIFICATION_REPORT.md) for live audit status — notably, **`CORS_ORIGINS` must include `https://www.mybriefready.cv`**, and Vercel's `maxDuration: 60` should be matched by lowering `EXTRACTION_TOTAL_TIMEOUT_SECONDS <= 55` / `ADAPTION_TIMEOUT_SECONDS <= 40` (or moving the backend to Render Web Service).

## Recommended Hosting Architecture

| Component | Recommended Option (Hackathon / Launch) | Alternative | Est. Monthly Cost |
| --- | --- | --- | --- |
| **Frontend SPA** (`frontend/`) | **Vercel** (static Vite build, SPA rewrite already in `frontend/vercel.json`) | Netlify / Cloudflare Pages | **$0** (Hobby) / ~$20 (Pro team) |
| **Backend API** (`backend/`) | **Render Web Service** (persistent FastAPI process via `backend/Procfile`, supports 120s AI timeouts & connection pooling) | Vercel Python Serverless (`backend/vercel.json`, capped at 60s `maxDuration`!) or Railway/Fly.io | **$0** (Render Free — cold starts/sleeps) or **$7/mo** (Render Starter — always-on, no cold starts) |
| **Database** | **Neon Serverless PostgreSQL** (pooled URL for app runtime, `?sslmode=require`, PITR & branching) | Render Managed PostgreSQL | **$0** (Neon Free tier) or **~$19/mo** (Neon Launch for higher compute/history) |
| **Custom Domain + HTTPS** | Managed TLS via Vercel + Render (Cloudflare DNS optional) | — | **$0** TLS (~$10–$15/yr domain) |
| **File / Evidence Storage** | **None required today** (evidence attachments are JSON metadata + URLs in PostgreSQL) | S3/R2 only if binary uploads are added later | **$0** |

**Total estimated recurring cost**:
- **Hackathon / low traffic**: **$0/month** (Vercel Hobby + Render Free + Neon Free) — expect cold-start delays on Render Free after 15 min idle.
- **Reliable live demo / production launch**: **~$7/month** (Vercel Hobby + Render Starter + Neon Free) or **~$26/month** (with Neon Launch).

> [!WARNING]
> **Why Render (or Railway/Fly.io) is preferred over Vercel Serverless for `backend/`:**
> `backend/vercel.json` sets `maxDuration: 60`, while `EXTRACTION_TOTAL_TIMEOUT_SECONDS=120` and `ADAPTION_TIMEOUT_SECONDS=75`. Live Adaption extraction measured **43.8s** on a short brief and can exceed 60s on larger briefs or during fallback retries. Additionally, Vercel serverless functions cannot share in-memory rate limits across concurrent cold starts.

## Frontend Build & Deployment (`frontend/`)

1. Root directory: `frontend`
2. Build command: `npm ci && npm run build`
3. Output directory: `dist`
4. SPA rewrite rule: already configured in `frontend/vercel.json`:
   ```json
   {
     "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
   }
   ```
5. Set environment variables in the host **before building**:
   - `VITE_DATA_MODE=api`
   - `VITE_API_BASE_URL=https://<your-backend-origin>` (no trailing slash)

## Backend Build & Deployment (`backend/`)

### Option A: Render Web Service (Recommended)

1. Root directory: `backend`
2. Runtime: Python (`backend/.python-version` pins `3.14` — verify platform support; confirm exact runtime version in build logs)
3. Build command: `pip install -r requirements.txt`
4. Start command (matches `backend/Procfile`):
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port $PORT
   ```
5. Health check path: `/api/ready` (checks DB connectivity) or `/api/health` (liveness).
6. Required environment variables:
   - `DATABASE_URL=<neon-pooled-postgresql-url>?sslmode=require`
   - `CORS_ORIGINS=["https://<your-frontend-origin>"]` (exact origin, HTTPS)
   - `EXTRACTION_PROVIDER=gemini`
   - `GEMINI_API_KEY=<secret>`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - Optional fallback: `EXTRACTION_FALLBACK_PROVIDER=adaption`, `ADAPTION_API_KEY=<secret>`, `ADAPTION_MODEL=deepseek-v4.1-flash-1017`
   - `DEMO_EMAIL=judge@briefready.example`
   - `DEMO_PASSWORD=<strong-random-password>` (or leave unset to disable demo login)
   - `RENDER=true` (enables proxy-aware `X-Forwarded-For` client IP resolution)

### Option B: Vercel Python Serverless

- Already configured via `backend/vercel.json` (`includeFiles: "app/assets/**"` bundles DejaVu fonts and PDF logo; `maxDuration: 60`).
- `backend/app/database.py` automatically switches SQLAlchemy to `NullPool` when `VERCEL` is set.
- Lower `EXTRACTION_TOTAL_TIMEOUT_SECONDS` to `<= 55` and `ADAPTION_TIMEOUT_SECONDS` to `<= 45` if deploying the backend on Vercel so requests return controlled `504` errors instead of abrupt gateway timeouts.

## PostgreSQL / Neon Setup

1. Create a Neon project and database (choose a region close to your backend host).
2. Enable SSL (`?sslmode=require` in `DATABASE_URL`).
3. Use the **pooled** connection string (`-pooler` hostname) for the deployed application.
4. Keep the **direct** connection string only for running isolated schema migration tests (`POSTGRES_STAGING_DATABASE_URL` in `backend/tests/test_postgres_migrations.py`) or manual backups.
5. On first startup, `lifespan` calls `migrate(engine, initialize=True)` inside a PostgreSQL advisory lock (`pg_advisory_xact_lock(728391)`) to create all tables and indexes idempotently.

## HTTPS & Domain Configuration

- Always serve both frontend and backend over **HTTPS**.
- Configure `CORS_ORIGINS` with exact `https://` frontend origins (no wildcards `*`, no trailing slashes).
- If using a custom domain (e.g., `app.briefready.example` and `api.briefready.example`), configure DNS CNAME/ALIAS records in your DNS provider and update both `VITE_API_BASE_URL` (rebuild frontend) and `CORS_ORIGINS` (restart backend).

## Logging, Monitoring & Backups

- **Logging**: FastAPI logs exception types and stack frame locations only (`errors.py`) and provider status/reason categories only (`gemini.py`, `adaption.py`, `providers.py`) — never raw SQL parameters, client brief text, or API keys. Configure host log retention and disable request-body logging at the proxy.
- **Monitoring**: Configure uptime checks against `GET /api/health` (liveness) and `GET /api/ready` (DB readiness), plus alerts on elevated `5xx` or `429` rates.
- **Backups & Recovery**: Enable Neon PITR / branch snapshots. Before any schema change:
  1. Create a Neon branch snapshot.
  2. Run `POSTGRES_STAGING_DATABASE_URL=<direct-staging-branch-url> pytest tests/test_postgres_migrations.py`.
  3. Deploy backend only after staging migration passes.
  4. To recover, restore/promote the Neon branch snapshot and verify `/api/ready` and a sample `GET /api/analyses`.

## Post-Deploy Verification Checklist

1. `GET https://<backend>/api/health` returns `200 {"status":"ok"}`.
2. `GET https://<backend>/api/ready` returns `200 {"status":"ok"}`.
3. Register a new account in the browser, verify `localStorage` stores only `briefready.session`, and verify `/api/analyses` rejects unauthenticated requests with `401`.
4. Submit a real client brief, verify Gemini extraction + exact offsets, verify Misunderstanding Simulator, Scope Time Machine (baseline + change + approval), and Definition of Done (generate + approve definition + start + attach evidence + submit + mark passed).
5. Export both Markdown and PDF and confirm downloaded files open cleanly.
6. Verify a second user account receives `404` when requesting the first user's project IDs.
7. Test mobile viewports (390px and 320px) on the deployed HTTPS URL.
