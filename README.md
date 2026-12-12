# BriefReady

BriefReady turns client conversations into structured project briefs. It extracts
requirements, identifies unclear or missing details, generates clarification questions,
and keeps supporting quotes linked to the original conversation.

This branch contains the FastAPI backend. Frontend development and build instructions
are not included here.

## Features

- Extract requirements through Gemini or Adaption.
- Verify evidence quotes and their character offsets against the source conversation.
- Distinguish confirmed, unclear, missing, and suggested items.
- Review items and questions with pending, accepted, or rejected decisions.
- Edit requirement descriptions while preserving the original extraction.
- Save analyses, retrieve paginated history, and export Markdown briefs.
- Validate inputs, limit request sizes, and rate-limit analysis creation.

## Stack

Python, FastAPI, Pydantic, SQLAlchemy, and Uvicorn. SQLite is the local default;
PostgreSQL connections use psycopg. Dependencies are listed in
[`backend/requirements.txt`](backend/requirements.txt). The test suite was verified
with Python 3.14.

## Local setup

Clone the repository and run these commands from its root using PowerShell:

```powershell
cd backend
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

If `.env` already exists, keep your existing configuration instead of copying over it.
Edit `backend/.env` to select a provider and supply its credentials. For Gemini:

```dotenv
EXTRACTION_PROVIDER=gemini
GEMINI_API_KEY=your-api-key
GEMINI_MODEL=your-enabled-model-id
```

For Adaption, set `EXTRACTION_PROVIDER=adaption`, `ADAPTION_API_KEY`, and
`ADAPTION_MODEL`. See the [provider guide](docs/providers.md) for details.
Keep credentials in your local environment or deployment secret settings; `.env`
is ignored by Git.

Start the server from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

On macOS/Linux, create the environment with `python3.14 -m venv .venv`, copy the
example with `cp .env.example .env`, and replace `.\.venv\Scripts\python.exe` with
`.venv/bin/python` in the commands above.

- API documentation: <http://127.0.0.1:8000/docs>
- Liveness: <http://127.0.0.1:8000/api/health>
- Database readiness: <http://127.0.0.1:8000/api/ready>

Tables are created at startup. The default SQLite file is `backend/briefready.db`
when the server starts from `backend/`. Provider configuration is required for new
analyses; health checks and stored-record operations do not call a provider.

## Configuration

Settings are loaded from environment variables and `backend/.env`; environment
variables take precedence. See [`.env.example`](backend/.env.example).

| Setting | Default / purpose |
| --- | --- |
| `DATABASE_URL` | `sqlite:///./briefready.db`; also accepts PostgreSQL URLs |
| `EXTRACTION_PROVIDER` | `gemini`; alternatively `adaption` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Credentials and model for Gemini extraction |
| `ADAPTION_API_KEY`, `ADAPTION_MODEL` | Credentials and model for Adaption extraction |
| `GEMINI_TIMEOUT_SECONDS` | `45` |
| `ADAPTION_TIMEOUT_SECONDS` | `45` |
| `CORS_ORIGINS` | JSON array of permitted frontend origins; localhost ports 5173 and 3000 by default |
| `MAX_CONVERSATION_LENGTH` | `100000` characters |
| `MAX_REQUEST_BYTES` | `1048576` bytes for the entire request body |
| `ANALYSIS_RATE_LIMIT` | `10` creation requests per client IP per window |
| `ANALYSIS_RATE_WINDOW_SECONDS` | `60` |

Project names allow up to 200 characters. Edited descriptions allow up to 10000
characters. Request byte limits also apply to JSON escaping and chunked uploads.
The rate limiter is local to each server process and resets on restart.

## API example

With a configured provider and the server running:

```powershell
$brief = @{
    project_name = 'Website Development'
    source_text = 'Build a landing page. Keep the existing logo. We need to agree on a launch date.'
} | ConvertTo-Json

$analysis = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/analyse' -ContentType 'application/json' -Body $brief
$analysis
```

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Process liveness |
| `GET` | `/api/ready` | Database connectivity; returns 503 when unavailable |
| `POST` | `/api/analyse` | Extract and persist an analysis |
| `GET` | `/api/analyses?limit=50&offset=0` | List a page of analyses |
| `GET` | `/api/analyses/{analysis_id}` | Retrieve analysis and source text |
| `PATCH` | `/api/items/{item_id}` | Edit description or review status |
| `PATCH` | `/api/questions/{question_id}` | Update question review status |
| `GET` | `/api/analyses/{analysis_id}/export` | Download the brief as Markdown |
| `DELETE` | `/api/analyses/{analysis_id}` | Delete an analysis and its children |

History returns an array ordered by project name and analysis ID. It defaults to 50
records per page, allows at most 100, and accepts offsets from 0 through 100000.
Clients must request additional pages for larger histories. `POST /api/analyses`
is also supported as an alias for creation.

Errors use `{"detail":"Description of the error"}`. See the
[API contract](docs/contract.md) for response fields, evidence semantics, and status codes.

## Tests

From `backend/`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
```

The default suite uses temporary databases and mocked provider network transports.
The backend hardening pass passed all 232 tests, including 12 new regression tests.
This does not establish live provider availability or production load capacity.

Live evaluations are separate and require provider credentials; they can incur API costs:

```powershell
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --providers gemini adaption
```

## Deployment and current limitations

For Render, use `backend` as the service root, install with
`pip install -r requirements.txt`, and start with the command in
[`backend/Procfile`](backend/Procfile):

```sh
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

Set the database URL, provider credentials, model, and permitted frontend origins in
the service environment. Use a persistent database for saved briefs. `/api/ready`
checks database connectivity; it does not validate provider credentials or schema versions.

**The API currently has no authentication or record ownership.** Records are shared
among callers who can reach it. Add authentication and authorization before exposing
private briefs in a multi-user deployment. CORS does not provide access control.

Startup table creation does not migrate existing schemas. Production work also includes
versioned migrations, tested backups, shared rate limits, extraction concurrency controls,
and monitoring. The [backend review](docs/backend-review.md) explains these priorities
and the changes already implemented.

## Repository layout

```text
backend/
  app/api/          HTTP routes and error handling
  app/models/       Database models
  app/schemas/      Request, response, and extraction validation
  app/services/     Providers, evidence verification, and brief processing
  tests/            Offline unit and integration tests
  scripts/          Live provider evaluations
docs/
  contract.md       API contract
  providers.md      Provider configuration and evaluations
  backend-review.md Improvements and production priorities
```
