# Chat Assistant Core — Design Spec

- **Date**: 2026-06-21
- **Status**: Approved (planning phase complete; execution in progress via implementation chunks)
- **Owner**: chat-assistant team
- **Scope**: Chat assistant core only (LLM orchestration, RAG, conversation management, KB ingestion). Channel adapters, admin UI, and billing are **out of scope** for this spec — each is a separate sub-project.

## 1. Goal

Build a multi-tenant SaaS chat assistant that:

1. Answers user questions grounded in a per-tenant knowledge base (RAG).
2. Supports multiple LLM providers (OpenAI, Anthropic, Google) with per-tenant configuration.
3. Streams responses over Server-Sent Events.
4. Ingests KB content from file uploads (PDF/DOCX/TXT/MD), URL crawls, and manual Q&A pairs.
5. Deploys on a single VPS via Docker Compose, with a clear path to horizontal scale.

## 2. Non-Goals

- Channel adapters (Telegram, Discord, Messenger, Slack, WhatsApp, webchat). Future sub-project.
- Admin web dashboard / management UI. Future sub-project.
- Billing, subscription, plan enforcement beyond the rate-limit threshold.
- Notion / Google Docs KB integration (deferred per user choice).
- Multi-region / multi-language fine-tuning.

## 3. Constraints

- **Tech stack**: Node.js ≥20.19, TypeScript 5.5+, pnpm 9 workspaces, NestJS 10.
- **Architecture**: Microservices (3 services: `chat-api`, `retrieval-service`, `ingestion-worker`).
- **Deployment**: Single VPS + Docker Compose initially; horizontal scale via Docker replicas, with eventual VM-split path documented.
- **Database**: Postgres 16 + pgvector (single DB shared by all 3 services; service-namespaced tables).
- **Broker**: NATS JetStream for async job dispatch and inter-service events.
- **No new dependency outside the approved stack** without explicit user approval.

## 4. Architecture

### 4.1 Topology

```
                    ┌─────────────────────┐
                    │   Caddy (API GW)    │
                    │   + rate limiting   │
                    └──────────┬──────────┘
                               │ HTTPS
              ┌────────────────┼─────────────────┐
              │                │                 │
        ┌─────▼─────┐   ┌─────▼─────┐   ┌──────▼──────┐
        │ chat-api   │   │ retrieval │   │ ingestion-  │
        │ (NestJS)   │   │ -service  │   │ worker      │
        │            │   │ (NestJS)  │   │ (NestJS)    │
        └─────┬──────┘   └─────┬─────┘   └──────┬──────┘
              │                │                 │
              ▼                ▼                 ▼
        ┌─────────────────────────────────────────────┐
        │           NATS JetStream (broker)           │
        └─────────────────────────────────────────────┘
              │                │                 │
              ▼                ▼                 ▼
        ┌─────────────────────────────────────────────┐
        │         Postgres + pgvector (shared)        │
        │         Redis (cache + rate limit)          │
        └─────────────────────────────────────────────┘
```

### 4.2 Services

#### 4.2.1 `chat-api` (public HTTP API)

- **Responsibilities**:
  - Authenticate tenant API key → resolve `tenantId`
  - Validate input
  - Persist user message
  - Load conversation history (sliding window 20 + summary)
  - Call `retrieval-service` for KB context
  - Build prompt → call LLM SDK → stream tokens back over SSE
  - Persist assistant message + citations
  - Rate limit per-tenant (Redis token bucket)
- **Endpoints** (v1):
  - `POST /v1/chat` — SSE streaming chat completion
  - `POST /v1/conversations` — create conversation
  - `GET /v1/conversations` — list conversations for current tenant
  - `GET /v1/conversations/:id` — get conversation + messages
  - `DELETE /v1/conversations/:id` — soft-delete
  - `POST /v1/kb/files` — upload file (multipart) → enqueue ingestion
  - `POST /v1/kb/urls` — submit URLs → enqueue ingestion
  - `POST /v1/kb/qa` — submit Q&A pairs → enqueue ingestion
  - `GET /v1/kb/documents` — list tenant documents
  - `GET /v1/kb/documents/:id` — get document + chunks
  - `GET /health` — liveness
  - `GET /ready` — readiness
  - `GET /metrics` — Prometheus scrape endpoint

