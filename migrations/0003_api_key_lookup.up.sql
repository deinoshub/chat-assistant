-- 0003_api_key_lookup.up.sql
-- Add `lookup_key` column to api_keys for fast O(1) lookup.
--
-- Auth flow:
--   1. Client sends `Authorization: Bearer ca_live_xxxx`
--   2. Server computes `lookup_key = sha256(plaintext)` (hex)
--   3. SELECT api_keys WHERE lookup_key = $1  -- index lookup, fast
--   4. Server verifies `bcrypt.compare(plaintext, hashed_key)` -- slow on purpose
--
-- Without lookup_key, we'd have to bcrypt-compare every key on every request
-- (O(n_keys) bcrypt ops per request), which is unacceptable.

BEGIN;

ALTER TABLE api_keys
  ADD COLUMN IF NOT EXISTS lookup_key TEXT NOT NULL DEFAULT '';

-- New rows MUST populate lookup_key at insert time (application code enforces).
-- The DEFAULT '' only matters if there are legacy rows — there shouldn't be,
-- since api_keys are created via chat-api (this service). Production deployment
-- during chunk 0–3 has no rows, so this is safe.

CREATE UNIQUE INDEX IF NOT EXISTS idx_api_keys_lookup
  ON api_keys(lookup_key);

COMMIT;
