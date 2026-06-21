import { z } from 'zod';
import { MessageSchema } from '../common/message.js';

// ---------------------------------------------------------------------------
// Conversation (header)
// ---------------------------------------------------------------------------

export const ConversationSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  external_user_id: z.string(),
  channel: z.string().nullable(),
  title: z.string().nullable(),
  summary: z.string().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type Conversation = z.infer<typeof ConversationSchema>;

// ---------------------------------------------------------------------------
// Conversation + messages (GET /v1/conversations/:id)
// ---------------------------------------------------------------------------

export const ConversationWithMessagesSchema = ConversationSchema.extend({
  messages: z.array(MessageSchema),
});
export type ConversationWithMessages = z.infer<typeof ConversationWithMessagesSchema>;

// ---------------------------------------------------------------------------
// List conversations
// ---------------------------------------------------------------------------

export const ListConversationsQuerySchema = z.object({
  external_user_id: z.string().min(1).max(256).optional(),
  channel: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().uuid().optional(),
});
export type ListConversationsQuery = z.infer<typeof ListConversationsQuerySchema>;

export const ListConversationsResponseSchema = z.object({
  conversations: z.array(ConversationSchema),
  next_cursor: z.string().uuid().nullable(),
});
export type ListConversationsResponse = z.infer<typeof ListConversationsResponseSchema>;

// ---------------------------------------------------------------------------
// Create conversation (explicit, not the only path — chat auto-creates too)
// ---------------------------------------------------------------------------

export const CreateConversationRequestSchema = z.object({
  external_user_id: z.string().min(1).max(256),
  channel: z.string().max(64).nullable().default(null),
  title: z.string().max(256).optional(),
  metadata: z.record(z.unknown()).default({}),
});
export type CreateConversationRequest = z.infer<typeof CreateConversationRequestSchema>;
