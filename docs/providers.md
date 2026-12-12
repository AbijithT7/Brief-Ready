# BriefReady Extraction Providers

BriefReady supports two AI extraction providers behind a shared extraction prompt (`backend/app/services/prompts.py`), schema (`GeminiExtraction`), and deterministic verification pipeline (`backend/app/services/extraction.py`):

- **Gemini** (`gemini`, default) via `backend/app/services/gemini.py`
- **Adaption Labs** (`adaption`) via `backend/app/services/adaption.py`

## Selecting a Provider

Configure environment variables in `backend/.env` (see `backend/.env.example`):

### Gemini (default)

```env
EXTRACTION_PROVIDER=gemini
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_TIMEOUT_SECONDS=45
```

### Adaption Labs

```env
EXTRACTION_PROVIDER=adaption
ADAPTION_API_KEY=<your-adaption-api-key>
ADAPTION_MODEL=deepseek-v4-flash
ADAPTION_TIMEOUT_SECONDS=45
```

Switch Adaption models by changing `ADAPTION_MODEL` in `backend/.env`, for example:

- `deepseek-v4-flash` (initial default)
- `deepseek-v4.1-flash-1017`
- `glm-5.3-flash`
- `glm-5.2`
- `qwen3.5-397b`
- `qwen3.8-27b`
- `gemma-4-26b-a4b-it`
- `gemma-4-31b-it`
- `nemotron-SEA-LION-v4.8-120b-a12b`
- `qwen-SEA-LION-v5-397b-a17b-plus`

Note: `adaption==0.21.0` Responses API (`client.responses.create`) does not provide a native `response_format` / JSON-schema parameter, so BriefReady appends strict JSON-only instructions and the `GeminiExtraction` JSON schema, validates with `GeminiExtraction.model_validate_json(...)`, and runs the full deterministic verification pipeline. Reasoning models on complex briefs may take longer than 45 seconds; increase `ADAPTION_TIMEOUT_SECONDS` if needed.

## Running Provider Tests

All unit and integration tests run offline with mocked HTTP transports:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m pytest tests/test_adaption.py -v
.\.venv\Scripts\python.exe -m pytest tests/test_gemini.py -v
```

## Running Comparative Evaluations

Use `backend/scripts/evaluate_providers.py` to run the clothing-brand regression and evaluation test conversations against live Gemini and/or Adaption APIs (requires keys in `backend/.env`):

```powershell
cd backend
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --providers gemini adaption
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --providers adaption --cases clothing_brand --timeout 90
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --providers adaption --adaption-model glm-5.3-flash --cases clear_project_request directory_migration
```