#### 4.2.2 `retrieval-service` (internal HTTP)

- **Responsibilities**:
  - Embed query (with Redis cache)
  - Hybrid search: pgvector cosine top-50 + tsvector BM25 top-50 → RRF fusion → top-20 → optional cross-encoder rerank → top-K (default 5)
  - All queries scoped to `tenantId`
- **Endpoints** (internal only):
  - `POST /v1/retrieve` — body `{ tenantId, query, topK?, rerank? }`
  - `GET /health`, `GET /ready`, `GET /metrics`
- **Auth**: service-to-service shared secret via `Authorization: Bearer <INTERNAL_TOKEN>`

#### 4.2.3 `ingestion-worker` (NATS consumer, no HTTP)

- **Responsibilities**:
  - Consume NATS subjects: `kb.ingest.file`, `kb.ingest.url`, `kb.ingest.qa`
  - Run ingestion pipeline: parse → chunk → embed → upsert
  - Update `kb_documents.status` pending → processing → ready/failed
  - Retry via NATS JetStream redelivery (3 attempts, 1m/5m/15m backoff)
- **Health**: NATS heartbeat + NATS request/reply `ping` subject for orchestrator

### 4.3 Infrastructure sidecars

| Service      | Image                    | Purpose                                                |
| ------------ | ------------------------ | ------------------------------------------------------ |
| `postgres`   | `pgvector/pgvector:pg16` | DB + vector store                                      |
| `redis`      | `redis:7-alpine`         | Rate limit, query-embedding cache                      |
| `nats`       | `nats:2.10-alpine -js`   | JetStream broker                                       |
| `caddy`      | `caddy:2`                | HTTPS termination, request routing, rate-limit at edge |
| `migrator`   | `migrate/migrate`        | One-shot migration runner                              |
| `prometheus` | `prom/prometheus`        | Metrics scrape                                         |

## 5. Data Model

Single Postgres schema, table names prefixed by service / domain.

### 5.1 Tables

```sql
-- Tenants & auth
CREATE TABLE tenants (
  id              UUID PRIMARY KEY,
  slug            TEXT UNIQUE NOT NULL,
  name            TEXT NOT NULL,
  plan            TEXT NOT NULL DEFAULT 'free',    -- free | pro | enterprise
  llm_provider    TEXT NOT NULL,                   -- openai | anthropic | google
  llm_model       TEXT NOT NULL,                   -- gpt-4o-mini, claude-3-5-sonnet, ...
  embedding_model TEXT NOT NULL,                   -- text-embedding-3-small, ...
  system_prompt   TEXT,
  settings        JSONB NOT NULL DEFAULT '{}',     -- temperature, top_k, max_tokens, citation_enabled, ...
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE api_keys (
  id           UUID PRIMARY KEY,
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  hashed_key   TEXT NOT NULL UNIQUE,               -- bcrypt(cost=12)
  label        TEXT,
  scopes       TEXT[] NOT NULL DEFAULT '{chat}',
  expires_at   TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Chat
CREATE TABLE conversations (
  id               UUID PRIMARY KEY,
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  external_user_id TEXT NOT NULL,
  channel          TEXT,                            -- telegram | discord | web | null
  title            TEXT,
  summary          TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE messages (
  id              UUID PRIMARY KEY,
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,                   -- user | assistant | system | tool
  content         TEXT NOT NULL,
  citations       JSONB,
  token_count     INT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- KB
CREATE TABLE kb_documents (
  id           UUID PRIMARY KEY,
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  source_type  TEXT NOT NULL,                      -- file | url | qa
  title        TEXT NOT NULL,
  source_uri   TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',    -- pending | processing | ready | failed
  error        TEXT,
  metadata     JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE kb_chunks (
  id           UUID PRIMARY KEY,
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  document_id  UUID NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
  chunk_index  INT NOT NULL,
  content      TEXT NOT NULL,
  token_count  INT,
  embedding    VECTOR(1536),                       -- dim per embedding_model
  tsv          TSVECTOR,
  metadata     JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ingestion_jobs (
  id           UUID PRIMARY KEY,
  tenant_id    UUID NOT NULL,
  document_id  UUID NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
  type         TEXT NOT NULL,                      -- file | url | qa
  status       TEXT NOT NULL DEFAULT 'pending',
  attempts     INT NOT NULL DEFAULT 0,
  last_error   TEXT,
  payload      JSONB NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
```

