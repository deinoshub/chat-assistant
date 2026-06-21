import { z } from 'zod';

export const MessageRole = {
  USER: 'user',
  ASSISTANT: 'assistant',
  SYSTEM: 'system',
  TOOL: 'tool',
} as const;

export const MessageRoleSchema = z.nativeEnum(MessageRole);
export type MessageRoleType = z.infer<typeof MessageRoleSchema>;

/**
 * Citation returned in assistant messages — points to the source KB chunk
 * that informed the response. `score` is the final retrieval score after
 * hybrid + rerank (0..1, higher is better).
 */
export const CitationSchema = z.object({
  document_id: z.string().uuid(),
  chunk_id: z.string().uuid(),
  document_title: z.string(),
  snippet: z.string().max(500),
  score: z.number().min(0).max(1),
});
export type Citation = z.infer<typeof CitationSchema>;

export const CitationsSchema = z.array(CitationSchema);

/**
 * A persisted message — both stored shape and over-the-wire shape.
 */
export const MessageSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  conversation_id: z.string().uuid(),
  role: MessageRoleSchema,
  content: z.string(),
  citations: CitationsSchema.nullable(),
  token_count: z.number().int().nonnegative().nullable(),
  created_at: z.string().datetime(),
});
export type Message = z.infer<typeof MessageSchema>;
