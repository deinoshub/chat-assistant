# Testing

How to run unit, integration, and e2e tests for the chat-assistant stack.

## Test levels

| Level           | Location                           | Tooling          | Requires Docker                     | Requires LLM key                |
| --------------- | ---------------------------------- | ---------------- | ----------------------------------- | ------------------------------- |
| **Unit**        | `*/tests/unit/**/*.test.ts`        | Jest + ts-jest   | No                                  | No                              |
| **Integration** | `*/tests/integration/**/*.test.ts` | Jest             | No                                  | Sometimes                       |
| **E2E**         | `*/test/**/*.e2e-spec.ts`          | Jest + supertest | Yes (or external env)               | Sometimes                       |
| **Load**        | `load-tests/*.js`                  | k6               | n/a (run against deployed env)      | Yes                             |
| **RAG eval**    | `evals/run-rag-eval.ts`            | ts-node          | n/a (run against retrieval-service) | No (just OpenAI for embeddings) |

## Quick start

```bash
# 1. Run all unit tests across the workspace.
pnpm -r --filter '!@chat-assistant/ingestion-worker' test:unit
pnpm --filter @chat-assistant/ingestion-worker test:unit

# 2. Run e2e tests with Testcontainers (auto-spun Docker).
USE_TESTCONTAINERS=true CI=true pnpm --filter @chat-assistant/chat-api test:e2e

# 3. Run e2e tests against a local Postgres / Redis / NATS.
TEST_DATABASE_URL=postgres://chat_assistant:changeme@localhost:5432/chat_assistant \
TEST_REDIS_URL=redis://localhost:6379 \
NATS_URL=nats://localhost:4222 \
  pnpm --filter @chat-assistant/chat-api test:e2e
```

## E2E with Testcontainers

The `chat-api` e2e suite uses `@chat-assistant/test-utils` to spin up the full
stack in Docker automatically. On the first run, it pulls these images:

- `postgres:16-alpine`
- `redis:7-alpine`
- `nats:2.10-alpine`
- `migrate/migrate:v4.17.1` (applies migrations)

Subsequent runs reuse the images. Containers are torn down on suite exit.

To skip Testcontainers and use external services, set `TEST_DATABASE_URL`,
`TEST_REDIS_URL`, and `NATS_URL` directly.

## Testcontainers lifecycle

```ts
import { setupTestStack, teardownTestStack } from './helpers/testcontainers.js';

beforeAll(async () => {
  const stack = await setupTestStack();
  // ... use stack.env.DATABASE_URL etc.
}, 120_000);

afterAll(async () => {
  await teardownTestStack();
});
```

## Load testing (k6)

```bash
# Install k6: https://k6.io/docs/getting-started/installation/
brew install k6   # macOS
sudo apt install k6 # Debian/Ubuntu

# Run chat load test against a deployed environment.
API_KEY=ca_live_xxx CHAT_API_URL=https://api.example.com \
  k6 run load-tests/chat.js

# Run retrieval load test (talks to retrieval-service directly).
INTERNAL_TOKEN=xxx RETRIEVAL_SERVICE_URL=http://localhost:3001 \
TENANT_ID=$(psql -tA -c 'SELECT id FROM tenants LIMIT 1') \
  k6 run load-tests/retrieve.js
```

Default profile: ramp 0 → 50 RPS over 30s, hold 60s, ramp down 30s.

## RAG eval

A small set of ground-truth queries to measure retrieval quality.

```bash
INTERNAL_TOKEN=xxx \
RETRIEVAL_SERVICE_URL=http://localhost:3001 \
TENANT_ID=$(psql -tA -c 'SELECT id FROM tenants LIMIT 1') \
  ts-node --transpile-only evals/run-rag-eval.ts
```

Computes:

- **Hit-rate @5** — % of queries where at least one returned chunk matches an expected document title.
- **Mean keyword coverage** — average fraction of expected keywords present in retrieved chunks.

Exits with code 1 if hit-rate < 60% or keyword coverage < 50%.

Add more entries to `evals/rag-eval.json` as you grow the KB.

## CI

See `/.github/workflows/ci.yml` (Chunk 12). On every push:

1. Lint + typecheck
2. Run all unit tests
3. Build Docker images
4. Run e2e tests with Testcontainers
5. (Optional) Run RAG eval against a seeded retrieval-service
