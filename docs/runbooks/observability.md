# Observability

How to monitor the chat-assistant stack in production.

## Metrics

Every service exposes `/metrics` in Prometheus format. The bundled Prometheus
container scrapes them every 15s.

| Service           | Port | Metrics prefix |
| ----------------- | ---- | -------------- |
| chat-api          | 3000 | `chat_api_*`   |
| retrieval-service | 3001 | `retrieval_*`  |
| ingestion-worker  | 3002 | `ingestion_*`  |

Each service also exposes default Node.js metrics
(`process_cpu_*`, `nodejs_eventloop_lag`, `nodejs_gc_duration_seconds`, etc.).

## Custom metrics (chat-api)

| Metric                                     | Type      | Labels                                    |
| ------------------------------------------ | --------- | ----------------------------------------- |
| `chat_api_http_requests_total`             | Counter   | `method`, `route`, `status`               |
| `chat_api_http_request_duration_seconds`   | Histogram | `method`, `route`, `status`               |
| `chat_api_http_in_flight_requests`         | Gauge     | `method`, `route`                         |
| `chat_api_chat_messages_total`             | Counter   | `tenant_plan`, `stream`                   |
| `chat_api_chat_tokens_total`               | Counter   | `tenant_plan`, `kind` (prompt/completion) |
| `chat_api_llm_call_duration_seconds`       | Histogram | `provider`, `model`, `outcome`            |
| `chat_api_llm_call_errors_total`           | Counter   | `provider`, `model`, `reason`             |
| `chat_api_retrieval_call_duration_seconds` | Histogram | `outcome`                                 |
| `chat_api_nats_publish_total`              | Counter   | `subject`, `outcome`                      |
| `chat_api_kb_ingest_total`                 | Counter   | `kind`, `outcome`                         |

## Tracing

Each service initializes an OpenTelemetry SDK on boot with:

- `HttpInstrumentation` — auto-traces inbound + outbound HTTP
- `PgInstrumentation` — Postgres queries
- `IORedisInstrumentation` — Redis calls

If `OTEL_EXPORTER_OTLP_ENDPOINT` is set, traces are exported via OTLP/HTTP.
Otherwise the SDK is a no-op (no spans emitted).

### Trace context propagation

W3C `traceparent` and `tracestate` headers are propagated:

- Inbound HTTP → traced automatically (auto-instrumentation)
- Outbound HTTP (e.g., chat-api → retrieval-service) → injected by axios hook
- Logs include `req.id` (the `X-Request-Id`) but not the trace ID directly;
  pair them via `traceparent` from the incoming request

### Useful queries (Tempo / Jaeger)

```sql
-- Show a single request's full trace.
SELECT * FROM traces
WHERE trace_id = '<trace_id>';

-- Show errors only.
SELECT * FROM traces
WHERE attributes['http.status_code'] >= 500;
```

## Logs

Structured JSON via Pino. Every log includes:

- `level` (fatal, error, warn, info, debug, trace)
- `time` (ISO 8601)
- `pid`, `hostname`
- `service.name` (from OTel resource)
- `req.id` (when in a request context)
- `msg` (event name, e.g., `chat.stream.done`)

### Tailing logs

```bash
docker compose logs -f --tail=200 chat-api
```

### Filtering for errors

```bash
docker compose logs chat-api | jq 'select(.level == 50)'
```

## Health checks

| Endpoint  | Checks                                 |
| --------- | -------------------------------------- |
| `/health` | Process is running (always 200 if up). |
| `/ready`  | Postgres + Redis reachable.            |

Used by:

- Caddy (active health checks)
- Docker Compose `healthcheck` blocks
- Kubernetes `livenessProbe` / `readinessProbe`

## Alerts

See [`ops/alerts/alerts.yml`](../../ops/alerts/alerts.yml) for the rules and
[`docs/runbooks/incidents.md`](./incidents.md) for remediation steps.

Top alerts to wire into your alerting platform:

| Alert                     | Severity | What it means                     |
| ------------------------- | -------- | --------------------------------- |
| `HighErrorRate`           | critical | 5xx > 5% for 5+ minutes           |
| `LLMErrorRateSpike`       | critical | LLM provider returning errors     |
| `RetrievalErrorRateHigh`  | critical | retrieval-service failing         |
| `NATSPublishFailureRate`  | critical | Can't publish to NATS             |
| `HighP99Latency`          | warning  | p99 > 5s on any route             |
| `IngestionBacklogGrowing` | warning  | Workers can't keep up             |
| `DiskSpaceLow`            | warning  | Disk > 85% full                   |
| `PostgresConnectionsHigh` | warning  | > 200 active Postgres connections |

## Dashboards

The repo does not include Grafana dashboards yet. Recommended panels:

- **RED** (Rate, Errors, Duration) for HTTP endpoints, by route.
- **LLM latency** by provider + model (p50/p95/p99).
- **Token usage** by tenant plan + kind.
- **Ingestion throughput** (files / URLs / Q&A processed per minute).
- **Top errors** by `code` field.

Save your dashboards as JSON in `ops/grafana/` so they can be version-controlled.
