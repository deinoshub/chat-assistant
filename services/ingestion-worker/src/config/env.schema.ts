import { z } from 'zod';

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // Postgres
  DATABASE_URL: z
    .string()
    .url()
    .or(z.string().regex(/^postgres(ql)?:\/\//)),
  DATABASE_POOL_MIN: z.coerce.number().int().min(0).default(2),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(10),

  // Redis (embedding cache)
  REDIS_URL: z.string().url().default('redis://localhost:6379'),

  // NATS
  NATS_URL: z.string().default('nats://localhost:4222'),
  NATS_CONSUMER_NAME: z.string().default('ingestion-worker'),

  // LLM
  OPENAI_API_KEY: z.string().min(1, 'OPENAI_API_KEY is required for ingestion-worker'),
  EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  EMBEDDING_DIM: z.coerce.number().int().min(1).max(4096).default(1536),

  // Chunking
  CHUNK_SIZE_CHARS: z.coerce.number().int().min(100).max(20_000).default(1500),
  CHUNK_OVERLAP_CHARS: z.coerce.number().int().min(0).max(2000).default(200),
  EMBED_BATCH_SIZE: z.coerce.number().int().min(1).max(2048).default(100),

  // Worker
  INGESTION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  INGESTION_RETRY_BASE_MS: z.coerce.number().int().min(50).max(60_000).default(2000),

  // Shared uploads volume (mounted read-only in this worker)
  UPLOADS_DIR: z.string().default('/uploads'),

  // Logging
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // HTTP server (only for /health, /metrics — no public endpoints)
  HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(3002),
});

export type Env = z.infer<typeof EnvSchema>;

export function validateEnv(raw: NodeJS.ProcessEnv): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return result.data;
}
