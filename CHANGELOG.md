# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Chunk 0: repo bootstrap (pnpm workspace, tsconfig, prettier, editorconfig)
- Initial design spec at `docs/superpowers/specs/2026-06-21-chat-assistant-core-design.md`
- 10 ADRs at `docs/superpowers/decisions/0001..0010`

### Added (Chunk 1)

- `docker-compose.yml` with 6 services: postgres (pgvector), redis, nats (JetStream), caddy, migrator, prometheus
- `migrations/0001_schema.up.sql` / `.down.sql` — 7 tables (tenants, api_keys, conversations, messages, kb_documents, kb_chunks, ingestion_jobs) + indexes + triggers (updated_at, tsv)
- `migrations/0002_rls.up.sql` / `.down.sql` — Row-Level Security policies for tenant isolation (defense-in-depth)
- `migrations/postgres-init/01-extensions.sql` — auto-run on first container start
- `Caddyfile` — HTTPS termination + reverse-proxy placeholder for chat-api
- `ops/prometheus.yml` — scrape config (placeholder targets for future services)
- `Makefile` — convenience commands (`make up`, `migrate`, `logs`, etc.)
- `scripts/validate-sql.mjs` — offline SQL syntax check via `pg-query-emscripten`
- `scripts/validate-docker-compose.mjs` — compose YAML structural check
- `.prettierignore` — exclude lockfiles and build outputs

### Notes

- Sandbox environment has no Docker — `docker compose up` must be run on the target VPS. SQL and compose configs validated offline via `pg-query-emscripten` and a YAML parser.

### Added (Chunk 13 — Deployment runbook + backup)

- `docs/runbooks/deploy.md` — single-VPS deployment guide:
  - Prerequisites (4 GB RAM / 40 GB disk / public IPv4)
  - First boot procedure (clone, .env, migrate, seed)
  - Smoke tests (curl examples)
  - Rolling update + rollback
  - Common operational tasks (logs, query tailing, key rotation, stuck-ingestion reset)
- `scripts/backup/backup-postgres.sh` — daily pg_dump:
  - Custom format + gzip compression
  - Optional S3 upload (configurable endpoint)
  - Configurable retention (daily/weekly/monthly tiers)
  - Cron-friendly (logs to /var/log)
- `scripts/backup/restore-postgres.sh` — destructive restore:
  - Drops + recreates database
  - Optional `--from-s3` download
  - Re-applies migrations after restore
  - Interactive confirmation (skip with `SKIP_CONFIRM=1`)
- `scripts/backup/README.md` — full backup/restore docs
- `ops/alerts/alerts.yml` — Prometheus rules:
  - HTTP: `HighErrorRate`, `HighP99Latency`, `ChatLatencySLOBreach`
  - LLM: `LLMErrorRateSpike`, `LLMUpstreamSlow`
  - Retrieval: `RetrievalErrorRateHigh`, `RetrievalSlow`
  - NATS: `NATSPublishFailureRate`, `IngestionBacklogGrowing`, `IngestionHighFailure`
  - Host: `HighCPU`, `HighMemory`, `DiskSpaceLow`, `PostgresConnectionsHigh`
  - Business: `RateLimitChurn`
  - All annotated with runbook references
- `ops/prometheus.yml` — added `rule_files` + ingestion-worker scrape target
- `docker-compose.yml` — mounted alerts.yml into Prometheus
- `docs/runbooks/incidents.md` — on-call runbook with remediation steps for each alert + useful queries
- `docs/runbooks/backup.md` — short backup overview (full docs in scripts/backup/README.md)
- `docs/runbooks/observability.md` — metrics catalog, tracing, logging, health checks, dashboard recommendations

### Verified

- All packages still green (test-utils 3/3, contracts 54/54, chat-api 48/48, retrieval 13/13, ingestion 18/18 = 136 total)
- YAML files parse cleanly via js-yaml
- bash scripts pass `bash -n` syntax check
- docker-compose: 9 services validated

### Notes

- Backup script uses `pg_dump --format=custom` for fast restore with `pg_restore --jobs=4`.
- Restore is destructive by default; require `SKIP_CONFIRM=1` for automated/cron use.
- Alert rules are tuned for ~50 RPS baseline; tune thresholds per-traffic.
- Prometheus alert routing requires Alertmanager — wire it in your environment.