### 5.2 Indexes

```sql
CREATE INDEX idx_messages_conv_time ON messages(tenant_id, conversation_id, created_at);
CREATE INDEX idx_conversations_tenant_user ON conversations(tenant_id, external_user_id);
CREATE INDEX idx_conversations_tenant_updated ON conversations(tenant_id, updated_at DESC);

CREATE INDEX idx_kb_chunks_tenant_doc ON kb_chunks(tenant_id, document_id);
CREATE INDEX idx_kb_chunks_tsv ON kb_chunks USING GIN(tsv);
CREATE INDEX idx_kb_chunks_embedding ON kb_chunks USING HNSW(embedding vector_cosine_ops);

CREATE INDEX idx_kb_documents_tenant ON kb_documents(tenant_id, status);
CREATE INDEX idx_ingestion_jobs_tenant ON ingestion_jobs(tenant_id, status);
```

### 5.3 Row-Level Security

Defense-in-depth: enable RLS on tenant-scoped tables; set `app.current_tenant_id` per transaction.

```sql
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE kb_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE kb_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingestion_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON messages
  USING (tenant_id = current_setting('app.current_tenant_id')::UUID);
-- (similar for other tables)
```

## 6. Flows

### 6.1 Chat flow (SSE)

```
Client                chat-api              retrieval-svc        LLM SDK            Postgres          Redis
  │  POST /v1/chat      │                        │                   │                   │                │
  │  (Bearer <api_key>) │                        │                   │                   │                │
  ├────────────────────►│                        │                   │                   │                │
  │                     │ ApiKeyGuard → resolve tenantId              │                   │                │
  │                     │ rate-limit(tenantId)───────────────────────────────────────────────────────────►│
  │                     │                        │                   │                   │                │
  │                     │ insert user message──────────────────────────────────────────►│                │
  │                     │ load last 20 msgs + summary ────────────────────────────────►│                │
  │                     │                        │                   │                   │                │
  │                     │ POST /v1/retrieve      │                   │                   │                │
  │                     ├───────────────────────►│ embed(query) ────────────────────────►│ (cache hit?) │
  │                     │                        │ hybrid search ──────────────────────►│                │
  │                     │                        │ RRF → rerank (opt)│                   │                │
  │                     │◄───── top-K chunks ────│                   │                   │                │
  │                     │                        │                   │                   │                │
  │                     │ build prompt + stream<tool_call>─────────────►│                   │                │
  │                     │                        │                   │                   │                │
  │  SSE: data: {...}   │◄═══════════════════════token stream════════│                   │                │
  │  SSE: event: done   │                        │                   │                   │                │
  │                     │ persist assistant msg + citations ─────────────────────────►│                │
  │                     │                        │                   │                   │                │
```

### 6.2 Ingestion flow

```
Client              chat-api         NATS            ingestion-worker    Embedding API      Postgres
  │ POST /v1/kb/files│                  │                      │                       │                  │
  ├─────────────────►│                  │                      │                       │                  │
  │                  │ insert kb_documents(pending) ──────────────────────────────────────────────────►│
  │                  │ publish NATS kb.ingest.file ──────►│                       │                  │
  │  202 Accepted    │                  │                      │                       │                  │
  │◄─────────────────│                  │                      │                       │                  │
  │                  │                  │  consume             │                       │                  │
  │                  │                  ├─────────────────────►│                       │                  │
  │                  │                  │                      │ status=processing ───►│                  │
  │                  │                  │                      │                       │                  │
  │                  │                  │                      │ parse (PDF/DOCX/TXT/MD)                  │
  │                  │                  │                      │ chunk (~500 tok, overlap 50)              │
  │                  │                  │                      │ embed batch 100 ──────►│                  │
  │                  │                  │                      │ upsert kb_chunks ────────────────────────►│
  │                  │                  │                      │ status=ready ─────────►│                  │
```

