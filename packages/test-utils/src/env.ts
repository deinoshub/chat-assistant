/**
 * Test environment helpers.
 *
 * Two modes:
 *   1. External env vars (TEST_DATABASE_URL, TEST_REDIS_URL, TEST_NATS_URL) — use
 *      whatever the user provided (e.g., a local disposable DB, Docker host).
 *   2. Testcontainers (default in CI; opt-in locally via USE_TESTCONTAINERS=true).
 *
 * Both modes return the same shape: a `TestEnv` object with URLs for each service.
 */

export interface TestEnv {
  DATABASE_URL: string;
  REDIS_URL: string;
  NATS_URL: string;
  /** Random secret so different test runs don't conflict. */
  INTERNAL_TOKEN: string;
  /** Optional — set by caller when the test requires real LLM calls. */
  OPENAI_API_KEY?: string;
  UPLOADS_DIR: string;
}

export const randomToken = (): string =>
  `test-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Build a TestEnv from explicit env vars (no Testcontainers).
 * Throws if required vars are missing.
 */
export function fromEnv(): TestEnv {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  const redisUrl = process.env.TEST_REDIS_URL;
  const natsUrl = process.env.NATS_URL;
  if (!databaseUrl || !redisUrl || !natsUrl) {
    throw new Error(
      'TEST_DATABASE_URL, TEST_REDIS_URL, and NATS_URL must all be set when Testcontainers is disabled.',
    );
  }
  return {
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    NATS_URL: natsUrl,
    INTERNAL_TOKEN: process.env.TEST_INTERNAL_TOKEN ?? randomToken(),
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    UPLOADS_DIR: process.env.TEST_UPLOADS_DIR ?? '/tmp/chat-assistant-test-uploads',
  };
}
