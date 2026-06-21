# chat-api

Public HTTP API for chat-assistant core. Built with NestJS 10 + TypeScript.

## Responsibilities (current chunk)

- Authenticate inbound requests via `Authorization: Bearer <api_key>`
- Resolve tenant context (AsyncLocalStorage)
- Manage tenants + API keys (bootstrap endpoint + admin)
- Expose `/health`, `/ready`, `/metrics`

## Endpoints (chunk 3)

| Method | Path                      | Auth     | Description                                              |
| ------ | ------------------------- | -------- | -------------------------------------------------------- |
| GET    | `/health`                 | public   | Liveness                                                 |
| GET    | `/ready`                  | public   | Readiness (DB reachable)                                 |
| GET    | `/metrics`                | public   | Prometheus scrape                                        |
| POST   | `/v1/tenants`             | public   | Create tenant + initial API key (returns plaintext once) |
| POST   | `/v1/tenants/me/keys`     | required | Create new API key for current tenant                    |
| GET    | `/v1/tenants/me/keys`     | required | List keys for current tenant                             |
| DELETE | `/v1/tenants/me/keys/:id` | required | Revoke a key                                             |

## Endpoints (future chunks)

- Chunk 4: LLM-backed chat endpoints
- Chunk 6: SSE streaming `/v1/chat`
- Chunk 7: KB upload endpoints
- etc.

## Auth flow

1. Client sends `Authorization: Bearer ca_live_xxxx`
2. `ApiKeyGuard`:
   - Reject if missing/malformed header
   - Compute `sha256(plaintext)` → lookup `api_keys` by `lookup_key` (O(1) via unique index)
   - `bcrypt.compare(plaintext, hashed_key)` to verify
   - Load `tenant` row, populate AsyncLocalStorage context
   - Update `last_used_at` async
3. Downstream code reads tenant via `requireTenantContext()` or `@CurrentTenant()`

## Local dev

```bash
# 1. From repo root, start infra
make up

# 2. Run migrations
make migrate

# 3. Seed dev tenant + API key
cd services/chat-api
DATABASE_URL=postgres://chat_assistant:changeme@localhost:5432/chat_assistant \
  pnpm seed
# Save the printed API key — shown once.

# 4. Start chat-api in dev mode
DATABASE_URL=postgres://chat_assistant:changeme@localhost:5432/chat_assistant \
  INTERNAL_TOKEN=changeme-internal-token-32-bytes-min \
  OPENAI_API_KEY=sk-... \
  pnpm dev

# 5. Hit it
curl -H "Authorization: Bearer ca_live_xxxx" http://localhost:3000/v1/tenants/me/keys
```

## Testing

```bash
# Unit tests (no DB required)
pnpm test:unit

# E2E tests (requires TEST_DATABASE_URL pointing to a disposable Postgres)
TEST_DATABASE_URL=postgres://... pnpm test:e2e
```

E2E tests use raw `pg` for setup/teardown and supertest against the NestJS app instance. Testcontainers integration is added in Chunk 11.

## Build

```bash
pnpm build         # tsc → dist/
pnpm start:prod    # node dist/main.js
```

## Docker

```bash
docker build -t chat-assistant/chat-api:latest -f services/chat-api/Dockerfile .
```

Image is multi-stage, runs as non-root `app` user, uses `tini` as PID 1.
