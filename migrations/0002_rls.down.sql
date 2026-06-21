-- 0002_rls.down.sql
-- Reverse 0002_rls.

BEGIN;

DROP POLICY IF EXISTS tenant_self ON tenants;
DROP POLICY IF EXISTS tenant_isolation ON api_keys;
DROP POLICY IF EXISTS tenant_isolation ON ingestion_jobs;
DROP POLICY IF EXISTS tenant_isolation ON kb_chunks;
DROP POLICY IF EXISTS tenant_isolation ON kb_documents;
DROP POLICY IF EXISTS tenant_isolation ON messages;
DROP POLICY IF EXISTS tenant_isolation ON conversations;

ALTER TABLE tenants        DISABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys       DISABLE ROW LEVEL SECURITY;
ALTER TABLE ingestion_jobs DISABLE ROW LEVEL SECURITY;
ALTER TABLE kb_chunks      DISABLE ROW LEVEL SECURITY;
ALTER TABLE kb_documents   DISABLE ROW LEVEL SECURITY;
ALTER TABLE messages       DISABLE ROW LEVEL SECURITY;
ALTER TABLE conversations  DISABLE ROW LEVEL SECURITY;

DROP FUNCTION IF EXISTS current_tenant_id() CASCADE;

COMMIT;
