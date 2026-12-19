# BriefReady Environment Variables

Never commit `.env`, `.env.local`, or secret values to Git. Templates live in [`backend/.env.example`](../backend/.env.example) and [`frontend/.env.example`](../frontend/.env.example).

## Backend Variables (`backend/.env` or Host Environment)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes (prod) | `sqlite:///./briefready.db` | Database connection URL. Use Neon pooled PostgreSQL URL with `?sslmode=require` in production. `postgres://` and `postgresql://` are automatically normalized to `postgresql+psycopg://`. |
| `CORS_ORIGINS` | Yes (prod) | Localhost origins (`5173`, `5187`, `3000`) | JSON array or comma-separated list of exact allowed frontend origins (no trailing slash needed; normalized automatically). |
| `EXTRACTION_PROVIDER` | No | `gemini` | Primary AI provider: `gemini` or `adaption`. |
| `EXTRACTION_FALLBACK_PROVIDER` | No | *(unset)* | Optional alternate provider (`gemini` or `adaption`) used on failure/rate-limit/timeout when that provider's API key and model are configured. Enable only if client briefs may be sent to both providers. |
| `EXTRACTION_RETRIES` | No | `2` | Extra retry attempts per provider for transient errors (`0`–`2`). Rate limits (`429`) skip same-provider retries and fail over immediately if fallback is enabled. |
| `EXTRACTION_TOTAL_TIMEOUT_SECONDS` | No | `120` | Shared wall-clock budget across primary, retries, and fallback requests. |
| `GEMINI_API_KEY` | When using Gemini | *(unset)* | Google Gemini Developer API key (`SecretStr`). |
| `GEMINI_MODEL` | When using Gemini | `""` (`gemini-3.5-flash-lite` in `.env.example`) | Gemini model ID with quota available. |
| `GEMINI_TIMEOUT_SECONDS` | No | `45` | Per-attempt Gemini timeout in seconds. |
| `ADAPTION_API_KEY` | When using Adaption | *(unset)* | Adaption Labs API key (`SecretStr`). |
| `ADAPTION_MODEL` | When using Adaption | `deepseek-v4.1-flash-1017` | Adaption Labs hosted model ID. |
| `ADAPTION_TIMEOUT_SECONDS` | No | `75` | Per-attempt Adaption timeout in seconds. |
| `MAX_CONVERSATION_LENGTH` | No | `100000` | Maximum allowed client message length in characters. |
| `MAX_REQUEST_BYTES` | No | `1048576` | Maximum HTTP request body size in bytes (1 MiB), enforced before JSON parsing. |
| `ANALYSIS_RATE_LIMIT` | No | `10` | Max AI analysis/generation requests per client per window (process-local). |
| `ANALYSIS_RATE_WINDOW_SECONDS` | No | `60` | Rate limiter sliding window in seconds. |
| `DEMO_EMAIL` | No | `judge@briefready.example` | Reserved email for hackathon demo access. |
| `DEMO_PASSWORD` | No | *(unset)* | Enables demo login (`POST /api/auth/demo`) and populates `GET /api/auth/demo`. Leave unset in production if you want demo access disabled. |
| `SESSION_SECONDS` | No | `28800` | Bearer session lifetime in seconds (default 8 hours). |
| `GUIDE_API_KEY` | No | *(unset)* | Optional Gemini API key for `POST /api/analyses/{id}/assistant`. Falls back to local keyword matching when unset. |
| `GUIDE_MODEL` | No | `""` | Optional Gemini model ID for the project assistant. |
| `RENDER` | No | `false` | Set automatically/manually on Render so `client_identifier()` trusts the last hop of `X-Forwarded-For` from private proxy peers. |
| `VERCEL` | No | `false` | Set automatically on Vercel; enables `NullPool` for PostgreSQL and proxy-aware `X-Forwarded-For` parsing. |

> [!NOTE]
> Verify your local `backend/.env` does not contain duplicate keys (an earlier audit detected `EXTRACTION_FALLBACK_PROVIDER` listed twice). Remove duplicates so configuration intent is unambiguous.

## Test-Only Backend Variable

| Variable | Description |
| --- | --- |
| `POSTGRES_STAGING_DATABASE_URL` | Direct (non-pooler) Neon/PostgreSQL URL for an isolated staging branch. Used by `backend/tests/test_postgres_migrations.py`, which creates and drops temporary schemas and refuses to run against the same host as `DATABASE_URL`. Note: export it in your shell (the test reads `os.environ`, not `backend/.env` directly). |

## Frontend Variables (`frontend/.env.local` or Build Environment)

Both variables are **embedded into the static JavaScript bundle at build time**. Never put secrets in `VITE_*` variables.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_DATA_MODE` | No | `api` | `api` for live FastAPI backend mode; `mock` for browser-local `localStorage` demo mode. |
| `VITE_API_BASE_URL` | Yes (prod) | `http://localhost:8000` | Exact origin of the deployed FastAPI backend (e.g., `https://api.your-domain.com`), without trailing slash. |
