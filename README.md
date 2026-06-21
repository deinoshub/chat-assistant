# Chat Assistant Core

Multi-tenant SaaS chat assistant — NestJS microservices + Postgres + pgvector + multi-provider LLM (OpenAI / Anthropic / Google).

> **Status**: 🚧 In active development. See [CHANGELOG](./CHANGELOG.md) and [spec](./docs/superpowers/specs/) for design history.

## Architecture (overview)

```
Caddy (HTTPS, rate limit) → chat-api → retrieval-service → LLM SDKs
                          ↘ ingestion-worker (NATS consumer)
                          → Postgres (pgvector) + Redis + NATS JetStream
```

Three independent NestJS services sharing infrastructure:

- **`chat-api`** — public HTTP API; SSE streaming chat completions; conversation + message persistence
- **`retrieval-service`** — hybrid KB search (pgvector cosine + tsvector BM25 → RRF → optional rerank)
- **`ingestion-worker`** — async KB processing (file / URL / Q&A); consumes NATS jobs

Full design lives in [`docs/superpowers/specs/2026-06-21-chat-assistant-core-design.md`](./docs/superpowers/specs/2026-06-21-chat-assistant-core-design.md).

## Repository layout

```
chat-assistant/
├── packages/
│   └── contracts/              # shared TypeScript types (DTO, events, error codes)
├── services/
│   ├── chat-api/               # NestJS HTTP API
│   ├── retrieval-service/      # NestJS KB search
│   └── ingestion-worker/       # NestJS NATS consumer
├── migrations/                 # golang-migrate SQL files
├── ops/                        # Prometheus / Grafana configs
├── docs/
│   ├── superpowers/
│   │   ├── specs/              # design specs
│   │   └── decisions/          # ADRs
│   └── runbooks/               # deploy / backup / incident runbooks
├── tests/
│   ├── e2e/                    # Playwright + supertest
│   ├── load/                   # k6 scripts
│   └── eval/                   # RAG quality golden set
├── docker-compose.yml
├── Caddyfile
└── .github/workflows/          # CI / CD
```

## Tech stack

- **Runtime**: Node.js ≥20.19, TypeScript 5, pnpm 9 workspaces
- **Framework**: NestJS 10
- **DB**: Postgres 16 + pgvector 0.7
- **Cache / queue broker / rate-limit**: Redis 7, NATS JetStream 2.10
- **LLM SDK**: Vercel AI SDK (`ai` package) — unified OpenAI / Anthropic / Google interface
- **Embeddings**: `text-embedding-3-small` (OpenAI) default — swappable
- **Observability**: Pino (logs), prom-client (metrics), OpenTelemetry (traces)
- **Testing**: Jest + Testcontainers, Pact (contract), k6 (load)
- **Reverse proxy / TLS**: Caddy 2
- **CI/CD**: GitHub Actions → images pushed to GHCR

## Quick start (development)

> ⚠️ **Pre-requisites**: Docker + Docker Compose, pnpm 9, Node.js 20.19+.

```bash
# 1. Install workspace dependencies (root)
pnpm install

# 2. Copy env template and fill in
cp .env.example .env

# 3. Start infra (postgres + redis + nats)
pnpm docker:up

# 4. Run migrations
pnpm migrate

# 5. (Chunk 0 only) — no services to run yet.
#    See services/chat-api/README.md once Chunk 3 lands.
```

For local dev of a single service:

```bash
cd services/chat-api
pnpm dev
```

## Roadmap

| Chunk | Status | Deliverable                                                    |
| ----- | ------ | -------------------------------------------------------------- |
| 0     | ✅     | Repo bootstrap, spec doc, ADRs                                 |
| 1     | ✅     | Docker Compose + Postgres/pgvector + Redis + NATS + Caddy + migrations + RLS |
| 2     | ✅     | Shared `contracts` package                                     |
| 3     | ✅     | `chat-api` skeleton + auth guard + tenant resolution           |
| 4     | ⏳     | LLM module (Vercel AI SDK + multi-provider)                    |
| 5     | ⏳     | `retrieval-service` (hybrid search)                            |
| 6     | ⏳     | Chat flow end-to-end (SSE streaming)                           |
| 7     | ⏳     | `ingestion-worker` + file ingestion                            |
| 8     | ⏳     | URL crawl + Q&A ingestion                                      |
| 9     | ⏳     | Rate limiting per-tenant                                       |
| 10    | ⏳     | Observability (Pino + Prometheus + OTel)                       |
| 11    | ⏳     | Testing foundation (unit / integration / load / eval)          |
| 12    | ⏳     | CI/CD (GitHub Actions)                                         |
| 13    | ⏳     | Deployment runbook + backup                                    |

## Out of scope (future sub-projects)

- Channel adapters (Telegram, Discord, Messenger, Slack, WhatsApp)
- Admin web dashboard
- Billing / subscription management
- Notion / Google Docs KB integration

## License

UNLICENSED — proprietary.