### Added (Chunk 12 — CI/CD)

- `.github/workflows/ci.yml` — runs on every PR + push to main:
  - Job 1: `test-unit` — typecheck + unit tests (no Docker)
  - Job 2: `test-e2e` — Testcontainers-backed e2e for chat-api (needs Docker runner)
  - Job 3: `docker-build` — verifies all three Dockerfiles build cleanly with cache
  - Concurrency: cancels superseded runs on the same ref
  - Caching: pnpm store + Docker layers via GHA cache
- `.github/workflows/release.yml` — triggered on `v*.*.*` tag push:
  - Multi-arch build (linux/amd64, linux/arm64) via Buildx
  - Pushes to `ghcr.io/{owner}/chat-assistant-{chat-api,retrieval-service,ingestion-worker}`
  - Tags with version + sha
  - Adds `latest` tag for non-prerelease versions
  - Generates SBOM and provenance attestation
- `.github/dependabot.yml` — weekly auto-PRs for `npm` (grouped patch/minor) and `github-actions`
- `.github/CODEOWNERS` — auto-assigns reviewers per directory (security-sensitive paths go to security team)
- `.github/pull_request_template.md` — PR checklist (typecheck / tests / CHANGELOG / no secrets / migrations)

### Verified

- All packages still build + test green (test-utils 3/3, contracts 54/54, chat-api 48/48, retrieval 13/13, ingestion 18/18 = 136 total)
- docker-compose.yml validation passes (9 services)

### Notes

- CI uses ubuntu-latest. Testcontainers spins up Postgres + Redis + NATS via Docker.
- Release workflow publishes to GHCR by default. For Docker Hub or another registry, swap `docker/login-action` and the registry prefix.
- Dependabot groups patch/minor updates to reduce PR noise. Major bumps are intentionally ignored (manual review).
- The PR template enforces a checklist; teams can adjust to their workflow.

### Added (Chunk 11 — Testing foundation)

- `packages/test-utils/` — shared test helpers:
  - `env.ts` — `fromEnv()` builds TestEnv from explicit env vars
  - `containers.ts` — Testcontainers lifecycle (Postgres + Redis + NATS)
  - `index.ts` — barrel
  - 3 unit tests for env helpers
- `services/chat-api/test/helpers/testcontainers.ts` — Testcontainers fallback for e2e
- `services/chat-api/test/auth.e2e-spec.ts` — refactored to use the shared helper (skipped unless env or Testcontainers is enabled)
- `load-tests/chat.js` — k6 script for chat endpoint (ramp 0->50 RPS)
- `load-tests/retrieve.js` — k6 script for retrieval endpoint (ramp 0->200 RPS)
- `evals/rag-eval.json` — 5 ground-truth Q&A entries
- `evals/run-rag-eval.ts` — Node script that computes hit-rate @5 and mean keyword coverage; fails if < 60% / < 50%
- `evals/README.md` — usage docs
- `docs/runbooks/testing.md` — how to run unit / e2e / load / eval tests

### Verified

- test-utils typecheck + build + 3/3 tests pass
- All other packages still green (chat-api 48/48, retrieval 13/13, ingestion 18/18, contracts 54/54)
- Total: 136 tests pass

### Notes

- E2E tests now auto-skip without env (when neither TEST_DATABASE_URL nor CI/USE_TESTCONTAINERS is set), preserving `pnpm test` for green CI.
- Testcontainers is opt-in via `USE_TESTCONTAINERS=true` (or `CI=true`). In CI, set this to spin up Docker automatically.
- The eval set is intentionally small (5 entries). Expand as the KB grows.
- k6 scripts target a deployed environment. The chat test uses a public API key; the retrieve test uses INTERNAL_TOKEN + tenant_id from DB.

### Added (Chunk 10 — Observability)

Added Prometheus metrics + OpenTelemetry tracing across all three services.

