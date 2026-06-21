-- 0001_schema.down.sql
-- Reverse 0001_schema. Drops everything in reverse dependency order.

BEGIN;

DROP TABLE IF EXISTS ingestion_jobs CASCADE;
DROP TABLE IF EXISTS kb_chunks CASCADE;
DROP TABLE IF EXISTS kb_documents CASCADE;
DROP TABLE IF EXISTS messages CASCADE;
DROP TABLE IF EXISTS conversations CASCADE;
DROP TABLE IF EXISTS api_keys CASCADE;
DROP TABLE IF EXISTS tenants CASCADE;

DROP FUNCTION IF EXISTS kb_chunks_tsv_update() CASCADE;
DROP FUNCTION IF EXISTS set_updated_at() CASCADE;

-- Extensions are intentionally NOT dropped — they may be used by other DBs.
-- DROP EXTENSION IF EXISTS vector;
-- DROP EXTENSION IF EXISTS "uuid-ossp";
-- DROP EXTENSION IF EXISTS pgcrypto;

COMMIT;
