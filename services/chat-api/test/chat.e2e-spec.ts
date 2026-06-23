import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Logger } from 'nestjs-pino';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { customAlphabet } from 'nanoid';
import request from 'supertest';
import express from 'express';
import http from 'node:http';
import { AppModule } from '../src/app.module.js';
import { AllExceptionsFilter } from '../src/common/filter/all-exceptions.filter.js';
import { RequestIdInterceptor } from '../src/common/interceptors/request-id.interceptor.js';
import { generateTestEnv, TestEnv } from './helpers/env.js';
import { truncateAll } from './helpers/db.js';

/**
 * End-to-end chat flow tests.
 *
 * Requires Postgres, Redis, OpenAI API key, and a mock retrieval-service.
 * The mock retrieval-service is started on a random port by this test.
 */

const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const gen = customAlphabet(KEY_ALPHABET, 40);
const newKey = () => `ca_live_${gen()}`;

const hasDeps =
  !!process.env.TEST_DATABASE_URL && !!process.env.TEST_REDIS_URL && !!process.env.OPENAI_API_KEY;
const d = hasDeps ? describe : describe.skip;

d('chat-api chat (e2e)', () => {
  let app: INestApplication;
  let env: TestEnv;
  let pool: Pool;
  let tenantId: string;
  let validKeyPlaintext: string;
  let mockServer: http.Server;
  let mockPort: number;

  beforeAll(async () => {
    // Spin up a mock retrieval-service.
    const mockApp = express();
    mockApp.use(express.json());
    mockApp.post('/v1/retrieve', (_req, res) => {
      res.json({
        chunks: [
          {
            chunk_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            document_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
            document_title: 'Pricing',
            content: 'The Pro plan costs $10 per month.',
            snippet: 'The Pro plan costs $10 per month.',
            score: 0.95,
            metadata: {},
          },
        ],
        timings_ms: {
          embed: 10,
          vector_search: 20,
          bm25_search: 5,
          fusion: 1,
          rerank: 1,
          total: 37,
        },
      });
    });
    mockServer = await new Promise<http.Server>((resolve) => {
      const s = mockApp.listen(0, () => resolve(s));
    });
    mockPort = (mockServer.address() as { port: number }).port;

    env = generateTestEnv();
    env.RETRIEVAL_SERVICE_URL = `http://localhost:${mockPort}`;
    env.OPENAI_API_KEY = process.env.OPENAI_API_KEY ?? '';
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
    mockServer?.close();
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

  it('POST /v1/chat (stream=false) returns assistant response with citations', async () => {
    const res = await request(app.getHttpServer()).post('/v1/chat').set(auth()).send({
      external_user_id: 'user-1',
      message: 'How much is the Pro plan?',
      stream: false,
    });

    expect(res.status).toBe(201);
    expect(res.body.conversation_id).toBeDefined();
    expect(res.body.content).toBeTruthy();
    expect(res.body.citations).toHaveLength(1);
    expect(res.body.citations[0].document_title).toBe('Pricing');
    expect(res.body.model).toBe('openai/gpt-4o-mini');
  }, 30_000);

  it('POST /v1/chat (stream=true) returns SSE events', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/chat')
      .set(auth())
      .send({
        external_user_id: 'user-1',
        message: 'Hi',
        stream: true,
      })
      .buffer(true)
      .parse((res, callback) => {
        res.setEncoding('utf8');
        let data = '';
        res.on('data', (chunk: string) => {
          data += chunk;
        });
        res.on('end', () => callback(null, data));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    const body: string = res.body;
    expect(body).toContain('event: start');
    expect(body).toContain('event: token');
    expect(body).toContain('event: done');
    expect(body).toContain('"type":"done"');
  }, 30_000);

  it('POST /v1/chat continues an existing conversation', async () => {
    const first = await request(app.getHttpServer()).post('/v1/chat').set(auth()).send({
      external_user_id: 'user-1',
      message: 'Hello',
      stream: false,
    });
    const conversationId = first.body.conversation_id;

    const second = await request(app.getHttpServer()).post('/v1/chat').set(auth()).send({
      conversation_id: conversationId,
      external_user_id: 'user-1',
      message: 'Tell me more',
      stream: false,
    });

    expect(second.status).toBe(201);
    expect(second.body.conversation_id).toBe(conversationId);
  }, 30_000);
});