**Retry**: NATS JetStream redelivery, max 3 attempts with backoff (1m, 5m, 15m). After exhaustion → status=failed + `last_error` populated.

### 6.3 URL crawl

`fetch` HTML → `cheerio` strip boilerplate → `turndown` HTML→Markdown → recursive chunker → embed.

### 6.4 Q&A

Each Q&A pair becomes one chunk with content `"Q: {question}\nA: {answer}"`.

## 7. Cross-Cutting Concerns

### 7.1 Authentication

- **Inbound** (`chat-api`): `Authorization: Bearer <api_key>`. Lookup `hashed_key` → resolve `tenantId`. Attach to request context.
- **Internal** (`retrieval-service` calls from `chat-api`): shared secret via `INTERNAL_TOKEN` env var. Mismatch → 401.
- **API key storage**: bcrypt cost 12. Plaintext shown to user once at creation; never stored or logged.

### 7.2 Multi-tenancy

Two layers:

1. **Application-level** filter: every DB query must include `WHERE tenant_id = $current`. Enforced via `TenantScopedRepository` base class.
2. **Postgres Row-Level Security** as defense-in-depth — set `app.current_tenant_id` at start of each transaction.

### 7.3 Rate Limiting

Redis-backed token bucket:

- Key: `rl:tenant:{tenantId}:{minute}`, TTL 60s.
- Plan limits:
  - `free`: 60 req/min, 10k req/day
  - `pro`: 600 req/min, 100k req/day
  - `enterprise`: configurable
- Response: 429 with `Retry-After` header.

### 7.4 Error Handling

- Global `ExceptionFilter` in each service → maps domain error → `{ code, message, request_id }` JSON.
- Standard error codes: `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `RATE_LIMITED`, `LLM_UPSTREAM_ERROR`, `RETRIEVAL_FAILED`, `INGESTION_FAILED`, `INTERNAL`.
- **LLM call**: exponential backoff (500ms / 2s / 8s + jitter), 3 attempts. Final failure → 503 `LLM_UPSTREAM_ERROR`.
- **Retrieval failure**: degrade gracefully — answer without context, log warning, do not fail request.

### 7.5 Observability

- **Logs**: Pino JSON. Each log carries `request_id`, `tenant_id`, optional `conversation_id`. Container stdout scraped by Promtail/Loki or CloudWatch.
- **Metrics**: prom-client exposed at `/metrics`:
  - `chat_requests_total{tenant_id, model, status}`
  - `chat_request_duration_seconds{tenant_id, model}` (histogram)
  - `llm_tokens_total{tenant_id, model, direction}` (input/output)
  - `retrieval_duration_seconds{tenant_id}`
  - `ingestion_jobs_total{tenant_id, type, status}`
  - `kb_chunks_total{tenant_id}`
- **Tracing**: OpenTelemetry SDK, OTLP exporter (default `http://localhost:4318`). Auto-instrument NestJS, NATS, pg, redis, fetch (LLM HTTP).

### 7.6 Security

- API key: bcrypt cost 12.
- All secrets via env / Docker secrets (not committed).
- HTTPS only via Caddy.
- CORS: per-tenant `allowed_origins` list.
- Input validation: `class-validator` on every DTO.
- SQL: parameterized queries only (Drizzle ORM or `pg` with `$1` placeholders).
- Prompt injection guardrail in system prompt template.
- PII redaction in logs (regex for email, phone, credit card when tenant toggles `redact_pii`).

### 7.7 Testing

- **Unit**: Jest. Coverage ≥ 70% on business-logic modules.
- **Integration**: Testcontainers (postgres, nats, redis) — runnable locally and in CI.
- **Contract**: Pact between `chat-api` and `retrieval-service`.
- **E2E**: supertest for HTTP, Playwright for admin UI (future).
- **Load**: k6 script targeting 100 RPS sustained.
- **Eval (RAG quality)**: golden-set of 50+ Q&A; metrics: hit-rate@K, answer quality (LLM-as-judge); run nightly in CI.

