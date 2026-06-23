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
 * End-to-end conversation CRUD tests.
 *
 * Skipped unless TEST_DATABASE_URL is set. Redis is required for rate limiting,
 * so these tests also skip when TEST_REDIS_URL is not set.
 */

const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const gen = customAlphabet(KEY_ALPHABET, 40);
const newKey = () => `ca_live_${gen()}`;

const hasDeps = !!process.env.TEST_DATABASE_URL && !!process.env.TEST_REDIS_URL;
const d = hasDeps ? describe : describe.skip;

d('chat-api conversations (e2e)', () => {
  let app: INestApplication;
  let env: TestEnv;
  let pool: Pool;
  let tenantId: string;
  let validKeyPlaintext: string;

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

  const auth = () => ({ Authorization: `Bearer ${validKeyPlaintext}` });

  it('POST /v1/conversations creates a conversation', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/conversations')
      .set(auth())
      .send({ external_user_id: 'user-1' });
    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.external_user_id).toBe('user-1');
  });

  it('GET /v1/conversations lists conversations', async () => {
    await request(app.getHttpServer())
      .post('/v1/conversations')
      .set(auth())
      .send({ external_user_id: 'user-1' });

    const res = await request(app.getHttpServer())
      .get('/v1/conversations')
      .set(auth())
      .query({ external_user_id: 'user-1' });
    expect(res.status).toBe(200);
    expect(res.body.conversations).toHaveLength(1);
  });

  it('GET /v1/conversations/:id returns conversation with messages', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/v1/conversations')
      .set(auth())
      .send({ external_user_id: 'user-1', title: 'My chat' });
    const id = createRes.body.id;

    const res = await request(app.getHttpServer()).get(`/v1/conversations/${id}`).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(id);
    expect(res.body.messages).toEqual([]);
  });

  it('DELETE /v1/conversations/:id removes conversation', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/v1/conversations')
      .set(auth())
      .send({ external_user_id: 'user-1' });
    const id = createRes.body.id;

    const delRes = await request(app.getHttpServer()).delete(`/v1/conversations/${id}`).set(auth());
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);

    const getRes = await request(app.getHttpServer()).get(`/v1/conversations/${id}`).set(auth());
    expect(getRes.status).toBe(404);
  });
});
