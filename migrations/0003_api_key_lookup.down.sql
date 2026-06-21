-- 0003_api_key_lookup.down.sql
BEGIN;

DROP INDEX IF EXISTS idx_api_keys_lookup;

ALTER TABLE api_keys DROP COLUMN IF EXISTS lookup_key;

COMMIT;
