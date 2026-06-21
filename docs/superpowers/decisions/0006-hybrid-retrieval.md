# ADR 0006: Hybrid retrieval (pgvector cosine + tsvector BM25 → RRF → optional rerank)

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

Pure vector similarity misses exact keyword matches (product names, error codes, IDs). Pure BM25 misses semantic paraphrase. Goal: high recall across both regimes.

## Decision

Use **hybrid retrieval**:

1. **Vector search** via pgvector cosine → top-50 chunks.
2. **BM25 search** via Postgres `tsvector` + `ts_rank_cd` → top-50 chunks.
3. **Reciprocal Rank Fusion** (RRF, k=60) to merge the two ranked lists → top-20.
4. **Optional cross-encoder rerank** (e.g., `cross-encoder/ms-marco-MiniLM-L-6-v2` via `transformers.js` or external API) → top-K (default 5).

Top-K is configurable per tenant via `tenants.settings.top_k`.

## Consequences

### Positive

- Robust to both keyword-heavy and paraphrase-heavy queries.
- Single SQL query can return both rankings (using CTEs).
- Optional rerank improves precision at modest latency cost (~30-80ms for MiniLM).

### Negative

- Two indexes to maintain (HNSW + GIN).
- Rerank adds compute/latency. Make it opt-in per tenant.
- More complex than either pure approach.

## Alternatives Considered

- **Pure vector search**. Faster to build but misses keyword recall.
- **Pure BM25**. Cheaper but misses semantic.
- **HyDE** (hypothetical document embeddings). More complex; deferred.

## References

- Spec: §4.2.2, §6.1
