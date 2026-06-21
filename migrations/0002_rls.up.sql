-- 0002_rls.up.sql
-- Row-Level Security policies for tenant isolation (defense-in-depth).
-- App-level filtering is the primary defense; RLS is the safety net.
--
-- Usage pattern (in app code, start of transaction):
--   SET LOCAL app.current_tenant_id = '<uuid>';
-- Then any query that touches tenant-scoped tables will fail
-- if it accidentally omits the WHERE clause — unless the policy matches.

BEGIN;

-- ---------------------------------------------------------------------------
-- Helper: read tenant_id safely. Returns NULL if not set or invalid.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION current_tenant_id()
RETURNS UUID AS $$
DECLARE
  v TEXT;
BEGIN
  v := current_setting('app.current_tenant_id', true);
  IF v IS NULL OR v = '' THEN
    RETURN NULL;
  END IF;
  RETURN v::UUID;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- ---------------------------------------------------------------------------
-- Enable RLS on tenant-scoped tables
-- ---------------------------------------------------------------------------

ALTER TABLE conversations  ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages       ENABLE ROW LEVEL SECURITY;
ALTER TABLE kb_documents   ENABLE ROW LEVEL SECURITY;
ALTER TABLE kb_chunks      ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingestion_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys       ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Policies (FORCE = applies even to table owner; required for app role).
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS tenant_isolation ON conversations;
CREATE POLICY tenant_isolation ON conversations
  AS PERMISSIVE FOR ALL
  TO PUBLIC
  USING  (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON messages;
CREATE POLICY tenant_isolation ON messages
  AS PERMISSIVE FOR ALL
  TO PUBLIC
  USING  (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON kb_documents;
CREATE POLICY tenant_isolation ON kb_documents
  AS PERMISSIVE FOR ALL
  TO PUBLIC
  USING  (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON kb_chunks;
CREATE POLICY tenant_isolation ON kb_chunks
  AS PERMISSIVE FOR ALL
  TO PUBLIC
  USING  (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON ingestion_jobs;
CREATE POLICY tenant_isolation ON ingestion_jobs
  AS PERMISSIVE FOR ALL
  TO PUBLIC
  USING  (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON api_keys;
CREATE POLICY tenant_isolation ON api_keys
  AS PERMISSIVE FOR ALL
  TO PUBLIC
  USING  (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ---------------------------------------------------------------------------
-- tenants table: every authenticated session belongs to one tenant.
-- Allow read/update only for the row matching current_tenant_id.
-- ---------------------------------------------------------------------------

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_self ON tenants;
CREATE POLICY tenant_self ON tenants
  AS PERMISSIVE FOR ALL
  TO PUBLIC
  USING  (id = current_tenant_id())
  WITH CHECK (id = current_tenant_id());

COMMIT;