**chat-api** — `src/observability/`:
  - `tracing.ts` — NodeSDK init with HttpInstrumentation, PgInstrumentation, IORedisInstrumentation; OTLP/HTTP exporter when `OTEL_EXPORTER_OTLP_ENDPOINT` is set
  - `metrics.service.ts` — custom metrics:
    - `chat_api_http_requests_total{method,route,status}` (Counter)
    - `chat_api_http_request_duration_seconds{...}` (Histogram, RED method)
    - `chat_api_http_in_flight_requests{...}` (Gauge)
    - `chat_api_chat_messages_total{tenant_plan,stream}`
    - `chat_api_chat_tokens_total{tenant_plan,kind}`
    - `chat_api_llm_call_duration_seconds{provider,model,outcome}`
    - `chat_api_llm_call_errors_total{provider,model,reason}`
    - `chat_api_retrieval_call_duration_seconds{outcome}`
    - `chat_api_nats_publish_total{subject,outcome}`
    - `chat_api_kb_ingest_total{kind,outcome}`
  - `metrics.interceptor.ts` — records HTTP request duration + total + in-flight
  - `metrics.controller.ts` — `/metrics` Prometheus scrape endpoint
- Wired metrics into:
  - `RetrievalClientService` — call duration histogram
  - `ChatService` — chat message counter + token counter
  - `NatsPublisherService` — publish counter
  - `KbService` — ingest counter
- Health checks: Postgres + Redis already in /ready; NATS health implicit via publishing

**retrieval-service** — `src/observability/`:
  - Same tracing + metrics pattern
  - Custom metrics: `retrieval_http_requests_total`, `retrieval_embedding_cache_total`, `retrieval_query_duration_seconds{kind}`, `retrieval_kb_results_returned`

