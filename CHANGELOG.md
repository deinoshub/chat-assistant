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
