-- 0001_schema.up.sql
-- Initial schema for chat-assistant core.
-- Tables: tenants, api_keys, conversations, messages, kb_documents, kb_chunks, ingestion_jobs.
-- Idempotent: safe to re-run (uses IF NOT EXISTS where supported).

BEGIN;

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS vector;       -- pgvector
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";  -- uuid_generate_v4 fallback
CREATE EXTENSION IF NOT EXISTS pgcrypto;     -- gen_random_uuid()

-- ---------------------------------------------------------------------------
-- Helper functions (reusable triggers)
-- ---------------------------------------------------------------------------

-- Generic updated_at touch trigger.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Auto-populate tsv from content for kb_chunks.
CREATE OR REPLACE FUNCTION kb_chunks_tsv_update()
RETURNS TRIGGER AS $$
BEGIN
  NEW.tsv := to_tsvector('english', COALESCE(NEW.content, ''));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Enums (as CHECK constraints, not enum types — easier migrations later)
-- ---------------------------------------------------------------------------

-- tenant.plan: free | pro | enterprise
-- tenant.llm_provider: openai | anthropic | google
-- message.role: user | assistant | system | tool
-- kb_documents.source_type: file | url | qa
-- kb_documents.status: pending | processing | ready | failed
-- ingestion_jobs.type / status: same vocabularies as above

-- ---------------------------------------------------------------------------
-- tenants
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS tenants (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  plan            TEXT NOT NULL DEFAULT 'free'
                    CHECK (plan IN ('free', 'pro', 'enterprise')),
  llm_provider    TEXT NOT NULL
                    CHECK (llm_provider IN ('openai', 'anthropic', 'google')),
  llm_model       TEXT NOT NULL,
  embedding_model TEXT NOT NULL,
  system_prompt   TEXT,
  settings        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenants_slug ON tenants(slug);

DROP TRIGGER IF EXISTS trg_tenants_updated_at ON tenants;
CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON tenants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- api_keys
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS api_keys (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  hashed_key   TEXT NOT NULL UNIQUE,                       -- bcrypt(cost=12)
  label        TEXT,
  scopes       TEXT[] NOT NULL DEFAULT ARRAY['chat']::TEXT[],
  expires_at   TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_keys_tenant ON api_keys(tenant_id);

-- ---------------------------------------------------------------------------
-- conversations
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS conversations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  external_user_id TEXT NOT NULL,
  channel          TEXT,                                    -- nullable
  title            TEXT,
  summary          TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_tenant_user
  ON conversations(tenant_id, external_user_id);

CREATE INDEX IF NOT EXISTS idx_conversations_tenant_updated
  ON conversations(tenant_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON conversations;
CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON conversations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL
                    CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content         TEXT NOT NULL,
  citations       JSONB,                                    -- [{document_id, chunk_id, score, snippet}]
  token_count     INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_time
  ON messages(tenant_id, conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- kb_documents
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS kb_documents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  source_type  TEXT NOT NULL
                  CHECK (source_type IN ('file', 'url', 'qa')),
  title        TEXT NOT NULL,
  source_uri   TEXT,                                        -- nullable (e.g. for Q&A)
  status       TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'processing', 'ready', 'failed')),
  error        TEXT,
  metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kb_documents_tenant_status
  ON kb_documents(tenant_id, status);

DROP TRIGGER IF EXISTS trg_kb_documents_updated_at ON kb_documents;
CREATE TRIGGER trg_kb_documents_updated_at
  BEFORE UPDATE ON kb_documents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- kb_chunks
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS kb_chunks (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  document_id  UUID NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
  chunk_index  INTEGER NOT NULL,
  content      TEXT NOT NULL,
  token_count  INTEGER,
  -- Dim 1536 matches text-embedding-3-small (default embedding model).
  -- Refactor to multi-dim (separate tables or unconstrained vector) when needed.
  embedding    VECTOR(1536),
  tsv          TSVECTOR,
  metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kb_chunks_tenant_doc
  ON kb_chunks(tenant_id, document_id);

CREATE INDEX IF NOT EXISTS idx_kb_chunks_tsv
  ON kb_chunks USING GIN(tsv);

-- HNSW index on embedding. vector_cosine_ops matches our cosine similarity usage.
CREATE INDEX IF NOT EXISTS idx_kb_chunks_embedding
  ON kb_chunks USING HNSW(embedding vector_cosine_ops);

DROP TRIGGER IF EXISTS trg_kb_chunks_tsv ON kb_chunks;
CREATE TRIGGER trg_kb_chunks_tsv
  BEFORE INSERT OR UPDATE OF content ON kb_chunks
  FOR EACH ROW EXECUTE FUNCTION kb_chunks_tsv_update();

-- ---------------------------------------------------------------------------
-- ingestion_jobs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS ingestion_jobs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  document_id  UUID NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
  type         TEXT NOT NULL
                  CHECK (type IN ('file', 'url', 'qa')),
  status       TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'processing', 'ready', 'failed')),
  attempts     INTEGER NOT NULL DEFAULT 0,
  last_error   TEXT,
  payload      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_tenant_status
  ON ingestion_jobs(tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_document
  ON ingestion_jobs(document_id);

COMMIT;
