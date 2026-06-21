import type { Pool } from 'pg';

/**
 * Truncate all tenant-scoped tables. Used to reset state between tests.
 *
 * Uses TRUNCATE ... CASCADE for speed. RLS is bypassed because the test
 * connection runs as a superuser (or at least a role with BYPASSRLS).
 */
export async function truncateAll(pool: Pool): Promise<void> {
  await pool.query(`
    TRUNCATE TABLE
      ingestion_jobs,
      kb_chunks,
      kb_documents,
      messages,
      conversations,
      api_keys,
      tenants
    RESTART IDENTITY CASCADE
  `);
}
