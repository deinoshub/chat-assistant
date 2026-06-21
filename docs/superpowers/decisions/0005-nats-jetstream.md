# ADR 0005: NATS JetStream as async broker

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

Need a message broker for:

- Async KB ingestion jobs (file/URL/Q&A processing)
- Inter-service events (e.g., `kb.document.ready`)
- Built-in retry with backoff
- Single-binary deployment (simple VPS operation)

## Decision

Use **NATS JetStream 2.10** as the broker. Streams configured per domain:

- `KB_INGEST` stream — subjects `kb.ingest.file`, `kb.ingest.url`, `kb.ingest.qa`
- `KB_EVENTS` stream — subjects `kb.document.ready`, `kb.document.failed`

Each subject has max-delivery=3 and backoff `[1m, 5m, 15m]`.

## Consequences

### Positive

- Single binary, ~15MB Docker image.
- Built-in persistence, replay, dead-letter via max-delivery.
- Subject-based routing → no exchange/queue declaration ceremony (vs RabbitMQ).
- Easy to scale out workers (durable consumers with queue group).

### Negative

- JetStream ordering is per-subject, not per-tenant. If ordering matters per-tenant, must use subject-per-tenant (operational cost).
- No native UI like RabbitMQ Management. Use `nats` CLI + custom dashboards.
- Less mature client libraries in some languages (not relevant for us — Node SDK is solid).

## Alternatives Considered

- **RabbitMQ**. More mature, better UI, but heavier image (~100MB+) and more complex topology config. Deferred unless NATS proves insufficient.
- **Redis Streams**. Rejected: weaker durability guarantees, fewer operational features (DLQ, replay).
- **Kafka**. Rejected: massive overkill for this scale; high operational cost.

## References

- https://docs.nats.io/nats-concepts/jetstream
- Spec: §4.3, §6.2
