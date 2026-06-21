#!/usr/bin/env node
/**
 * Validate that every .sql file under migrations/ parses with libpg_query.
 * Exits 0 on success, 1 if any file fails to parse.
 *
 * This is a SYNTAX check only — it does not connect to a database.
 * Full migration verification (extensions, types, triggers) still requires
 * a real Postgres + pgvector instance via docker compose.
 */

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import Module from 'pg-query-emscripten';

const MIGRATIONS_DIR = new URL('../migrations/', import.meta.url).pathname;

async function main() {
  const pgQuery = await new Module();
  const entries = await readdir(MIGRATIONS_DIR);
  const sqlFiles = entries.filter((f) => f.endsWith('.sql')).sort();

  if (sqlFiles.length === 0) {
    console.error('No .sql files found in', MIGRATIONS_DIR);
    process.exit(1);
  }

  let failed = 0;
  for (const file of sqlFiles) {
    const path = join(MIGRATIONS_DIR, file);
    const sql = await readFile(path, 'utf8');
    try {
      pgQuery.parse(sql);
      console.log(`✓ ${file}`);
    } catch (err) {
      console.error(`✗ ${file}: ${err.message}`);
      failed += 1;
    }
  }

  if (failed > 0) {
    console.error(`\n${failed} file(s) failed to parse.`);
    process.exit(1);
  }
  console.log(`\nAll ${sqlFiles.length} migration file(s) parse cleanly.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
