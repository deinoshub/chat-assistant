import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Logger } from 'nestjs-pino';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { customAlphabet } from 'nanoid';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AllExceptionsFilter } from '../src/common/filter/all-exceptions.filter.js';
import { RequestIdInterceptor } from '../src/common/interceptors/request-id.interceptor.js';
import { setupTestStack, teardownTestStack } from './helpers/testcontainers.js';
import { truncateAll } from './helpers/db.js';

/**
 * End-to-end auth flow tests.
 *
 * - If TEST_DATABASE_URL + TEST_REDIS_URL + NATS_URL are set, those are used.
 * - Otherwise, set USE_TESTCONTAINERS=true (or CI=true) to spin up Docker.
 * - Skipped when neither is available.
 */

const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const gen = customAlphabet(KEY_ALPHABET, 40);
const newKey = () => `ca_live_${gen()}`;

const hasExternal = !!process.env.TEST_DATABASE_URL && !!process.env.TEST_REDIS_URL && !!process.env.NATS_URL;
const useTestcontainers =
  process.env.USE_TESTCONTAINERS === 'true' || process.env.CI === 'true';
const shouldRun = hasExternal || useTestcontainers;

const d = shouldRun ? describe : describe.skip;

d('chat-api auth (e2e)', () => {
  let app: INestApplication;
  let pool: Pool;
  let tenantId: string;
  let validKeyPlaintext: string;

  beforeAll(async () => {
    const stack = await setupTestStack();
    if (!stack) {
      throw new Error('Test stack not started — set TEST_DATABASE_URL/REDIS_URL/NATS_URL or USE_TESTCONTAINERS=true');
    }

    process.env = {
      ...process.env,
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      ...stack.env,
    };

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

    pool = new Pool({ connectionString: stack.env.DATABASE_URL });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await teardownTestStack();
  });

  beforeEach(async () => {
    await truncateAll(pool);
    const tenantRes = await pool.query<{ id: string }>(
      `INSERT INTO tenants (slug, name, plan, llm_provider, llm_model, embedding_model, settings)
       VALUES ('test-tenant', 'Test', 'free', 'openai', 'gpt-4o-mini', 'text-embedding-3-small', '{}')
       RETURNING id`,
    );
    tenantId = tenantRes.rows[0].id;

    validKeyPlaintext = newKey();
    const hashed = await bcrypt.hash(validKeyPlaintext, 4);
    const lookup = createHash('sha256').update(validKeyPlaintext).digest('hex');
    await pool.query(
      `INSERT INTO api_keys (tenant_id, hashed_key, lookup_key, label, scopes)
       VALUES ($1, $2, $3, 'test', ARRAY['chat'])`,
      [tenantId, hashed, lookup],
    );
  });

  it('GET /health returns 200 without auth', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
  });

  it('rejects request with no Authorization header', async () => {
    const res = await request(app.getHttpServer()).get('/v1/tenants/me/keys');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('accepts request with valid API key and resolves tenant', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/tenants/me/keys')
      .set('Authorization', `Bearer ${validKeyPlaintext}`);
    expect(res.status).toBe(200);
    expect(res.body.keys).toBeInstanceOf(Array);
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
  });
});
