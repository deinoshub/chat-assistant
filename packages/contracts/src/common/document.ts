import { z } from 'zod';

export const DocumentStatus = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  READY: 'ready',
  FAILED: 'failed',
} as const;

export const DocumentStatusSchema = z.nativeEnum(DocumentStatus);
export type DocumentStatusType = z.infer<typeof DocumentStatusSchema>;

export const SourceType = {
  FILE: 'file',
  URL: 'url',
  QA: 'qa',
} as const;

export const SourceTypeSchema = z.nativeEnum(SourceType);
export type SourceTypeType = z.infer<typeof SourceTypeSchema>;

/**
 * Persisted KB document — matches `kb_documents` table.
 */
export const KbDocumentSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  source_type: SourceTypeSchema,
  title: z.string(),
  source_uri: z.string().nullable(),
  status: DocumentStatusSchema,
  error: z.string().nullable(),
  metadata: z.record(z.unknown()),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type KbDocument = z.infer<typeof KbDocumentSchema>;

/**
 * A single KB chunk — matches `kb_chunks` table.
 * `embedding` is intentionally omitted from this DTO (heavy, rarely needed by callers).
 */
export const KbChunkSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  document_id: z.string().uuid(),
  chunk_index: z.number().int().nonnegative(),
  content: z.string(),
  token_count: z.number().int().nonnegative().nullable(),
  metadata: z.record(z.unknown()),
  created_at: z.string().datetime(),
});
export type KbChunk = z.infer<typeof KbChunkSchema>;
