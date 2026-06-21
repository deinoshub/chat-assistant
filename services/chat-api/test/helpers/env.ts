/**
 * Test environment helpers.
 *
 * Reads TEST_DATABASE_URL (set by Testcontainers in CI; set manually for local
 * runs against a disposable database).
 */

export interface TestEnv {
  DATABASE_URL: string;
  INTERNAL_TOKEN: string;
  OPENAI_API_KEY: string;
  NODE_ENV: 'test';
  LOG_LEVEL: 'error';
}

export function generateTestEnv(): TestEnv {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL must be set to run e2e tests (Testcontainers or local disposable DB).',
    );
  }
  return {
    DATABASE_URL: url,
    INTERNAL_TOKEN: 'test-internal-token-1234567890',
    OPENAI_API_KEY: 'sk-test-not-used',
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
  };
}
