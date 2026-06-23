# RAG Eval

A small set of ground-truth queries for measuring retrieval quality.

## Files

- `rag-eval.json` — five Q&A entries with `expected_keywords` and `expected_document_titles`.
- `run-rag-eval.ts` — Node script that hits the retrieval-service and computes:
  - **Hit-rate @5** — % of queries where at least one returned chunk matches an expected document title.
  - **Mean keyword coverage** — average fraction of expected keywords present in retrieved chunks.

## Usage

```bash
INTERNAL_TOKEN=xxx \
RETRIEVAL_SERVICE_URL=http://localhost:3001 \
TENANT_ID=$(psql -tA -c 'SELECT id FROM tenants LIMIT 1') \
  ts-node --transpile-only evals/run-rag-eval.ts
```

The script exits with code 1 if hit-rate < 60% or keyword coverage < 50%.

## Adding new queries

Append to `rag-eval.json` with this shape:

```json
{
  "id": "unique-id",
  "query": "natural-language question",
  "expected_keywords": ["must", "appear", "in", "answer"],
  "expected_document_titles": ["Doc Title 1", "Doc Title 2"]
}
```

Both fields are checked as case-insensitive substrings.

## Notes

- This is intentionally a small set. As you grow the KB, expand it to 50–100 entries
  covering common customer questions and edge cases.
- For a fuller eval, also measure **answer faithfulness** (does the LLM response match
  the cited chunks?) and **citation precision** (% of citations that are relevant).
- See `load-tests/` for performance benchmarks.
