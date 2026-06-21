# ADR 0004: Postgres + pgvector (single DB for data + embeddings + conversation)

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

Need a data store that handles:

- Relational data (tenants, conversations, messages, KB metadata)
- Vector embeddings (KB chunks for similarity search)
- Full-text search (BM25 over KB chunk content)
- High consistency (financial-grade isolation per tenant)

## Decision

Use **Postgres 16 + pgvector 0.7** as a single shared database. Vectors stored in `kb_chunks.embedding VECTOR(1536)`; full-text via `tsvector` column + GIN index; similarity via HNSW index.

## Consequences

### Positive

- One DB, one backup, one connection pool, one operational story.
- ACID transactions across tenant data + KB + conversation.
- pgvector reaches reasonable performance (HNSW index handles 100k–10M vectors comfortably).
- BM25 (Postgres `tsvector`) co-located with vector search → hybrid retrieval in a single SQL query.

### Negative

- All services share a DB → coupling. Mitigated by table-prefix discipline and service-level query scopes.
- pgvector performance degrades for very large datasets (>10M vectors per tenant). Mitigation: HNSW, partition by tenant_id if needed.
- Operational load on Postgres grows with all three workloads; plan to scale vertically first, then split retrieval traffic to read-replica.

## Alternatives Considered

- **Pinecone**. Rejected: managed SaaS cost, vendor lock-in, second operational system.
- **Qdrant**. Rejected: adds infra to manage; pgvector is sufficient at this scale.
- **Chroma**. Rejected: not production-grade at multi-tenant scale.
- **Separate vector DB + relational DB**. Rejected: extra operational overhead for benefit not yet proven necessary.

## References

- https://github.com/pgvector/pgvector
- Spec: §5 Data Model
