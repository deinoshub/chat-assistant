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