**ingestion-worker** — `src/observability/`:
  - Tracing + metrics (no HTTP interceptor — it's a worker)
  - Custom metrics: `ingestion_documents_processed_total{kind,outcome}`, `ingestion_document_duration_seconds`, `ingestion_chunks_written_total`, `ingestion_embeddings_cached_total`, `ingestion_in_flight_documents`, `ingestion_nats_messages_total`

**docker-compose.yml** — added `OTEL_EXPORTER_OTLP_ENDPOINT` and per-service `OTEL_SERVICE_NAME` env vars.

**Verified**:
  - chat-api typecheck + build + 48 unit tests pass (+2 metrics tests)
  - retrieval-service 13/13, ingestion-worker 18/18, contracts 54/54 still pass
  - docker-compose: 9 services validated

**Notes**:
  - All metrics use route templates (e.g., `/v1/conversations/:id`) to keep cardinality bounded.
  - OpenTelemetry auto-instrumentation patches HTTP, pg, and ioredis modules at startup; spans are emitted only if `OTEL_EXPORTER_OTLP_ENDPOINT` is set (otherwise the SDK logs a warning on init).
  - Health/metrics endpoints are excluded from tracing to avoid noise.

### Added (Chunk 7)

- `services/ingestion-worker/` — third NestJS microservice
  - NATS JetStream consumer for `kb.ingest.file`, `kb.ingest.url`, `kb.ingest.qa`
  - `NatsService` — connect + stream/consumer setup + publish events
  - `EmbeddingsService` — OpenAI embedding via @ai-sdk/openai, batched (100/batch) with Redis cache
  - `Chunker` — paragraph/sentence/word-aware text splitter with character overlap
  - `FileParser` — PDF (pdf-parse), DOCX (mammoth), TXT
  - `UrlParser` — fetch + cheerio HTML extraction (prefers <main>/<article>, strips noise)
  - `IngestionService` — full pipeline: parse → chunk → embed → persist → emit ready
  - `IngestionController` — NATS consumer + dispatcher with ack/nak
  - Streams: `KB_INGEST` (workqueue retention, 7d), `KB_EVENTS` (limits retention)
  - HTTP endpoints: `/health`, `/ready` (Postgres + Redis), `/metrics` (Prometheus)
  - Dockerfile + .dockerignore + uploads volume mount
  - Tests: 18 unit tests covering chunker, url-parser, ingestion service
- `docker-compose.yml` — added `ingestion-worker` (9 services total), shared `uploads_data` volume
- `.env.example` — added ingestion-worker + NATS env vars

### Verified

- `pnpm typecheck` (ingestion-worker): success
- `pnpm build` (ingestion-worker): success
- `pnpm test` (ingestion-worker): 18/18 pass
- `pnpm test` (chat-api): 39/39 pass
- `pnpm test` (retrieval-service): 13/13 pass
- `pnpm test` (contracts): 54/54 pass
- `docker-compose.yml` validation: 9 services, no port conflicts

### Notes

- The ingestion-worker does NOT expose a public port — only `expose: ["3002"]` for internal Docker network.
- It depends on Postgres (chunks persistence), Redis (embedding cache), and NATS (event subscription).
- Each ingestion attempt goes through `markProcessing → parse → chunk → embed → persist → emit ready`. Failure increments attempts, sets `last_error`, and JetStream re-delivers up to `INGESTION_MAX_ATTEMPTS`.

### Added (Chunk 5)

- `services/retrieval-service/` — second NestJS microservice
  - NestJS 10 + nestjs-pino + terminus + pg + redis
  - `DatabaseService` + `RedisService` wrappers
  - `InternalTokenGuard` — global service-to-service auth via `INTERNAL_TOKEN`, timing-safe compare
  - `EmbeddingsService` — OpenAI embedding with Redis cache (key = `embed:{tenantId}:{model}:sha256(query)`)
  - `RetrievalService` — hybrid search pipeline:
    - Vector search: pgvector HNSW cosine similarity top 50
    - BM25 search: Postgres `tsvector` + `ts_rank_cd` top 50
    - RRF fusion (k=60)
    - Keyword-overlap rerank as lightweight cross-encoder replacement
  - `POST /v1/retrieve` — internal endpoint, returns chunks + `timings_ms`
  - `Dockerfile` + `.dockerignore`
  - `test/unit/retrieval/hybrid-search.test.ts` — 13 tests for RRF + rerank + distance mapping
  - `test/integration/retrieval/retrieve.live.test.ts` — live test (auto-skip without DB/Redis/OpenAI)
- `docker-compose.yml` — added `retrieval-service` (8 services total)

### Verified

- `pnpm typecheck`: success
- `pnpm build`: success
- `pnpm test`: 13/13 pass
- `docker-compose.yml` validation: 8 services, no port conflicts

### Notes

- `retrieval-service` does NOT expose a public port — only `expose: ["3001"]` for internal Docker network.
- chat-api already has `RETRIEVAL_SERVICE_URL=http://retrieval-service:3001` configured (Chunk 3) but does not call it until Chunk 6.

### Added (Chunk 8)

- `chat-api` KB ingestion endpoints (file / URL / Q&A):
  - `POST /v1/kb/files` — multipart upload (PDF, DOCX, TXT, MD, HTML; max 50 MB)
  - `POST /v1/kb/urls` — JSON body with 1..50 URLs, one document per URL
  - `POST /v1/kb/qa` — JSON body with title + 1..500 Q&A pairs, one document per pair
  - `GET /v1/kb/documents` — list tenant documents (filter by status / source_type)
  - `GET /v1/kb/documents/:id` — document detail + chunks
  - `DELETE /v1/kb/documents/:id` — remove document + chunks (FK cascade)
- `src/nats/nats-publisher.service.ts` — chat-api JetStream publisher (publishes `kb.ingest.file|url|qa` events)
- `src/kb/` — KB repository + service + controller
  - Files saved to `${UPLOADS_DIR}/{tenantId}/{documentId}/{safeFilename}`
  - Shared `uploads_data` volume between chat-api (writer) and ingestion-worker (reader)
- `docker-compose.yml` — mounted `uploads_data` volume on chat-api, added `NATS_URL` + `UPLOADS_DIR` env

### Verified

- `pnpm typecheck` (chat-api): success
- `pnpm build` (chat-api): success
- `pnpm test` (chat-api): 46/46 pass (+7 new kb tests)
- `pnpm test` (ingestion-worker): 18/18 pass
- `pnpm test` (retrieval-service): 13/13 pass
- `pnpm test` (contracts): 54/54 pass
- `docker-compose.yml` validation: 9 services, no port conflicts

### Notes

- End-to-end ingestion flow: client → chat-api writes file to shared volume + publishes NATS event → ingestion-worker consumes event → fetches file from shared volume → chunks + embeds → persists chunks → emits `kb.document.ready` on `KB_EVENTS` stream.
- File uploads wait 2s before publishing the event so the worker can read the file from the volume (mount propagation).
- KB endpoints are tenant-scoped via `requireTenantContext()`; documents inherit the calling tenant.

### Added (Chunk 6)

- `chat-api` chat flow end-to-end:
  - `POST /v1/chat` — supports `stream: true` (SSE) and `stream: false` (JSON)
  - `GET /v1/conversations`, `POST /v1/conversations`, `GET /v1/conversations/:id`, `DELETE /v1/conversations/:id`
  - `src/redis/` — Redis service wrapper for cache + rate limit
  - `src/rate-limit/` — per-minute token-bucket rate limiter by tenant plan (free/pro/enterprise)
  - `src/retrieval/` — internal HTTP client to `retrieval-service` with retry
  - `src/conversations/` — repository + service + controller for conversation/message persistence
  - `src/chat/` — prompt builder (system + KB context + history), chat service, SSE controller
- Hybrid retrieval integration:
  - Embed query via retrieval-service → return top-K chunks with citations
  - Retrieval failures degrade gracefully (log warning, continue without context)
- Rate limiting:
  - Redis-based sliding minute window keyed by `rl:{tenantId}:{windowStart}`
  - Returns 429 with `Retry-After` semantics via `reset_at`
- Health/readiness now checks Postgres + Redis
- ApiKeyGuard now loads tenant `system_prompt` + `settings` into ALS context
- Tests:
  - `tests/unit/chat/prompt-builder.test.ts` — prompt construction, context injection, history handling
  - `tests/unit/rate-limit/rate-limit.service.test.ts` — free/pro/enterprise limits + tenant isolation
  - `test/conversations.e2e-spec.ts` — conversation CRUD (skipped without TEST_DATABASE_URL + TEST_REDIS_URL)
  - `test/chat.e2e-spec.ts` — full chat flow with mock retrieval-service (skipped without OPENAI_API_KEY)

### Verified

- `pnpm typecheck` (chat-api + retrieval-service): success
- `pnpm build` (chat-api + retrieval-service): success
- `pnpm test` (chat-api): 39/39 pass
- `pnpm test` (retrieval-service): 13/13 pass
- `pnpm --filter @chat-assistant/contracts test`: 54/54 pass
- `docker-compose.yml` validation: 8 services, no port conflicts

### Notes

- Full e2e chat flow requires Postgres + Redis + OpenAI key + retrieval-service. The e2e test spins up a mock retrieval-service, but still needs a real LLM key.
- Chunk 6 also implemented the rate-limiter that was originally slated for Chunk 9, because the chat acceptance criteria require it.

### Added (Chunk 4)

- `services/chat-api/src/llm/` — LLM module
  - `llm.types.ts`: ChatMessage, StreamChatParams, StreamChatEvent,
    TokenUsage, FinishReason (Zod-validated)
  - `llm.errors.ts`: LlmUpstreamError, LlmMissingApiKeyError,
    isRetryableError() — categorizes transient vs permanent errors
  - `retry.ts`: withRetry() — exponential backoff with full jitter,
    abort signal support, onRetry callback for logging
  - `providers/llm-provider.interface.ts`: abstract LlmProvider + ProviderStreamResult
  - `providers/openai.provider.ts`: wraps @ai-sdk/openai
  - `providers/anthropic.provider.ts`: wraps @ai-sdk/anthropic, maps end_turn → stop
  - `providers/google.provider.ts`: wraps @ai-sdk/google, maps MAX_TOKENS/STOP/etc.
  - `providers/provider.factory.ts`: LlmProviderFactory — cache by (name, apiKey),
    fail-fast on missing key
  - `token-counter.ts`: estimateTokens() + estimateMessagesTokens() via gpt-tokenizer
    + CONTEXT_WINDOWS map (GPT-4o, Claude, Gemini families)
  - `llm.service.ts`: public API, resolves provider from tenant context,
    3-attempt retry, logs start/retry/done/exhausted
  - `llm.module.ts`: registers factory + service, fail-fast on missing API key at boot
- ADR 0011: token counting strategy (provider-reported primary, gpt-tokenizer secondary)
- New dependencies: `ai`, `@ai-sdk/openai`, `@ai-sdk/anthropic`, `@ai-sdk/google`, `gpt-tokenizer`
- New env vars: `LLM_MAX_ATTEMPTS` (default 3), `LLM_RETRY_BASE_MS` (default 500)
- 29 unit tests across 3 files (retry, token-counter, llm.service)
- 2 live integration tests (auto-skip without OPENAI_API_KEY)

### Verified

- `pnpm typecheck`: success
- `pnpm build`: success
- `pnpm test:unit`: 29/29 pass
- `pnpm test:integration`: skipped (no API key in sandbox)
- LLM module wired into AppModule for fail-fast at boot

### Notes

- Used `as Parameters<typeof streamText>[0]['messages']` cast in providers because
  Vercel AI SDK's CoreMessage is a discriminated union that doesn't structurally
  match our `role: 'user'|'assistant'|'system'|'tool'` schema without narrowing.
- Retry only wraps the START of the stream — once tokens flow, we don't retry
  (partial responses are not idempotent for most providers).

### Added (Chunk 3)

- `services/chat-api/` — first NestJS microservice
  - NestJS 10 + nestjs-pino + terminus + pg
  - `DatabaseService` — raw `pg.Pool` wrapper, ping healthcheck, transaction helper
  - `ApiKeyGuard` — Bearer token auth via sha256(plaintext) lookup → bcrypt verify
  - `TenantContextMiddleware` — AsyncLocalStorage scope per request
  - `AllExceptionsFilter` — maps every error to standard `ErrorResponse` JSON envelope
  - `RequestIdInterceptor` — propagates `X-Request-Id` header
  - `AuthController` — POST /v1/tenants, POST/GET/DELETE /v1/tenants/me/keys
  - `TenantsService` — bcrypt-hashed API key generation, lookup_key + hashed_key columns
  - `HealthController` — /health (liveness) + /ready (DB reachable)
  - `MetricsController` — /metrics (Prometheus scrape, Node defaults)
  - `ZodPipe` — Zod-driven validation pipe for `@Body()`
  - `scripts/seed.ts` — seed dev tenant + API key, prints plaintext once
  - `Dockerfile` — multi-stage build (deps → builder → runner), non-root user, tini PID 1
  - `test/auth.e2e-spec.ts` — 11 e2e tests covering happy + sad paths
- `migrations/0003_api_key_lookup.up.sql` — adds `lookup_key` column for O(1) key lookup
- `docker-compose.yml` — added `chat-api` service
- `Caddyfile` — rewrote to proxy all routes to `chat-api:3000`

### Verified

- `pnpm --filter @chat-assistant/chat-api build` succeeds
- `pnpm --filter @chat-assistant/chat-api typecheck` succeeds
- `pnpm --filter @chat-assistant/contracts test` — 54/54 pass
- Workspace link: `services/chat-api/node_modules/@chat-assistant/contracts` → `packages/contracts/dist/`
- E2E tests require Postgres (Testcontainers in Chunk 11)

### Notes

- Used raw `pg` (not Drizzle) for chunk 3 — simpler, fewer deps, can refactor later if query complexity grows.
- `@Public()` decorator bypasses ApiKeyGuard; applied to `/health`, `/ready`, `/metrics`, `POST /v1/tenants`.
- bcrypt cost 12 in production; tests use cost 4 for speed.
- Decoy bcrypt compare on unknown-key path mitigates trivial timing leak.

### Added (Chunk 2)

- `packages/contracts/` — `@chat-assistant/contracts` shared package
  - `src/common/` — branded ID types (`TenantId`, `ConversationId`, etc.),
    `ErrorCode` enum + `ErrorResponse` schema, `MessageRole` + `Citation`,
    `DocumentStatus` + `SourceType` + `KbDocument`/`KbChunk`, tenant types
  - `src/api/` — HTTP DTOs: `ChatRequest`/`ChatResponse`/SSE events,
    `Conversation`, `RetrieveRequest`/`RetrieveResponse`, KB upload DTOs,
    tenant + API key DTOs
  - `src/events/` — NATS event payloads: `IngestionJobEvent` discriminated
    union (file/url/qa), result events, NATS subject constants
  - All schemas built with Zod; TypeScript types inferred via `z.infer`
- 3 test files (54 tests, 100% coverage): common, api, events
- Jest config with `moduleNameMapper` to strip `.js` extensions from imports
  (compatible with NodeNext ESM convention)
- Package builds to `dist/` with `.d.ts` declarations
