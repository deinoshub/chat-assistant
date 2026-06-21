import { z } from 'zod';
import { KbChunkSchema, KbDocumentSchema } from '../common/document.js';

// ---------------------------------------------------------------------------
// File upload (POST /v1/kb/files)
// ---------------------------------------------------------------------------

/**
 * Accepted file types and max size. Enforced by chat-api before enqueueing.
 */
export const ALLOWED_FILE_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
  'text/plain',
  'text/markdown',
  'text/html',
] as const;

export const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export const ALLOWED_FILE_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md', '.markdown'] as const;

export const FileUploadResponseSchema = z.object({
  document_id: z.string().uuid(),
  status: z.literal('pending'),
  message: z.string(),
});
export type FileUploadResponse = z.infer<typeof FileUploadResponseSchema>;

// ---------------------------------------------------------------------------
// URL ingestion (POST /v1/kb/urls)
// ---------------------------------------------------------------------------

export const UrlsRequestSchema = z.object({
  urls: z.array(z.string().url().max(2048)).min(1).max(50),
  title_prefix: z.string().max(256).optional(),
});
export type UrlsRequest = z.infer<typeof UrlsRequestSchema>;

export const UrlsResponseSchema = z.object({
  document_ids: z.array(z.string().uuid()),
  status: z.literal('pending'),
});
export type UrlsResponse = z.infer<typeof UrlsResponseSchema>;

// ---------------------------------------------------------------------------
// Q&A ingestion (POST /v1/kb/qa)
// ---------------------------------------------------------------------------

export const QaPairSchema = z.object({
  question: z.string().min(1).max(2000),
  answer: z.string().min(1).max(8000),
});
export type QaPair = z.infer<typeof QaPairSchema>;

export const QaIngestRequestSchema = z.object({
  qa: z.array(QaPairSchema).min(1).max(500),
  title: z.string().min(1).max(256),
});
export type QaIngestRequest = z.infer<typeof QaIngestRequestSchema>;

export const QaIngestResponseSchema = z.object({
  document_ids: z.array(z.string().uuid()),
  status: z.literal('pending'),
});
export type QaIngestResponse = z.infer<typeof QaIngestResponseSchema>;

// ---------------------------------------------------------------------------
// List documents (GET /v1/kb/documents)
// ---------------------------------------------------------------------------

export const ListDocumentsQuerySchema = z.object({
  status: z.enum(['pending', 'processing', 'ready', 'failed']).optional(),
  source_type: z.enum(['file', 'url', 'qa']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().uuid().optional(),
});
export type ListDocumentsQuery = z.infer<typeof ListDocumentsQuerySchema>;

export const ListDocumentsResponseSchema = z.object({
  documents: z.array(KbDocumentSchema),
  next_cursor: z.string().uuid().nullable(),
});
export type ListDocumentsResponse = z.infer<typeof ListDocumentsResponseSchema>;

// ---------------------------------------------------------------------------
// Document detail (GET /v1/kb/documents/:id)
// ---------------------------------------------------------------------------

export const DocumentWithChunksSchema = KbDocumentSchema.extend({
  chunks: z.array(KbChunkSchema),
});
export type DocumentWithChunks = z.infer<typeof DocumentWithChunksSchema>;
