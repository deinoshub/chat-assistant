# Deployment

Production deployment guide for the chat-assistant stack on a single VPS
(or any Linux host with Docker + a public IP / domain).

## Architecture

```
                    Public Internet
                           |
                       DNS A/CNAME
                           |
                       :443 (HTTPS)
                           |
                  +--------+--------+
                  |     Caddy        |  ← TLS termination, rate limit
                  +------------------+
                       |       |
        +--------------+       +--------------+
        |                                  |
   :3000 (chat-api)              internal Docker network
        |                                  |
   +----+----+   +-------------+   +-------+-------+
   | chat-api|---|retrieval-svc|---| ingestion-worker|
   +----+----+   +-------------+   +----------------+
        |              |                    |
   +----+-----+   +---+----+         +------+-----+
   | Postgres |   | Redis |          |   NATS    |
   +----------+   +-------+          +-----------+
```

## Prerequisites

**Host** (single VPS, e.g., Hetzner CX22 / DigitalOcean 4GB):

- Ubuntu 24.04 LTS (or any modern Linux)
- 4 GB RAM minimum (8 GB recommended for headroom)
- 40 GB disk
- Public IPv4 + (optional) IPv6
- Ports 22, 80, 443 reachable from the internet
- Outbound HTTPS allowed (for LLM API calls)

**Domain** (e.g., `chat.example.com`) with an A/CNAME pointing to the VPS IP.

**API keys** (at least one):

- `OPENAI_API_KEY` — OpenAI for embeddings + chat
- `ANTHROPIC_API_KEY` — optional, Anthropic Claude
- `GOOGLE_API_KEY` — optional, Google Gemini

## Initial setup

```bash
# 1. SSH into the VPS and become root.
ssh root@chat.example.com
sudo -i

# 2. Install Docker + Compose plugin.
curl -fsSL https://get.docker.com | sh
apt install -y docker-compose-plugin

# 3. Create a deploy user (no sudo, just docker group).
useradd -m -s /bin/bash deploy
usermod -aG docker deploy
mkdir -p /home/deploy/chat-assistant
chown -R deploy:deploy /home/deploy/chat-assistant

# 4. Switch to deploy user.
su - deploy
cd chat-assistant

# 5. Clone the repo (use a deploy key, not your personal key).
git clone git@github.com:your-org/chat-assistant.git .

# 6. Create .env from template and fill in secrets.
cp .env.example .env
$EDITOR .env   # set INTERNAL_TOKEN, OPENAI_API_KEY, POSTGRES_PASSWORD, PUBLIC_DOMAIN
chmod 600 .env
```

### Required `.env` settings

```bash
# Mandatory
PUBLIC_DOMAIN=chat.example.com
INTERNAL_TOKEN=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 16)
OPENAI_API_KEY=sk-...

# Optional but recommended
ALLOWED_ORIGINS=https://chat.example.com,https://app.example.com
LOG_LEVEL=info
OTEL_EXPORTER_OTLP_ENDPOINT=https://otel-collector.example.com   # if you run Tempo/Jaeger
```

## First boot

```bash
# 1. Pull + build images.
docker compose pull
docker compose build

# 2. Apply database migrations (idempotent).
make migrate

# 3. Start the stack.
docker compose up -d

# 4. Watch logs.
docker compose logs -f chat-api

# 5. Wait for /health to return 200 on every service.
for svc in chat-api retrieval-service ingestion-worker; do
  until [ "$(docker inspect --format='{{.State.Health.Status}}' chat-assistant_${svc}_1 2>/dev/null)" = "healthy" ]; do
    echo "Waiting for ${svc}..."
    sleep 5
  done
done

# 6. Create the first tenant + API key.
docker compose exec chat-api \
  pnpm --filter @chat-assistant/chat-api seed
# Save the printed API key — it's the only time you'll see it.
```

## Smoke tests

```bash
# Public health endpoint (via Caddy).
curl -fsSL https://chat.example.com/health
# → {"status":"ok","info":{...}}

# Create a tenant.
curl -fsSL https://chat.example.com/v1/tenants \
  -H "Content-Type: application/json" \
  -d '{
    "slug": "acme",
    "name": "Acme Corp",
    "llm_provider": "openai",
    "llm_model": "gpt-4o-mini",
    "embedding_model": "text-embedding-3-small"
  }'
# → returns { tenant: {...}, api_key: { plaintext_key: "ca_live_..." } }

# Send a chat message.
curl -fsSL https://chat.example.com/v1/chat \
  -H "Authorization: Bearer ca_live_..." \
  -H "Content-Type: application/json" \
  -d '{
    "external_user_id": "u1",
    "message": "What can you help me with?",
    "stream": false
  }'
```

