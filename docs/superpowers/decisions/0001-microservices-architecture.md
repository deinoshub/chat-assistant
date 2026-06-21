# ADR 0001: Microservices architecture (chat-api + retrieval-service + ingestion-worker)

- **Status**: Accepted
- **Date**: 2026-06-21
- **Deciders**: chat-assistant team, user

## Context

The system has three concerns with distinct load profiles and scaling trajectories:

1. **Chat completions** — low-latency HTTP, CPU-light, must scale with concurrent end users.
2. **KB retrieval** — moderate latency, DB-heavy, scales with KB size and tenant count.
3. **KB ingestion** — long-running, CPU-heavy (PDF parse, embed batches), async by nature.

Deployment starts on a single VPS, with the goal of horizontal scale.

## Decision

Adopt **microservices** — three independent NestJS services:

- `chat-api` — public HTTP, SSE streaming.
- `retrieval-service` — internal HTTP, hybrid search.
- `ingestion-worker` — NATS consumer, no public HTTP.

Communication via NATS JetStream (async jobs) and HTTP (sync retrieval). Each service has its own Docker image and can scale independently via `docker compose` replicas.

## Consequences

### Positive

- Independent scaling: chat-api can run 4 replicas while ingestion-worker runs 1.
- Failure isolation: ingestion crash doesn't affect chat.
- Clear ownership boundaries per service.
- Easier to migrate individual services to separate VMs later.

### Negative

- Network hop overhead (~1ms within Docker network — acceptable).
- More boilerplate (3× package.json, 3× Dockerfile, 3× tsconfig).
- Debugging distributed traces requires OpenTelemetry.
- Higher risk of inconsistency (need contract tests).

## Alternatives Considered

- **Modular monolith** (single NestJS app, multiple modules). Rejected because user explicitly chose microservices for future-proofing.
- **True microservices with separate DBs per service** (database-per-service pattern). Rejected as overkill — adds operational complexity and cross-service joins; single Postgres with tenant_id scoping is sufficient at this scale.

## References

- Spec: §4 Architecture
- Implementation plan: Chunks 3, 5, 7
