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
ADAPTION_MODEL=deepseek-v4.1-flash-1017
ADAPTION_TIMEOUT_SECONDS=45
```

Switch Adaption models by changing `ADAPTION_MODEL` in `backend/.env`, for example:

- `deepseek-v4.1-flash-1017` (default)
- `glm-5.3-flash`
- `glm-5.2`
- `qwen3.5-397b`
- `qwen3.8-27b`
- `gemma-4-26b-a4b-it`
- `gemma-4-31b-it`
- `nemotron-SEA-LION-v4.8-120b-a12b`
- `qwen-SEA-LION-v5-397b-a17b-plus`

Note: `adaption==0.21.0` Responses API (`client.responses.create`) does not provide a native `response_format` / JSON-schema parameter, so BriefReady appends strict JSON-only instructions and the `GeminiExtraction` JSON schema, validates with `GeminiExtraction.model_validate_json(...)`, and runs the full deterministic verification pipeline. Reasoning models on complex briefs can take longer than 45 seconds; the default `ADAPTION_TIMEOUT_SECONDS` is 75 seconds inside a 120-second total extraction budget. Set `EXTRACTION_FALLBACK_PROVIDER=gemini` for a controlled fallback when Adaption times out, only if client briefs may be sent to both providers.

## Running Provider Tests

The default `EXTRACTION_RETRIES=2` allows two retries per provider for transient transport errors, timeouts, and selected upstream outages. Configure `EXTRACTION_FALLBACK_PROVIDER=adaption` and the Adaption credentials to fall back from Gemini. Enable fallback only when client briefs may be sent to both providers. Rate limits and quota exhaustion skip same-provider retries and move directly to an available fallback.

All four workflows share the same request budget, controlled by `EXTRACTION_TOTAL_TIMEOUT_SECONDS` (120 seconds by default). A configured fallback gets a reserved portion of that budget. Per-network-operation timeout behavior can vary by SDK. BriefReady stops scheduling attempts when the budget expires and discards results that arrive late. Client errors distinguish rate or quota limits, provider outages, transport failures, and timeouts. Provider logs include status and error categories without raw upstream messages.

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
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --stage3 --providers gemini adaption
```

The Stage 3 dataset in `backend/tests/stage3_briefs.json` defines expected requirements, evidence, classifications, and selected negative checks. The offline suite supplies deliberately flawed drafts to measure what the application verifies and repairs. Live scores measure provider output plus application verification. The classification score counts matched expected facts, while the evidence score checks that saved quotations match their source offsets.

For broader provider comparison, `backend/tests/eval_briefs.json` contains 58 synthetic briefs with 264 expected facts. Run `scripts/evaluate_providers.py --dataset --providers gemini adaption` (use `--delay 5` for Gemini quota-safe runs). The runner reports extraction precision, extraction recall, classification accuracy, evidence accuracy, and timeout rate separately for each provider. See `docs/stage3-evaluation.md` for the Stage 3 findings, fixes, and measured results.
