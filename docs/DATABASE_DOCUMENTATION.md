# BriefReady Database Documentation

BriefReady uses **SQLAlchemy 2.0** with **SQLite** for local development (`sqlite:///./briefready.db`) and **PostgreSQL / Neon** via **`psycopg` v3** in production (`postgresql+psycopg://`).

## Connection & Pooling (`backend/app/database.py`)

- URL normalization automatically converts `postgres://` and `postgresql://` prefixes to `postgresql+psycopg://`.
- **SQLite**: Sets `check_same_thread=False`, uses `StaticPool` for in-memory databases, and executes `PRAGMA foreign_keys=ON` on every connection so `ON DELETE CASCADE` / `ON DELETE SET NULL` constraints are enforced.
- **PostgreSQL / Neon**: Enables `pool_pre_ping=True` to detect stale/dropped sockets. When `VERCEL` is set in the environment, switches to `NullPool` so frozen serverless invocations do not hold open pooled connections.
- For Neon deployments, use the **pooled** connection string with `?sslmode=require` for the app runtime, and the **direct** (non-pooler) endpoint for isolated schema testing (`tests/test_postgres_migrations.py`).

## Tables & Schema

| Table | Primary Key | Key Columns & Constraints | Foreign Keys / Cascades |
| --- | --- | --- | --- |
| `accounts` | `email` | `owner` (UNIQUE), `salt`, `digest` (PBKDF2-HMAC-SHA256) | — |
| `login_sessions` | `digest` (SHA-256 of bearer token) | `owner`, `expires` (epoch int), `demo` (bool) | — |
| `analyses` | `analysis_id` (UUID) | `owner` (indexed), `request_key` (unique), `project_name`, `project_type` (default `'Website'`), `source_text`, `created_at`, `updated_at`, `checklist` (JSON), `dismissed_deliverables` (JSON), `checklist_initialized` (bool) | Parent of child records below |
| `extracted_items` | `id` (UUID) | `analysis_id` (indexed), `category`, `original_description`, `edited_description`, `status` (Enum), `evidence_quote`, `start_offset`, `end_offset`, `user_status` (Enum), `revision_context` (JSON); 4 CHECK constraints enforcing evidence span integrity | `analysis_id -> analyses.analysis_id ON DELETE CASCADE` |
| `vague_terms` | `id` (UUID) | `analysis_id` (indexed), `term`, `context`, `question`, `start_offset`, `end_offset`, `reason`, `clarification_id` | `analysis_id -> analyses.analysis_id ON DELETE CASCADE` |
| `clarification_questions` | `id` (UUID) | `analysis_id` (indexed), `question`, `answer`, `resolution`, `history` (JSON), `priority` (Enum), `related_item_id`, `user_status` (Enum) | `analysis_id -> analyses.analysis_id ON DELETE CASCADE`; `related_item_id -> extracted_items.id ON DELETE SET NULL` |
| `ambiguity_simulations` | `question_id` (UUID) | `context` (JSON), `interpretations` (JSON), `status`, `selected_interpretation_id`, `revision`, `history` (JSON) | `question_id -> clarification_questions.id ON DELETE CASCADE` |
| `scope_versions` | `(analysis_id, version)` | `approved_at`, `approved_by`, `requirements` (JSON) | `analysis_id -> analyses.analysis_id ON DELETE CASCADE` |
| `scope_submissions` | `id` (UUID) | `analysis_id`, `base_version`, `review_version`, `source_text`, `source_digest`, `submitted_at`, `submitted_by`, `changes` (JSON); `UNIQUE(analysis_id, base_version, source_digest)` | `analysis_id -> analyses.analysis_id ON DELETE CASCADE` |
| `verification_criteria` | `id` (UUID) | `analysis_id`, `requirement_id`, `scope_version`, `deliverable_ids` (JSON), `title`, `verification_steps`, `expected_result`, `supporting_evidence` (JSON), `status`, `revision`, `created_at`, `created_by`, `evidence` (JSON), `history` (JSON), `scope_impact` (JSON), `affected_in_version` | Composite FK `(analysis_id, scope_version) -> scope_versions(analysis_id, version) ON DELETE CASCADE` |

## Indexes

- `ix_analyses_owner` on `analyses(owner)`
- `ix_analyses_request_key` (unique) on `analyses(request_key)`
- `ix_extracted_items_analysis_id` on `extracted_items(analysis_id)`
- `ix_vague_terms_analysis_id` on `vague_terms(analysis_id)`
- `ix_clarification_questions_analysis_id` on `clarification_questions(analysis_id)`
- `UniqueConstraint("analysis_id", "base_version", "source_digest")` on `scope_submissions`
- `ix_verification_criteria_project_requirement` on `verification_criteria(analysis_id, requirement_id, scope_version)`

