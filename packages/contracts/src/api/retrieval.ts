import { z } from 'zod';

// ---------------------------------------------------------------------------
// Internal request: chat-api → retrieval-service
// ---------------------------------------------------------------------------

/**
 * Body of POST /v1/retrieve on retrieval-service.
 * Always scoped by tenantId (no implicit "current tenant").
 */
export const RetrieveRequestSchema = z.object({
  tenant_id: z.string().uuid(),
  query: z.string().min(1).max(2000),
  top_k: z.number().int().min(1).max(50).default(5),
  rerank: z.boolean().default(true),
  /** Optional document-id filter — narrow retrieval to a subset of KB. */
  document_ids: z.array(z.string().uuid()).default([]),
});
export type RetrieveRequest = z.infer<typeof RetrieveRequestSchema>;

// ---------------------------------------------------------------------------
// Internal response
// ---------------------------------------------------------------------------

export const RetrievedChunkSchema = z.object({
  chunk_id: z.string().uuid(),
  document_id: z.string().uuid(),
  document_title: z.string(),
  content: z.string(),
  snippet: z.string(), // truncated content for prompt rendering
  /** Final fused score after RRF (+ optional rerank). 0..1, higher is better. */
  score: z.number().min(0).max(1),
  metadata: z.record(z.unknown()),
});
export type RetrievedChunk = z.infer<typeof RetrievedChunkSchema>;

export const RetrieveResponseSchema = z.object({
  chunks: z.array(RetrievedChunkSchema),
  /** Diagnostic timings — useful for tracing + eval. */
  timings_ms: z.object({
    embed: z.number().nonnegative(),
    vector_search: z.number().nonnegative(),
    bm25_search: z.number().nonnegative(),
    fusion: z.number().nonnegative(),
    rerank: z.number().nonnegative().optional(),
    total: z.number().nonnegative(),
  }),
});
export type RetrieveResponse = z.infer<typeof RetrieveResponseSchema>;
