# ingestion-worker

NATS JetStream consumer for KB ingestion (file / URL / Q&A).

## Responsibilities

- Consume `kb.ingest.file`, `kb.ingest.url`, `kb.ingest.qa` from the
  `KB_INGEST` JetStream stream.
- Parse the source (PDF/DOCX/TXT, HTML, or Q&A literal).
- Chunk text (paragraph/sentence/word aware, configurable size + overlap).
- Embed chunks in batches via OpenAI (Redis-cached).
- Replace `kb_chunks` for the document and mark `kb_documents.status='ready'`.
- Emit `kb.document.ready` / `kb.document.failed` on the `KB_EVENTS` stream.

## Endpoints (internal only)

- `GET /health` — liveness
- `GET /ready` — Postgres + Redis readiness
- `GET /metrics` — Prometheus

## Environment

See `.env.example` at the repo root. Required:

- `DATABASE_URL`
- `REDIS_URL`
- `NATS_URL`
- `OPENAI_API_KEY`
- `EMBEDDING_MODEL` (default `text-embedding-3-small`)
- `UPLOADS_DIR` (default `/uploads`, mounted volume)

## Local dev

```bash
pnpm --filter @chat-assistant/ingestion-worker dev
```

## Run tests

```bash
pnpm --filter @chat-assistant/ingestion-worker test
```
