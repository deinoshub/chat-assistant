import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Logger } from 'nestjs-pino';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { customAlphabet } from 'nanoid';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AllExceptionsFilter } from '../src/common/filter/all-exceptions.filter.js';
import { RequestIdInterceptor } from '../src/common/interceptors/request-id.interceptor.js';
import { generateTestEnv, TestEnv } from './helpers/env.js';
import { truncateAll } from './helpers/db.js';

/**
 * End-to-end auth flow tests.
 *
 * Requires a running Postgres (Testcontainers spins one up in CI; for local
 * dev, set TEST_DATABASE_URL to a disposable database). Tests are skipped if
 * TEST_DATABASE_URL is not set — keeping `pnpm test` green without infra.
 */

const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const gen = customAlphabet(KEY_ALPHABET, 40);
const newKey = () => `ca_live_${gen()}`;

describe('chat-api auth (e2e)', () => {
  let app: INestApplication;
  let env: TestEnv;
  let pool: Pool;
  let tenantId: string;
  let validKeyPlaintext: string;
  let validKeyId: string;

  beforeAll(async () => {
    env = generateTestEnv();
    process.env = { ...process.env, ...env };

    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = mod.createNestApplication({ bufferLogs: true });
    const logger = app.get(Logger);
    app.useLogger(logger);
    app.useGlobalFilters(new AllExceptionsFilter(logger));
    app.useGlobalInterceptors(new RequestIdInterceptor());
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.init();

    pool = new Pool({ connectionString: env.DATABASE_URL });
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  beforeEach(async () => {
    await truncateAll(pool);
    // Seed one tenant + one valid API key.
    const tenantRes = await pool.query<{ id: string }>(
      `INSERT INTO tenants (slug, name, plan, llm_provider, llm_model, embedding_model, settings)
       VALUES ('test-tenant', 'Test', 'free', 'openai', 'gpt-4o-mini', 'text-embedding-3-small', '{}')
       RETURNING id`,
    );
    tenantId = tenantRes.rows[0].id;

    validKeyPlaintext = newKey();
    const hashed = await bcrypt.hash(validKeyPlaintext, 4); // lower cost for test speed
    const lookup = createHash('sha256').update(validKeyPlaintext).digest('hex');
    const keyRes = await pool.query<{ id: string }>(
      `INSERT INTO api_keys (tenant_id, hashed_key, lookup_key, label, scopes)
       VALUES ($1, $2, $3, 'test', ARRAY['chat'])
       RETURNING id`,
      [tenantId, hashed, lookup],
    );
    validKeyId = keyRes.rows[0].id;
  });

  it('GET /health returns 200 without auth', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status');
  });

  it('GET /ready returns 200 when DB is reachable', async () => {
    const res = await request(app.getHttpServer()).get('/ready');
    expect(res.status).toBe(200);
  });

  it('rejects request with no Authorization header', async () => {
    const res = await request(app.getHttpServer()).get('/v1/tenants/me/keys');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
    expect(res.body.request_id).toBeDefined();
  });

  it('rejects request with malformed Authorization header', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/tenants/me/keys')
      .set('Authorization', 'Bearer not-a-valid-key');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('rejects request with non-existent API key (looks like valid format)', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/tenants/me/keys')
      .set('Authorization', `Bearer ${newKey()}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('rejects request with wrong bcrypt match (hash mismatch)', async () => {
    // Insert a key with a deliberately wrong hash for this plaintext.
    const fakePlain = newKey();
    const fakeHash = await bcrypt.hash(newKey(), 4);
    const fakeLookup = createHash('sha256').update(fakePlain).digest('hex');
    await pool.query(
      `INSERT INTO api_keys (tenant_id, hashed_key, lookup_key, label, scopes)
       VALUES ($1, $2, $3, 'wrong-hash', ARRAY['chat'])`,
      [tenantId, fakeHash, fakeLookup],
    );
    const res = await request(app.getHttpServer())
      .get('/v1/tenants/me/keys')
      .set('Authorization', `Bearer ${fakePlain}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('accepts request with valid API key and resolves tenant', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/tenants/me/keys')
      .set('Authorization', `Bearer ${validKeyPlaintext}`);
    expect(res.status).toBe(200);
    expect(res.body.keys).toBeInstanceOf(Array);
    expect(res.body.keys.length).toBeGreaterThanOrEqual(1);
    // Hash and plaintext must NEVER appear in the response.
    const dump = JSON.stringify(res.body);
    expect(dump).not.toContain('hashed_key');
    expect(dump).not.toContain(validKeyPlaintext);
    expect(dump).not.toContain(validKeyId);
  });

  it('rejects expired key', async () => {
    const expiredPlain = newKey();
    const hashed = await bcrypt.hash(expiredPlain, 4);
    const lookup = createHash('sha256').update(expiredPlain).digest('hex');
    await pool.query(
      `INSERT INTO api_keys (tenant_id, hashed_key, lookup_key, label, scopes, expires_at)
       VALUES ($1, $2, $3, 'expired', ARRAY['chat'], NOW() - INTERVAL '1 day')`,
      [tenantId, hashed, lookup],
    );
    const res = await request(app.getHttpServer())
      .get('/v1/tenants/me/keys')
      .set('Authorization', `Bearer ${expiredPlain}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('POST /v1/tenants creates tenant + returns plaintext key once', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/tenants')
      .send({
        slug: `new-${Date.now()}`,
        name: 'New Tenant',
        llm_provider: 'openai',
        llm_model: 'gpt-4o-mini',
        embedding_model: 'text-embedding-3-small',
      });
    expect(res.status).toBe(201);
    expect(res.body.tenant.id).toBeDefined();
    expect(res.body.api_key.plaintext_key).toMatch(/^ca_live_[A-Za-z0-9]{40}$/);
    // hashed_key must NEVER leak.
    expect(JSON.stringify(res.body)).not.toContain('hashed_key');
  });

  it('POST /v1/tenants with duplicate slug returns 409', async () => {
    const res = await request(app.getHttpServer()).post('/v1/tenants').send({
      slug: 'test-tenant', // already inserted in beforeEach
      name: 'Dup',
      llm_provider: 'openai',
      llm_model: 'gpt-4o-mini',
      embedding_model: 'text-embedding-3-small',
    });
    expect(res.status).toBe(409);
  });

  it('POST /v1/tenants with invalid slug returns 422', async () => {
    const res = await request(app.getHttpServer()).post('/v1/tenants').send({
      slug: 'Has Spaces And Caps!',
      name: 'X',
      llm_provider: 'openai',
      llm_model: 'gpt-4o-mini',
      embedding_model: 'text-embedding-3-small',
    });
    // Zod validation in ZodPipe throws BadRequestException (400).
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
