/**
 * Testcontainer lifecycle for the chat-assistant stack.
 *
 * Spins up Postgres + Redis + NATS in Docker, applies migrations via the
 * project's migrator image, and returns the connection URLs.
 *
 * Requires Docker to be available on the host. CI uses this; local dev can
 * still use external TEST_DATABASE_URL etc. via `fromEnv()`.
 */

import { execSync } from 'node:child_process';
import { randomToken } from './env.js';
import type { TestEnv } from './env.js';

type StartedContainer = {
  stop: () => Promise<void>;
  getHost: () => string;
  getMappedPort: (port: number) => number;
};

let GenericContainer: typeof import('testcontainers').GenericContainer | undefined;
let Wait: typeof import('testcontainers').Wait | undefined;

async function loadTestcontainers(): Promise<void> {
  if (GenericContainer && Wait) return;
  const mod = await import('testcontainers');
  GenericContainer = mod.GenericContainer;
  Wait = mod.Wait;
}

interface StartedStack {
  env: TestEnv;
  stop: () => Promise<void>;
}

const PG_IMAGE = 'postgres:16-alpine';
const PG_DB = 'chat_assistant_test';
const PG_USER = 'chat_assistant';
const PG_PASSWORD = 'test_password';

const REDIS_IMAGE = 'redis:7-alpine';
const NATS_IMAGE = 'nats:2.10-alpine';

/**
 * Start a full Postgres + Redis + NATS stack with migrations applied.
 * Tears everything down in `stop()`.
 */
export async function startStack(opts: { withMigrations?: boolean } = {}): Promise<StartedStack> {
  await loadTestcontainers();

  const pg = await new GenericContainer!(PG_IMAGE)
    .withEnvironment({
      POSTGRES_USER: PG_USER,
      POSTGRES_PASSWORD: PG_PASSWORD,
      POSTGRES_DB: PG_DB,
    })
    .withExposedPorts(5432)
    .withCommand(['postgres', '-c', 'wal_level=logical'])
    .withWaitStrategy(Wait!.forLogMessage('database system is ready to accept connections', 2))
    .start();

  const pgUrl = `postgres://${PG_USER}:${PG_PASSWORD}@${pg.getHost()}:${pg.getMappedPort(5432)}/${PG_DB}`;

  // Apply migrations if requested (default: yes).
  if (opts.withMigrations !== false) {
    applyMigrations(pgUrl);
  }

  const redis = await new GenericContainer!(REDIS_IMAGE)
    .withExposedPorts(6379)
    .withWaitStrategy(Wait!.forLogMessage('Ready to accept connections'))
    .start();

  const nats = await new GenericContainer!(NATS_IMAGE)
    .withExposedPorts(4222)
    .withCommand(['-js'])
    .withWaitStrategy(Wait!.forLogMessage('Server is ready'))
    .start();

  const env: TestEnv = {
    DATABASE_URL: pgUrl,
    REDIS_URL: `redis://${redis.getHost()}:${redis.getMappedPort(6379)}`,
    NATS_URL: `nats://${nats.getHost()}:${nats.getMappedPort(4222)}`,
    INTERNAL_TOKEN: randomToken(),
    UPLOADS_DIR: '/tmp/chat-assistant-test-uploads',
  };

  return {
    env,
    stop: async () => {
      await Promise.allSettled([pg.stop(), redis.stop(), nats.stop()]);
    },
  };
}

/**
 * Apply migrations by shelling out to the `migrate` CLI via the project's
 * migrator Docker image. The migration files live at the repo root in
 * `migrations/`.
 */
function applyMigrations(databaseUrl: string): void {
  const cmd = [
    'docker',
    'run',
    '--rm',
    '--network',
    'host',
    '-v',
    `${process.cwd()}/migrations:/migrations`,
    'migrate/migrate:v4.17.1',
    '-path=/migrations',
    `-database=${databaseUrl}?sslmode=disable`,
    'up',
  ];
  execSync(cmd.join(' '), { stdio: 'pipe' });
}
