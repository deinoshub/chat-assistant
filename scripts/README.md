# scripts/

Utility scripts for development and validation. Most are offline-friendly (no Docker / DB required).

## `validate-sql.mjs`

Validates that every `migrations/*.sql` file parses cleanly with `libpg_query` (via the `pg-query-emscripten` WebAssembly port).

```bash
node scripts/validate-sql.mjs
```

This is a **syntax** check only. It does not connect to a database, so it cannot verify that extensions, types, or triggers actually exist on the target Postgres. Full verification requires running migrations against a real Postgres + pgvector instance.

## `validate-docker-compose.mjs`

Structural validation of `docker-compose.yml`:

- parses as valid YAML
- every service under `services:` has either `image:` or `build:`
- no two services bind the same host port

```bash
node scripts/validate-docker-compose.mjs
```

## Future scripts

- `seed-dev.mjs` — seed a dev tenant + API key (Chunk 3+)
- `run-eval.mjs` — execute RAG golden-set evaluation (Chunk 11+)
