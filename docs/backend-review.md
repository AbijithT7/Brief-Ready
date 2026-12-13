# Backend review

## Implemented

- Bounded history queries: 50 records by default, maximum 100 per page, with validated
  offsets and stable ordering. Existing array responses are preserved, but clients
  must paginate to retrieve larger histories.
- Project names limited to 200 characters and edited descriptions to 10000 characters.
- Request bodies bounded before JSON parsing, using actual bytes as well as an early
  Content-Length check. Default: 1 MiB; configure with MAX_REQUEST_BYTES.
- Separate database readiness endpoint; liveness remains independent of database outages.
- Application error logging includes exception type and stack locations without logging
  exception messages, SQL parameters, request bodies, query strings, or local variables.
  Deployment/server logging must be reviewed separately for sensitive-data exposure.

## Priorities before a shared production launch

1. **Authentication and ownership.** All CRUD and export routes currently operate on a
   shared collection without authentication. Choose the identity provider and whether
   records belong to users or teams, add ownership columns through a migration, and
   enforce ownership in every query, including child item and question updates. Test
   cross-account access failures. UUIDs and CORS are not access controls.
2. **Versioned database migrations and recovery.** Startup currently uses create_all,
   which creates missing tables but does not migrate existing ones. Add a migration
   runner, a deployment migration step, and backup/restore verification before schema
   changes. Exercise transactions and cascading deletes against the deployed PostgreSQL
   version as well as SQLite.
3. **Shared resource controls.** The current rate limiter is in memory, per process;
   replicas and restarts do not share quotas. Move quotas to a shared store and add
   bounded extraction concurrency. Set proxy body-size and request-duration limits;
   the application byte limit does not bound slow upload duration or total concurrent
   request memory. Configure trusted proxy addresses explicitly at deployment.
4. **Durable extraction jobs and idempotency.** Provider calls currently occupy request
   workers. For larger traffic, persist job state and support retry-safe submission,
   cancellation and polling. Define idempotency behavior before adding automatic retries
   that could repeat paid provider calls.
5. **Operational visibility and delivery checks.** Add request correlation, latency and
   provider error metrics, alerting, and CI with dependency/security checks. Keep secret
   and client-text redaction in place. Configure CORS around the outer application so
   unexpected 500 responses also retain CORS headers; factory consumers currently expect
   a FastAPI instance, so make that integration change deliberately.

No schema migration or production data modification was performed in this pass.
Provider tests use mocked network transports; they do not establish live provider
availability or extraction quality. No production load or recovery test was performed.

References: [FastAPI query parameters](https://fastapi.tiangolo.com/tutorial/query-params/)
and [Starlette CORS global enforcement](https://www.starlette.io/middleware/#corsmiddleware-global-enforcement).
