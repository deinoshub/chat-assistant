# Dev environment runbook

How to bring up the local dev stack and verify it works.

## Prerequisites

- Docker + Docker Compose v2
- Node.js ≥20.19 (see `.nvmrc`)
- pnpm 9 (`corepack enable pnpm` or `npm i -g pnpm@9`)
- GNU Make (for the convenience targets) — optional

## First-time setup

```bash
# 1. Install workspace deps (root)
pnpm install

# 2. Copy env template and adjust
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD, INTERNAL_TOKEN, LLM API keys.

# 3. Start infra (postgres + redis + nats + caddy + prometheus)
make up
# or: docker compose up -d postgres redis nats caddy prometheus

# 4. Verify services are healthy
docker compose ps

# 5. Apply migrations
make migrate
# or: docker compose run --rm migrator
```

## Verifying the stack

### Postgres

```bash
make psql
\dt
# Expect: 7 tables (tenants, api_keys, conversations, messages,
# kb_documents, kb_chunks, ingestion_jobs).

# Check extensions
\dx
# Expect: vector, uuid-ossp, pgcrypto.

# Check RLS is enabled
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public' AND rowsecurity = true;
# Expect: 7 rows (all tenant-scoped tables).
```

### NATS

```bash
curl -s http://localhost:8222/varz | jq .version
# Expect: {"version":"2.10.x", ...}

curl -s http://localhost:8222/healthz
# Expect: {"status":"ok"}

# List streams (initially empty)
docker compose exec nats nats --server=nats://localhost:4222 stream ls
```

### Redis

```bash
make redis-cli
PING
# Expect: PONG
```

### Prometheus

Open <http://localhost:9090/targets>. Initially only `prometheus` self-scrape is healthy. Other targets appear in later chunks.

### Caddy

```bash
curl -i http://localhost/
# Expect: 503 with body "chat-assistant: chat-api not yet running. See Chunk 3+."
# (chat-api service comes in Chunk 3.)
```

## Offline SQL / compose validation

Useful in environments without Docker:

```bash
node scripts/validate-sql.mjs           # parse every migration with libpg_query
node scripts/validate-docker-compose.mjs  # YAML structural check
make sql-validate                        # alias
```

## Stopping

```bash
make down         # stop containers, keep volumes
docker compose down -v   # stop AND wipe volumes (DESTRUCTIVE)
```

## Logs

```bash
make logs                          # all services, follow
docker compose logs -f postgres    # single service
```

## Resetting the database

```bash
make down
docker volume rm chat-assistant_pg_data
make up
make migrate
```

## Troubleshooting

- **`pg_isready` fails** — port 5432 may already be in use by a system Postgres. Change `POSTGRES_PORT` in `.env` or stop the conflicting service.
- **Migrator exits non-zero** — check `make logs postgres` for connection errors. Verify `.env` `POSTGRES_PASSWORD` matches what Postgres expects.
- **Caddy 503 on localhost** — expected; chat-api service isn't running yet (Chunk 3).
- **NATS stream ops fail** — services haven't created streams yet (Chunks 7+).
