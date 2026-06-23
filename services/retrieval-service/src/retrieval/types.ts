import { z } from 'zod';
import {
  RetrieveRequestSchema,
  RetrievedChunkSchema,
  type RetrieveRequest,
  type RetrievedChunk,
} from '@chat-assistant/contracts';

export { RetrieveRequestSchema, RetrievedChunkSchema };
export type { RetrieveRequest, RetrievedChunk };

/**
 * A single chunk as stored in pgvector — the raw row from kb_chunks joined with kb_documents.
 */
export interface ChunkRow {
  chunk_id: string;
  document_id: string;
  document_title: string;
  content: string;
  metadata: Record<string, unknown>;
  /** Vector distance (cosine, 0..2 — lower is better). Null when row was retrieved via BM25 only. */
  vector_distance: number | null;
  /** tsvector rank from BM25 — higher is better. Null when retrieved via vector only. */
  bm25_rank: number | null;
}

export const RetrievalTimingsSchema = z.object({
  embed: z.number().nonnegative(),
  vector_search: z.number().nonnegative(),
  bm25_search: z.number().nonnegative(),
  fusion: z.number().nonnegative(),
  rerank: z.number().nonnegative().optional(),
  total: z.number().nonnegative(),
});
export type RetrievalTimings = z.infer<typeof RetrievalTimingsSchema>;