## 8. Module / Repo Structure

```
chat-assistant/
├── docker-compose.yml
├── Caddyfile
├── .github/workflows/
├── ops/
│   ├── prometheus.yml
│   └── grafana/
├── migrations/                        # golang-migrate SQL files
├── packages/
│   └── contracts/                     # shared TypeScript DTO + Zod schemas
├── services/
│   ├── chat-api/                      # NestJS HTTP API
│   │   └── src/
│   │       ├── tenants/
│   │       ├── auth/                  # ApiKeyGuard
│   │       ├── chat/                  # /v1/chat controller + service
│   │       ├── conversations/
│   │       ├── llm/                   # Vercel AI SDK wrapper
│   │       └── common/                # logger, tracing, error filter
│   ├── retrieval-service/
│   │   └── src/
│   │       ├── retrieval/             # hybrid search + rerank
│   │       └── embeddings/            # embed query (with cache)
│   └── ingestion-worker/
│       └── src/
│           ├── sources/               # pdf, docx, url-crawler, qa
│           ├── pipeline/              # chunker, embedder, upsert
│           └── jobs/                  # NATS consumer
└── tests/
    ├── e2e/
    ├── load/                          # k6 scripts
    └── eval/                          # golden set + LLM-as-judge
```

## 9. Implementation Chunks

Execution is broken into 14 chunks. Each has explicit acceptance criteria.

| #   | Chunk                                                                | Status         | Depends |
| --- | -------------------------------------------------------------------- | -------------- | ------- |
| 0   | Repo bootstrap + spec + ADRs                                         | ✅ in progress | —       |
| 1   | Infra foundation (compose, postgres, redis, nats, caddy, migrations) | ⏳             | 0       |
| 2   | `contracts` package                                                  | ⏳             | 0       |
| 3   | `chat-api` skeleton + auth + tenant                                  | ⏳             | 1, 2    |
| 4   | LLM module (Vercel AI SDK)                                           | ⏳             | 3       |
| 5   | `retrieval-service` (hybrid search)                                  | ⏳             | 1, 2    |
| 6   | Chat flow end-to-end (SSE)                                           | ⏳             | 4, 5    |
| 7   | `ingestion-worker` + file ingestion                                  | ⏳             | 5       |
| 8   | URL crawl + Q&A ingestion                                            | ⏳             | 7       |
| 9   | Rate limiting                                                        | ⏳             | 3       |
| 10  | Observability (Pino + Prom + OTel)                                   | ⏳             | 6, 7    |
| 11  | Testing foundation                                                   | ⏳             | 6, 8    |
| 12  | CI/CD (GitHub Actions)                                               | ⏳             | 11      |
| 13  | Deployment runbook + backup                                          | ⏳             | 12      |

## 10. Verification Strategy

Per chunk — see implementation plan for explicit bash checks. At the project level:

1. `pnpm install` succeeds at root.
2. `docker compose up -d` starts all services.
3. `pnpm migrate` applies all migrations.
4. End-to-end smoke: upload a small TXT file → wait ready → ask a question referencing its content → receive correct streamed answer.
5. Eval script reports hit-rate@5 ≥ 0.8 on golden set.
6. `k6 run` reports p95 latency < 2s at 100 RPS.

## 11. Open Questions

Resolved during planning (2026-06-21):

- Hosting provider: **deferred** — using localhost initially; VPS choice (Hetzner/DO/AWS) made at deploy time.
- Domain + TLS: **deferred** — Caddy config will accept domain placeholder.
- LLM API keys: **available on demand** — user will provide when integration tests need them.
- Plan tier defaults: **accepted** (free 60/min, pro 600/min).
- Embedding model default: `text-embedding-3-small` (1536 dim).

## 12. References

- ADRs: `docs/superpowers/decisions/0001..0010`
- Implementation plan: saved at `/home/admin/.kimchi/plans/plan-1782042052180.md`
- Postgres + pgvector: https://github.com/pgvector/pgvector
- Vercel AI SDK: https://sdk.vercel.ai/docs
- NATS JetStream: https://docs.nats.io/nats-concepts/jetstream
- NestJS: https://docs.nestjs.com
