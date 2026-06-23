# Incident runbook

Common incidents and remediation steps. Each section corresponds to an alert
in `ops/alerts/alerts.yml`.

> **Before you start**: subscribe to `#incidents` channel, open a war room
> thread, and announce your handle. Then start diagnosing.

## High error rate

**Symptom**: 5xx > 5% for 5+ minutes.

1. Check which routes are failing:
   ```promql
   sum by (route, status) (rate(chat_api_http_requests_total[5m]))
   ```
2. Tail logs:
   ```bash
   docker compose logs --tail=200 -f chat-api | grep -i error
   ```
3. If the failure is from one LLM provider, check upstream status page (status.openai.com, etc.).
4. If 5xx is on `/v1/chat`, check LLM provider credentials and rate limits.
5. If 5xx is on `/v1/kb/*`, check ingestion-worker + NATS:
   ```bash
   docker compose logs --tail=100 ingestion-worker
   ```
6. If 5xx is on `/v1/conversations/*` or `/v1/tenants/*`, check Postgres health:
   ```bash
   docker compose exec postgres pg_isready -U chat_assistant
   ```

## Retrieval failures

**Symptom**: retrieval-service error rate > 5%.

1. Check retrieval-service logs:
   ```bash
   docker compose logs --tail=200 retrieval-service
   ```
2. Check OpenAI API key + embedding quota.
3. Verify pgvector extension is loaded:
   ```bash
   docker compose exec postgres psql -U chat_assistant -d chat_assistant \
     -c "SELECT extname FROM pg_extension WHERE extname='vector'"
   ```
4. Check Redis connectivity:
   ```bash
   docker compose exec redis redis-cli ping
   ```

## Connection pool saturation

**Symptom**: Postgres connections > 200.

1. Identify the top connection holders:
   ```sql
   SELECT application_name, state, count(*)
   FROM pg_stat_activity
   GROUP BY application_name, state
   ORDER BY count DESC;
   ```
2. If chat-api is the top holder, check if there's a runaway query:
   ```sql
   SELECT pid, query, NOW() - query_start AS duration
   FROM pg_stat_activity
   WHERE application_name = 'chat-api'
   ORDER BY duration DESC LIMIT 10;
   ```
3. Kill long-running queries:
   ```sql
   SELECT pg_cancel_backend(pid);  -- graceful
   SELECT pg_terminate_backend(pid);  -- forceful
   ```
4. Consider raising `DATABASE_POOL_MAX` (default 10 per service).

## Ingestion backlog

**Symptom**: Ingestion success rate < 90% of incoming messages.

1. Check ingestion-worker logs:
   ```bash
   docker compose logs --tail=200 ingestion-worker | grep -E "failed|error"
   ```
2. Check failed documents:
   ```sql
   SELECT id, title, error, status, updated_at
   FROM kb_documents
   WHERE status = 'failed' AND updated_at > NOW() - INTERVAL '1 hour'
   ORDER BY updated_at DESC LIMIT 20;
   ```
3. Reset stuck documents and re-publish (see `deploy.md`):
   ```bash
   docker compose exec postgres psql -U chat_assistant -d chat_assistant <<SQL
   UPDATE kb_documents SET status='failed' WHERE status='processing';
   SQL
   ./scripts/republish-failed-ingestions.sh
   ```
4. If the failure is on every PDF, check `pdf-parse` package is loaded (run `docker compose exec ingestion-worker node -e "require('pdf-parse')"`).

## LLM upstream slow

**Symptom**: p95 latency > 30s on a provider.

1. Check upstream status.
2. Check `LLM_MAX_ATTEMPTS` and `LLM_RETRY_BASE_MS` env vars (lower retries = faster fail).
3. Consider switching the affected tenant's `llm_model` to a faster one.
4. If widespread, set rate limits via chat-api to shed load:
   ```bash
   # Emergency: lower per-tenant limits.
   RATE_LIMIT_FREE_PER_MIN=10 RATE_LIMIT_PRO_PER_MIN=100 \
     docker compose up -d --force-recreate chat-api
   ```

## Rate limit churn

**Symptom**: A tenant sustained rate-limit activity.

1. Identify the tenant:
   ```bash
   docker compose exec redis redis-cli --scan --pattern 'rl:*' | head
   ```
2. Look up the tenant in the DB:
   ```sql
   SELECT slug, plan, created_at FROM tenants WHERE id = '<uuid>';
   ```
3. Contact the customer — they may want to upgrade.

## Out of disk

**Symptom**: Disk > 85%.

1. Find the biggest directories:
   ```bash
   docker system df
   du -sh /var/lib/docker/ /var/lib/postgresql /var/backups/chat-assistant 2>/dev/null
   ```
2. Clean old Docker images:
   ```bash
   docker image prune -a --filter "until=168h"
   ```
3. Move backups off-host (S3) and prune local copies:
   ```bash
   find /var/backups/chat-assistant -mtime +14 -delete
   ```
4. If Postgres is the culprit, vacuum and reindex:
   ```bash
   docker compose exec postgres psql -U chat_assistant -d chat_assistant \
     -c "VACUUM FULL ANALYZE"
   ```

## TLS / Caddy issues

**Symptom**: HTTPS not working, browser shows certificate error.

1. Check Caddy logs:
   ```bash
   docker compose logs caddy
   ```
2. Verify DNS points to the server:
   ```bash
   dig +short chat.example.com
   ```
3. Force Caddy to re-issue:
   ```bash
   docker compose restart caddy
   ```
4. If behind a CDN, ensure `PUBLIC_DOMAIN` matches the SNI hostname.

## Escalation

1. Check `docs/runbooks/deploy.md` for procedures.
2. Check `#oncall` Slack channel.
3. Open an incident in your incident management tool (PagerDuty / Opsgenie / etc.).
4. After resolution, write a post-mortem and add the alert to this runbook if it wasn't covered.

## Useful queries

### All recent errors

```bash
docker compose logs --since 10m chat-api | jq 'select(.level >= 40)'
```

### Postgres slow log

```sql
SELECT query, calls, mean_exec_time, total_exec_time
FROM pg_stat_statements
ORDER BY mean_exec_time DESC LIMIT 20;
```

### NATS stream info

```bash
docker compose exec nats nats stream info KB_INGEST
docker compose exec nats nats stream info KB_EVENTS
```

### Top tenants by request volume

```sql
-- Approximate; chat-api doesn't currently log per-tenant request volume.
SELECT t.slug, count(m.id) AS messages_24h
FROM tenants t
JOIN conversations c ON c.tenant_id = t.id
JOIN messages m ON m.conversation_id = c.id
WHERE m.created_at > NOW() - INTERVAL '24 hours'
GROUP BY t.slug
ORDER BY messages_24h DESC LIMIT 10;
```
