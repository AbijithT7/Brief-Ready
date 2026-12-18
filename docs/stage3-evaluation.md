# Stage 3 AI Extraction Evaluation

## Baseline findings and root causes

Live provider runs on `backend/tests/stage3_briefs.json` (7 briefs) and the providers' evaluation cases were compared against expected facts, classifications, evidence quotes, and offsets. Provider latency and model wording varied between runs, so repeated runs exposed the same underlying classes of failure:

| Failure | Provider(s) observed | Root cause | Fix |
| --- | --- | --- | --- |
| `Keep our existing logo.` / `Keep the existing membership numbers.` classified as `requirement` | Gemini live, offline drafts | The prompt defined constraints generically; providers treated preservation instructions as ordinary requirements. | Added explicit category rules to the shared prompt and deterministic normalization of preservation statements (`Keep/Retain/Preserve/Maintain`) to `constraint` unless explicitly out of scope. |
| `Import the 240 active members from the supplied CSV.` classified as `content` | Gemini live, Adaption live | Data operations contain data nouns that were confused with editorial `content`. | Prompt now separates data operations (`requirement`) from copy/text/media (`content`); deterministic normalization maps data-operation statements from `content` to `requirement`. |
| `Give the library catalogue a modern look.` downgraded to `unclear` | Gemini live | The model conflated a subjective term inside a firm request with uncertainty about the work itself. | Prompt keeps firm requests confirmed while recording the subjective phrase in `vague_terms`; deterministic promotion applies only when the model attached a question and the only ambiguity is soft visual/quality language. |
| `Make search fast.` merged with `By fast we mean p95 below 250 ms...` and missing `acceptance_criterion` | Gemini live, Adaption live | The request sentence and its measurable definition were merged into one item, and one provider omitted the request sentence when extracting the definition. | Prompt requires separate contiguous request and definition quotes; deterministic definition splitting separates `requirement` and `acceptance_criterion`; structured recovery restores an omitted request sentence whose defined term appears in the definition, or an omitted definition sentence. |
| `Maybe add a staff dashboard.` missing or wrongly classified | Adaption live, Gemini live variance | Optional capability proposals were not tied to `feature` + `unclear` consistently. | Prompt clarifies optional capability proposals; deterministic normalization maps leading optional add/include wording to `feature`, and open-language detection keeps it `unclear`. |
| `Design an A5 flyer.` omitted from Adaption output | Adaption live | The provider occasionally dropped a short imperative sentence next to a longer sentence. | Prompt now explicitly requires every explicit request sentence; deterministic structured recovery restores omitted deliverable requests with verified source offsets. |
| Vague term `modern` returned as `modern look` | Adaption live | Provider over-captured a longer phrase around the known subjective term, which also suppressed the fallback candidate. | Verified vague terms now align an over-captured provider phrase to the known subjective phrase it contains, keeping exact source offsets. |
| `booking_form_quote` rejected with `category = "missing"` | Adaption live | Adaption has no schema-enforced output and occasionally placed a status word in the category field or swapped category/status. | Strict validation now repairs only unambiguous status/category confusion and infers missing-gap category from `missing_detail`; unknown enum values and missing gap names still fail validation. Evidence remains `null` for missing items. |
| Speculative provider-invented missing gaps (`Target platform(s)`, `Checklist fields`, `Brand colours`, extra budget/date gaps) | Adaption live | Adaption emitted 153 missing rows across the 58-brief dataset, most inferred from project type rather than requested or estimate-critical. | `missing_is_essential` and `missing_question_is_essential` now keep only budget/schedule, estimate quantity, acceptance, and subject-grounded dependency gaps; speculative requirement/content/design gaps are dropped. |
| Adaption request timed out on a slow/complex brief | Adaption live | Adaption Responses API latency can exceed the original 45-second timeout; total budget was also only 90 seconds. | Raised default Adaption timeout to 75 seconds and total extraction budget to 120 seconds, kept timeout errors retryable, and documented/tested the controlled `EXTRACTION_FALLBACK_PROVIDER` path within the remaining budget. |
| Transient upstream `503 UNAVAILABLE` / `429` | Gemini live | Provider availability/rate limits, not an extraction failure. | Evaluation runner now supports `--delay` for quota-safe runs and reports transient failures separately from timeouts. |

