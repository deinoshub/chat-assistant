import { z } from 'zod';
import { CitationSchema } from '../common/message.js';

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------

/**
 * Body of POST /v1/chat.
 *
 * - `conversation_id` is optional; if omitted, a new conversation is created
 *   keyed by `external_user_id`.
 * - `external_user_id` identifies the end-user (from the channel / web client).
 *   Combined with `channel` it scopes the conversation.
 * - `stream` controls whether the response is SSE or a single JSON blob.
 * - `metadata` is opaque per-channel extras (e.g., Telegram chat_id).
 */
export const ChatRequestSchema = z.object({
  conversation_id: z.string().uuid().optional(),
  external_user_id: z.string().min(1).max(256),
  channel: z.string().max(64).nullable().default(null),
  message: z.string().min(1).max(32000),
  stream: z.boolean().default(true),
  metadata: z.record(z.unknown()).default({}),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

// ---------------------------------------------------------------------------
// Response (non-streaming variant)
// ---------------------------------------------------------------------------

export const ChatResponseSchema = z.object({
  conversation_id: z.string().uuid(),
  message_id: z.string().uuid(),
  content: z.string(),
  citations: z.array(CitationSchema),
  token_count: z.number().int().nonnegative().nullable(),
  model: z.string(),
  finish_reason: z.enum(['stop', 'length', 'content-filter', 'tool-calls', 'error']),
});
export type ChatResponse = z.infer<typeof ChatResponseSchema>;

// ---------------------------------------------------------------------------
// SSE event shapes
// ---------------------------------------------------------------------------

/**
 * SSE event sent as the first message after the assistant begins — carries the
 * conversation_id and message_id so the client can correlate tokens.
 */
export const ChatStartEventSchema = z.object({
  type: z.literal('start'),
  conversation_id: z.string().uuid(),
  message_id: z.string().uuid(),
  model: z.string(),
});
export type ChatStartEvent = z.infer<typeof ChatStartEventSchema>;

/**
 * SSE event for each streamed token delta.
 */
export const ChatTokenEventSchema = z.object({
  type: z.literal('token'),
  delta: z.string(),
});
export type ChatTokenEvent = z.infer<typeof ChatTokenEventSchema>;

/**
 * SSE event emitted when the assistant finishes — carries citations and final metadata.
 */
export const ChatDoneEventSchema = z.object({
  type: z.literal('done'),
  finish_reason: z.enum(['stop', 'length', 'content-filter', 'tool-calls', 'error']),
  citations: z.array(CitationSchema),
  token_count: z.number().int().nonnegative().nullable(),
});
export type ChatDoneEvent = z.infer<typeof ChatDoneEventSchema>;

/**
 * SSE event on error. After this event the stream is closed.
 */
export const ChatErrorEventSchema = z.object({
  type: z.literal('error'),
  code: z.string(),
  message: z.string(),
});
export type ChatErrorEvent = z.infer<typeof ChatErrorEventSchema>;

export const ChatSseEventSchema = z.discriminatedUnion('type', [
  ChatStartEventSchema,
  ChatTokenEventSchema,
  ChatDoneEventSchema,
  ChatErrorEventSchema,
]);
export type ChatSseEvent = z.infer<typeof ChatSseEventSchema>;