## Rolling updates

```bash
# 1. Pull new code.
git pull

# 2. Build new images.
docker compose build

# 3. Restart services one at a time.
docker compose up -d --no-deps --force-recreate chat-api
docker compose up -d --no-deps --force-recreate retrieval-service
docker compose up -d --no-deps --force-recreate ingestion-worker

# 4. Watch logs for errors.
docker compose logs --tail=100 -f

# 5. Roll back if needed (see below).
```

### Zero-downtime pattern (optional)

For chat-api specifically:

```bash
# Start the new version as a separate container.
docker compose up -d --no-deps --scale chat-api=2 chat-api-new

# Wait for it to be healthy, then drain the old one.
# (Requires a load balancer that can health-check + drain — e.g., Caddy with active health checks.)
```

For now we accept ~5-10 seconds of downtime on chat-api restart. Retrieval and ingestion are stateless workers, so restart is safe.

## Rollback

```bash
# Option A: Revert to the previous git tag.
git log --oneline -10   # find the previous commit
git checkout <previous-commit-sha>
docker compose build
docker compose up -d --force-recreate

# Option B: Restore DB from backup.
./scripts/backup/restore-postgres.sh /path/to/dump.sql.gz
```

## Database migrations

```bash
# Apply pending migrations.
make migrate

# Roll back the most recent migration.
make migrate-down

# Check current schema version.
docker compose exec postgres psql -U chat_assistant -d chat_assistant \
  -c "SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 5;"
```

## Backups

See [`backup.md`](./backup.md) for the full backup/restore procedure.

Quick start:

```bash
# Add to /etc/cron.d/chat-assistant-backup:
0 3 * * * deploy /home/deploy/chat-assistant/scripts/backup/backup-postgres.sh
```

## Monitoring

The stack exposes `/metrics` on every service for Prometheus scraping.
The included `prometheus` container scrapes them every 15 seconds.

See [`alerts.md`](./alerts.md) for the recommended alert rules.

For Grafana dashboards, see [`observability.md`](./observability.md).

## Environment-specific overrides

For staging or production, copy `.env.example` to `.env.production` and override:

```bash
# Higher rate limits for paid customers.
RATE_LIMIT_PRO_PER_MIN=2000

# Larger embeddings batch for higher throughput.
EMBED_BATCH_SIZE=200

# Tighter NATS retry policy (fewer attempts).
INGESTION_MAX_ATTEMPTS=2
INGESTION_RETRY_BASE_MS=1000
```

Then `docker compose --env-file .env.production up -d`.

## Common operational tasks

### View logs

```bash
docker compose logs -f --tail=200 chat-api
docker compose logs -f --tail=200 retrieval-service
docker compose logs -f --tail=200 ingestion-worker
```

### Tail Postgres queries

```bash
docker compose exec postgres \
  psql -U chat_assistant -d chat_assistant \
  -c "SELECT pid, query, state, NOW() - query_start AS duration FROM pg_stat_activity ORDER BY duration DESC LIMIT 20"
```

### Reset a stuck ingestion

```bash
# Mark stuck docs as failed.
docker compose exec postgres psql -U chat_assistant -d chat_assistant <<SQL
UPDATE kb_documents SET status = 'failed', error = 'manual reset' WHERE status = 'processing';
UPDATE ingestion_jobs SET status = 'failed', last_error = 'manual reset' WHERE status = 'processing';
SQL

# Re-publish events for failed docs (run from host).
./scripts/republish-failed-ingestions.sh
```

### Rotate API keys

```bash
# 1. Create a new key via chat-api (tenant must exist).
NEW_KEY=$(curl -s -X POST https://chat.example.com/v1/tenants/me/keys \
  -H "Authorization: Bearer $OLD_KEY" \
  -H "Content-Type: application/json" \
  -d '{"label": "rotated"}' | jq -r '.plaintext_key')

# 2. Distribute the new key to the customer.

# 3. Revoke the old key.
curl -s -X DELETE https://chat.example.com/v1/tenants/me/keys/$OLD_KEY_ID \
  -H "Authorization: Bearer $NEW_KEY"
```

## Next steps

- Set up the [`backup cron job`](./backup.md)
- Wire [`alerts`](./alerts.md) into your Prometheus + Alertmanager
- Configure DNS + Caddy TLS for `chat.example.com`
- (Optional) Move from single VPS to a managed Postgres + multi-host compose
- (Optional) Wire OTel to a managed observability backend (Grafana Cloud, Honeycomb, etc.)