All fixes are generic rules over wording/structure. No brief-specific expected answer is embedded in the application.

## Evaluation dataset

`backend/tests/eval_briefs.json` contains **58 diverse synthetic client briefs** with **264 expected facts**. Briefs cover web, mobile, branding, print, migration, e-commerce, booking, healthcare, legal, education, nonprofit, finance, logistics, travel, events, hospitality, security, accessibility, revisions, contradictions, vague language, missing estimates, prompt injection, short/messy messages, and acknowledgment-only input. The dataset includes expected confirmed/unclear/missing facts, vague-term checks, superseded quotes, forbidden planted text, and missing-gap patterns.

The offline `test_stage3_regressions.py` suite validates that the JSON dataset has at least 50 unique briefs, valid categories/statuses, expected phrases grounded in source text, and no duplicate briefs.

### Metric definitions

The evaluation runner (`backend/scripts/evaluate_providers.py --dataset`) reports per provider:

- **Extraction precision**: predicted confirmed/unclear items matching any expected non-missing phrase / all predicted confirmed/unclear items.
- **Extraction recall**: expected confirmed/unclear facts whose phrase appears in any predicted confirmed/unclear item / all expected confirmed/unclear facts.
- **Classification accuracy**: expected facts matched with exact phrase, category, and status / all expected facts (including missing gaps).
- **Evidence accuracy**: evidenced items whose saved quote equals `source_text[start_offset:end_offset]` and equals description / all evidenced items.
- **Missing-gap precision**: missing rows matching expected missing patterns / all missing rows (1.0 when zero missing rows are expected).
- **Timeout rate**: cases failing with a timeout / all attempted cases.

## Measured results

Live evaluation of all **58 synthetic briefs** (264 expected facts) on the final implementation, using the defaults (`ADAPTION_TIMEOUT_SECONDS=75`, `EXTRACTION_TOTAL_TIMEOUT_SECONDS=120`). Gemini was run with quota-safe delays/concurrency and transient upstream `503 UNAVAILABLE` / `429` failures were retried; Adaption had one transient incomplete response that succeeded on retry. All 58 cases completed for both providers.

| Metric | Gemini (`gemini-3.5-flash-lite`) | Adaption (`deepseek-v4.1-flash-1017`) |
| --- | ---: | ---: |
| Completed cases | 58/58 | 58/58 |
| Classification checks | 240/278 | 240/278 |
| Extraction precision | 0.949 | 0.914 |
| Extraction recall | 0.964 | 0.956 |
| Classification accuracy | 0.864 | 0.864 |
| Evidence accuracy | 1.000 | 1.000 |
| Timeout rate | 0.00 (0/58) | 0.00 (0/58) |
| Average latency | 2.28 s | 30.88 s |
| Missing-gap precision | 1.000 | 0.378 |
| Total missing rows | 11 | 77 |

The Stage 3 seven-brief suite also completed 6/7 Gemini cases (one upstream `503 UNAVAILABLE`; all 27/27 expected checks matched on the completed cases) and 7/7 Adaption cases (29/30 checks matched; the remaining miss was a provider category choice on the replacement statement, while evidence and offsets were exact). Every returned evidence quote matched its source offsets for both providers.

Adaption still emits more inferred budget/deadline gaps than Gemini on non-estimate briefs; those are retained as review gaps without evidence, while speculative requirement/content/design gaps are now dropped. Both providers produce identical structured item/question/vague-term shapes for the same provider draft, verified by `test_gemini_and_adaption_produce_consistent_structured_outputs`.

## Reproduction

From `backend/`:

```powershell
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --stage3 --providers gemini adaption
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --dataset --providers gemini --delay 5
.\.venv\Scripts\python.exe scripts/evaluate_providers.py --dataset --providers adaption
.\.venv\Scripts\python.exe -m pytest -q
```

From `frontend/`:

```powershell
npm run lint
npm run build
npm run test:e2e
```
