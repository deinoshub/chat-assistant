import { z } from 'zod';

/**
 * Validated environment variables for chat-api.
 *
 * Required variables cause app boot to fail with a clear error.
 * Optional variables fall back to documented defaults.
 */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // HTTP
  CHAT_API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  // Postgres
  DATABASE_URL: z
    .string()
    .url()
    .or(z.string().regex(/^postgres(ql)?:\/\//)),
  DATABASE_POOL_MIN: z.coerce.number().int().min(0).default(2),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(10),

  // Logging
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // Internal
  INTERNAL_TOKEN: z.string().min(16),

  // LLM keys — at least one must be present.
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  GOOGLE_API_KEY: z.string().optional(),

  // Redis (cache + rate limit)
  REDIS_URL: z.string().url().default('redis://localhost:6379'),

  // NATS (publish KB ingestion events)
  NATS_URL: z.string().default('nats://localhost:4222'),

  // Service URLs
  RETRIEVAL_SERVICE_URL: z.string().url().default('http://retrieval-service:3001'),

  // KB file upload
  UPLOADS_DIR: z.string().default('/uploads'),

  // Rate limits (per minute)
  RATE_LIMIT_FREE_PER_MIN: z.coerce.number().int().min(1).default(60),
  RATE_LIMIT_PRO_PER_MIN: z.coerce.number().int().min(1).default(600),
  RATE_LIMIT_ENTERPRISE_PER_MIN: z.coerce.number().int().min(1).default(10_000),

  // Observability (Chunk 10)
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),

  // LLM retry policy (Chunk 4)
  LLM_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  LLM_RETRY_BASE_MS: z.coerce.number().int().min(50).max(10_000).default(500),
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
  const env = result.data;

  // At least one LLM key must be present.
  if (!env.OPENAI_API_KEY && !env.ANTHROPIC_API_KEY && !env.GOOGLE_API_KEY) {
    throw new Error(
      'At least one LLM provider key is required (OPENAI_API_KEY, ANTHROPIC_API_KEY, or GOOGLE_API_KEY).',
    );
  }

  return env;
}
