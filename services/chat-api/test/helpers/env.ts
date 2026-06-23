/**
 * Test environment helpers.
 *
 * Reads TEST_DATABASE_URL (set by Testcontainers in CI; set manually for local
 * runs against a disposable database).
 */

export interface TestEnv {
  DATABASE_URL: string;
  REDIS_URL: string;
  NATS_URL: string;
  UPLOADS_DIR: string;
  INTERNAL_TOKEN: string;
  OPENAI_API_KEY: string;
  RETRIEVAL_SERVICE_URL: string;
  NODE_ENV: 'test';
  LOG_LEVEL: 'error';
}

export function generateTestEnv(): TestEnv {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      'TEST_DATABASE_URL must be set to run e2e tests (Testcontainers or local disposable DB).',
    );
  }
  const redisUrl = process.env.TEST_REDIS_URL;
  if (!redisUrl) {
    throw new Error('TEST_REDIS_URL must be set to run e2e tests.');
  }
  const natsUrl = process.env.NATS_URL ?? 'nats://localhost:4222';
  return {
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    NATS_URL: natsUrl,
    UPLOADS_DIR: '/tmp/test-uploads',
    INTERNAL_TOKEN: 'test-internal-token-1234567890',
    OPENAI_API_KEY: 'sk-test-not-used',
    RETRIEVAL_SERVICE_URL: 'http://localhost:3999',
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
  };
}
