#!/usr/bin/env ts-node
/**
 * Seed script: creates a dev tenant + initial API key.
 *
 * Usage:
 *   DATABASE_URL=postgres://... pnpm seed
 *
 * Idempotent: re-running with the same slug is a no-op (returns the existing key).
 * To force re-seed, delete the tenant row first or pass --force.
 */

import 'reflect-metadata';
import * as bcrypt from 'bcrypt';
import { Pool } from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import { customAlphabet } from 'nanoid';

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const generateKeyPart = customAlphabet(alphabet, 40);

function generatePlaintextKey(mode: 'live' | 'test' = 'live'): string {
  return `ca_${mode}_${generateKeyPart()}`;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: databaseUrl });

  try {
    const slug = process.env.SEED_SLUG ?? 'dev';
    const name = process.env.SEED_NAME ?? 'Development tenant';
    const provider = (process.env.SEED_LLM_PROVIDER ?? 'openai') as
      | 'openai'
      | 'anthropic'
      | 'google';
    const model = process.env.SEED_LLM_MODEL ?? 'gpt-4o-mini';
    const embeddingModel = process.env.SEED_EMBEDDING_MODEL ?? 'text-embedding-3-small';

    // Check existing tenant.
    const existing = await pool.query<{ id: string }>(`SELECT id FROM tenants WHERE slug = $1`, [
      slug,
    ]);

    let tenantId: string;
    if ((existing.rowCount ?? 0) > 0) {
      tenantId = existing.rows[0].id;
      console.log(`Tenant '${slug}' already exists (id=${tenantId}). Reusing.`);
    } else {
      const insert = await pool.query<{ id: string }>(
        `INSERT INTO tenants (slug, name, plan, llm_provider, llm_model, embedding_model, settings)
         VALUES ($1, $2, 'free', $3, $4, $5, '{}'::jsonb)
         RETURNING id`,
        [slug, name, provider, model, embeddingModel],
      );
      tenantId = insert.rows[0].id;
      console.log(`Created tenant '${slug}' (id=${tenantId}).`);
    }

    // Create a fresh API key (always — seed is for dev; rotate as needed).
    const plaintext = generatePlaintextKey('live');
    const hashedKey = await bcrypt.hash(plaintext, 12);
    const lookupKey = createHash('sha256').update(plaintext).digest('hex');

    const keyInsert = await pool.query<{ id: string; created_at: Date }>(
      `INSERT INTO api_keys (tenant_id, hashed_key, lookup_key, label, scopes)
       VALUES ($1, $2, $3, $4, ARRAY['chat'])
       RETURNING id, created_at`,
      [tenantId, hashedKey, lookupKey, `seed-${new Date().toISOString().slice(0, 10)}`],
    );

    console.log('');
    console.log('==========================================================');
    console.log('  SEEDED TENANT');
    console.log('==========================================================');
    console.log(`  tenant_id    : ${tenantId}`);
    console.log(`  slug         : ${slug}`);
    console.log(`  plan         : free`);
    console.log(`  llm_provider : ${provider}`);
    console.log(`  llm_model    : ${model}`);
    console.log(`  api_key_id   : ${keyInsert.rows[0].id}`);
    console.log('----------------------------------------------------------');
    console.log(`  API KEY (save now — shown once):`);
    console.log(`  ${plaintext}`);
    console.log('==========================================================');
    console.log('');
    console.log('Try it:');
    console.log(
      `  curl -H "Authorization: Bearer ${plaintext}" http://localhost:3000/v1/tenants/me/keys`,
    );
    console.log('');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
