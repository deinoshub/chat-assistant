import { startStack, type TestEnv } from '@chat-assistant/test-utils';

interface StartedTestStack {
  env: TestEnv;
  stop: () => Promise<void>;
}

let cached: StartedTestStack | null = null;

/**
 * Lazily start (or reuse) a Postgres + Redis + NATS test stack.
 *
 * - If TEST_DATABASE_URL + TEST_REDIS_URL + NATS_URL are set externally, those
 *   are used and Testcontainers is not started.
 * - Otherwise, Testcontainers spins up the stack with `docker run` migrations.
 *
 * Skip the test suite if Docker is unavailable so the e2e suite stays green
 * for developers without Docker (vs. hard-failing).
 */
export async function setupTestStack(): Promise<StartedTestStack | null> {
  if (cached) return cached;

  const hasExternal =
    !!process.env.TEST_DATABASE_URL && !!process.env.TEST_REDIS_URL && !!process.env.NATS_URL;

  if (hasExternal) {
    cached = {
      env: {
        DATABASE_URL: process.env.TEST_DATABASE_URL!,
        REDIS_URL: process.env.TEST_REDIS_URL!,
        NATS_URL: process.env.NATS_URL!,
        INTERNAL_TOKEN: process.env.TEST_INTERNAL_TOKEN ?? 'test-internal-token-1234567890',
        UPLOADS_DIR: process.env.TEST_UPLOADS_DIR ?? '/tmp/chat-assistant-test-uploads',
        OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      },
      stop: async () => undefined,
    };
    return cached;
  }

  // Only attempt Testcontainers when explicitly opted-in or when running in CI.
  const enable = process.env.USE_TESTCONTAINERS === 'true' || process.env.CI === 'true';
  if (!enable) return null;

  try {
    const stack = await startStack({ withMigrations: true });
    cached = stack;
    return cached;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[testcontainers] failed to start stack:', (err as Error).message);
    return null;
  }
}

export async function teardownTestStack(): Promise<void> {
  if (cached) {
    await cached.stop();
    cached = null;
  }
}