### Minor Index Observations (Non-blocking)

- `login_sessions.owner` is not currently indexed (used when cleaning up expired demo accounts on login/issue).
- `clarification_questions.related_item_id` is not indexed (used by `ON DELETE SET NULL` when deleting individual items, though normal deletion cascades from `analyses`).

## Integrity Constraints

`extracted_items` enforces four database-level `CHECK` constraints:
- `item_evidence_span`: offsets are both NULL or `0 <= start_offset <= end_offset`.
- `confirmed_item_has_evidence`: `confirmed` items must have non-blank `evidence_quote` and both offsets.
- `item_evidence_fields_together`: quote and offsets are either all NULL or all populated.
- `inferred_item_has_no_evidence`: `missing` and `suggested` items must have NULL evidence fields.

## Transactions & Concurrency

- Write operations execute inside explicit `with session.begin():` transactions.
- External AI provider calls (`extract_requirements`, `generate_structured`) ALWAYS release any DB transaction (`session.rollback()`) before calling external APIs so connections and row locks are never held across network I/O.
- `analyses.lock_project(session, analysis_id)` performs a no-op `UPDATE analyses SET updated_at = updated_at WHERE analysis_id = ... AND owner = ...` at the start of mutating transactions to serialize concurrent reviews on PostgreSQL and SQLite.
- `ScopeSubmission` approvals verify `expected_version` and `submission.review_version` against the latest `ScopeVersion` inside the locked transaction, returning `409` on concurrent approval races.
- `AmbiguitySimulation` and `VerificationCriterion` mutations verify `expected_revision` (and `expected_question_revision` for simulations), returning `409` on stale updates.

## Migrations (`backend/app/migrations.py`)

Migrations run automatically during FastAPI `lifespan` startup via `migrate(engine, initialize=True)`:

- Serialized with `pg_advisory_xact_lock(728391)` on PostgreSQL and `BEGIN IMMEDIATE` on SQLite.
- Calls `Base.metadata.create_all(connection)` when `initialize=True` (requires `app.api.auth` to have been imported so `accounts` and `login_sessions` are registered on `Base.metadata`).
- Applies idempotent additive `ALTER TABLE ... ADD COLUMN` upgrades for legacy deployments.
- Cleans legacy inline `\nClarification answers:` suffixes from `extracted_items.edited_description`.
- One-time backfills `checklist` for pre-migration rows where `checklist_initialized = FALSE`.

### Limitations

- Destructive schema changes and versioned rollbacks (e.g., Alembic) are not implemented. Always take a database backup or Neon branch snapshot before schema upgrades.
- Note on standalone migration scripts: if invoking `migrate(engine, initialize=True)` outside `app.main`, import `app.api.auth` first so `accounts` and `login_sessions` are created.

## Data Storage Note

Evidence attachments in Definition of Done are stored as JSON metadata (`label`, `notes`, optional `url`) inside `verification_criteria.evidence`. There is no separate blob/object storage bucket required for the current feature set.

## Backup & Recovery

- **Neon PostgreSQL**: Enable Neon point-in-time restore (PITR) / history retention and create a branch snapshot before deploying schema updates. Verify restore by connecting a staging backend instance to the restored branch.
- **SQLite (local dev only)**: Copy `backend/briefready.db` while the backend server is stopped. Do not use SQLite for shared or serverless production deployments.

## Live Neon PostgreSQL Verification (2026-12-19)

- **Target**: Isolated Neon staging direct (non-pooler) endpoint `ep-odd-mud-bif9w4wb` (`ap-southeast-1.aws.neon.tech`, `neondb`, `sslmode=require`, `channel_binding=require`, **PostgreSQL 18.7**), distinct from local `DATABASE_URL` (`sqlite:///./briefready.db`).
- **Result**: **`5 passed` in `151.26s`** (`tests/test_postgres_migrations.py`):
  - `test_postgres_fresh_schema_advisory_lock_json_and_idempotency` — **PASSED**
  - `test_postgres_scope_approval_serializes_competing_writes` — **PASSED**
  - `test_postgres_upgrades_existing_legacy_tables_safely[False]` — **PASSED**
  - `test_postgres_upgrades_existing_legacy_tables_safely[True]` — **PASSED**
  - `test_postgres_feature_workflow_survives_restart_and_criterion_upgrade` — **PASSED**
- **Compatibility**: Zero PostgreSQL compatibility issues found; no code changes required.
- **Isolation check**: Post-test inspection confirmed only the `public` schema remained (`['analyses', 'clarification_questions', 'extracted_items', 'vague_terms']` untouched) with no leftover `briefready_verify_*` schemas. Note that `public` currently holds the legacy 4-table layout; upgrading it was **not** performed during verification and will run safely on first app startup with `migrate(engine, initialize=True)` (take a Neon branch snapshot first).
