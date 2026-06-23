# retrieval-service

Internal HTTP service for hybrid KB search. Not exposed publicly — chat-api calls it over the internal Docker network.

## Responsibilities

- Embed queries (with Redis cache)
- Run hybrid search: pgvector cosine + tsvector BM25 → RRF fusion → optional keyword-overlap rerank
- All queries scoped to `tenant_id`
- Return top-K chunks with citations + diagnostic timings

## Endpoints

| Method | Path           | Auth                                     | Description            |
| ------ | -------------- | ---------------------------------------- | ---------------------- |
| GET    | `/health`      | public                                   | Liveness               |
| GET    | `/ready`       | public                                   | Readiness (DB + Redis) |
| GET    | `/metrics`     | public                                   | Prometheus scrape      |
| POST   | `/v1/retrieve` | `Authorization: Bearer <INTERNAL_TOKEN>` | Hybrid retrieval       |

## Retrieval algorithm

```
1. Embed query (Redis cache, key = sha256(query + model))
2. Parallel:
     a. Vector search: pgvector cosine top 50 (HNSW index)
     b. BM25 search: tsvector ts_rank_cd top 50 (GIN index)
3. Reciprocal Rank Fusion (RRF, k=60) → top 20
4. Optional rerank (chunk 5 = keyword overlap boost) → top K
5. Return chunks with scores + timings
```

## Auth

Internal-only. Every request to `/v1/retrieve` must include `Authorization: Bearer <INTERNAL_TOKEN>`. The token is shared between chat-api and retrieval-service via env (NOT a per-tenant API key).

In production, retrieval-service should be bound to the internal Docker network only (no public port).

## Local dev

```bash
# From repo root
make up                                          # infra
make migrate                                     # apply migrations

cd services/retrieval-service
DATABASE_URL=postgres://chat_assistant:changeme@localhost:5432/chat_assistant \
REDIS_URL=redis://localhost:6379 \
INTERNAL_TOKEN=changeme-internal-token-32-bytes-min \
OPENAI_API_KEY=sk-... \
EMBEDDING_MODEL=text-embedding-3-small \
pnpm dev
```

## Testing

```bash
pnpm test:unit         # offline (no DB required)
pnpm test:integration  # auto-skip without DATABASE_URL + OPENAI_API_KEY
pnpm test:e2e          # e2e against Testcontainers (added in Chunk 11)
```
