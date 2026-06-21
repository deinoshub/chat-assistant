-- migrations/postgres-init/01-extensions.sql
-- Runs automatically on first container start (via docker-entrypoint-initdb.d).
-- golang-migrate then applies all 0001_schema.up.sql, 0002_rls.up.sql, etc.

-- Enable extensions in the main database. The migrator's own 0001_schema.up.sql
-- also enables these (idempotent with IF NOT EXISTS) — having both ensures
-- extensions are present even on a fresh DB before the migrator runs.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;
