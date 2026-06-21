import { z } from 'zod';

// ---------------------------------------------------------------------------
// Branded ID types — prevent accidental cross-pollination of UUIDs
// (e.g. passing a DocumentId where a ConversationId is expected).
// ---------------------------------------------------------------------------

const uuidSchema = z.string().uuid();

export const TenantIdSchema = uuidSchema.brand<'TenantId'>();
export type TenantId = z.infer<typeof TenantIdSchema>;

export const ApiKeyIdSchema = uuidSchema.brand<'ApiKeyId'>();
export type ApiKeyId = z.infer<typeof ApiKeyIdSchema>;

export const ConversationIdSchema = uuidSchema.brand<'ConversationId'>();
export type ConversationId = z.infer<typeof ConversationIdSchema>;

export const MessageIdSchema = uuidSchema.brand<'MessageId'>();
export type MessageId = z.infer<typeof MessageIdSchema>;

export const DocumentIdSchema = uuidSchema.brand<'DocumentId'>();
export type DocumentId = z.infer<typeof DocumentIdSchema>;

export const ChunkIdSchema = uuidSchema.brand<'ChunkId'>();
export type ChunkId = z.infer<typeof ChunkIdSchema>;

// ---------------------------------------------------------------------------
// Helpers — assert at trust boundaries (HTTP handler, NATS consumer).
// Use these to safely convert a plain UUID string into a branded ID.
// ---------------------------------------------------------------------------

export const asTenantId = (s: string): TenantId => TenantIdSchema.parse(s);
export const asConversationId = (s: string): ConversationId => ConversationIdSchema.parse(s);
export const asMessageId = (s: string): MessageId => MessageIdSchema.parse(s);
export const asDocumentId = (s: string): DocumentId => DocumentIdSchema.parse(s);
export const asChunkId = (s: string): ChunkId => ChunkIdSchema.parse(s);

// ---------------------------------------------------------------------------
// Loosened UUID check for inputs (only use internally for partial validation).
// ---------------------------------------------------------------------------

export const uuidLikeSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'invalid uuid');
