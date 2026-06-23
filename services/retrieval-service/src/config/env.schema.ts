import { z } from 'zod';

/**
 * Validated environment variables for retrieval-service.
 */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // HTTP
  RETRIEVAL_SERVICE_PORT: z.coerce.number().int().min(1).max(65535).default(3001),

  // Postgres
  DATABASE_URL: z
    .string()
    .url()
    .or(z.string().regex(/^postgres(ql)?:\/\//)),
  DATABASE_POOL_MIN: z.coerce.number().int().min(0).default(2),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(10),

  // Redis (for query embed cache)
  REDIS_URL: z
    .string()
    .url()
    .or(z.string().regex(/^redis:\/\//)),
  REDIS_EMBED_CACHE_TTL_SECONDS: z.coerce.number().int().min(60).default(3600),

  // Internal auth
  INTERNAL_TOKEN: z.string().min(16),

  // Embeddings — at least one provider key required
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  GOOGLE_API_KEY: z.string().optional(),
  EMBEDDING_MODEL: z.string().min(1).default('text-embedding-3-small'),
  EMBEDDING_DIM: z.coerce.number().int().min(1).default(1536),

  // Hybrid search tunables
  HYBRID_VECTOR_TOP_K: z.coerce.number().int().min(1).max(200).default(50),
  HYBRID_BM25_TOP_K: z.coerce.number().int().min(1).max(200).default(50),
  HYBRID_FUSION_K: z.coerce.number().int().min(1).max(1000).default(60),

  // Logging
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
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

  // We currently only support OpenAI for embeddings in chunk 5.
  // Anthropic / Google embedding providers are future work.
  if (!env.OPENAI_API_KEY) {
    throw new Error(
      'OPENAI_API_KEY is required for retrieval-service (only OpenAI embeddings supported in Chunk 5).',
    );
  }

  return env;
}
