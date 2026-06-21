import { z } from 'zod';

// ---------------------------------------------------------------------------
// Ingestion job events (NATS subjects kb.ingest.file | kb.ingest.url | kb.ingest.qa)
// ---------------------------------------------------------------------------

/**
 * Base fields shared by every ingestion job event.
 */
const ingestionBase = {
  document_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  /** Optional idempotency key — re-deliveries with same key are deduped. */
  idempotency_key: z.string().max(256).optional(),
};

/**
 * File ingestion: parse the file at the given path.
 * Path is relative to the shared uploads volume (mounted at /uploads in both
 * chat-api and ingestion-worker).
 */
export const IngestionFileEventSchema = z.object({
  type: z.literal('file'),
  ...ingestionBase,
  path: z.string().min(1).max(1024),
  mime_type: z.string().max(128),
  original_name: z.string().max(512).optional(),
});
export type IngestionFileEvent = z.infer<typeof IngestionFileEventSchema>;

/**
 * URL ingestion: fetch + extract + chunk + embed.
 */
export const IngestionUrlEventSchema = z.object({
  type: z.literal('url'),
  ...ingestionBase,
  url: z.string().url().max(2048),
});
export type IngestionUrlEvent = z.infer<typeof IngestionUrlEventSchema>;

/**
 * Q&A ingestion: store a single Q&A pair as one chunk.
 * Each pair in a QaIngestRequest becomes its own document_id + IngestionQaEvent.
 */
export const IngestionQaEventSchema = z.object({
  type: z.literal('qa'),
  ...ingestionBase,
  question: z.string().min(1).max(2000),
  answer: z.string().min(1).max(8000),
});
export type IngestionQaEvent = z.infer<typeof IngestionQaEventSchema>;

export const IngestionJobEventSchema = z.discriminatedUnion('type', [
  IngestionFileEventSchema,
  IngestionUrlEventSchema,
  IngestionQaEventSchema,
]);
export type IngestionJobEvent = z.infer<typeof IngestionJobEventSchema>;

// ---------------------------------------------------------------------------
// Result events (NATS subject kb.document.ready | kb.document.failed)
// Optional — emitted by ingestion-worker for downstream listeners (admin UI, webhooks).
// ---------------------------------------------------------------------------

export const DocumentReadyEventSchema = z.object({
  type: z.literal('ready'),
  document_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  chunk_count: z.number().int().nonnegative(),
  duration_ms: z.number().nonnegative(),
});
export type DocumentReadyEvent = z.infer<typeof DocumentReadyEventSchema>;

export const DocumentFailedEventSchema = z.object({
  type: z.literal('failed'),
  document_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  error: z.string(),
  attempts: z.number().int().nonnegative(),
});
export type DocumentFailedEvent = z.infer<typeof DocumentFailedEventSchema>;

export const DocumentResultEventSchema = z.discriminatedUnion('type', [
  DocumentReadyEventSchema,
  DocumentFailedEventSchema,
]);
export type DocumentResultEvent = z.infer<typeof DocumentResultEventSchema>;

// ---------------------------------------------------------------------------
// NATS subject helpers
// ---------------------------------------------------------------------------

export const NATS_SUBJECTS = {
  ingestionFile: 'kb.ingest.file',
  ingestionUrl: 'kb.ingest.url',
  ingestionQa: 'kb.ingest.qa',
  documentReady: 'kb.document.ready',
  documentFailed: 'kb.document.failed',
} as const;

export const NATS_STREAMS = {
  kbIngest: 'KB_INGEST',
  kbEvents: 'KB_EVENTS',
} as const;
