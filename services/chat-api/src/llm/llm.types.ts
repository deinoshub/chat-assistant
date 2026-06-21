import { z } from 'zod';
import { LlmProvider } from '@chat-assistant/contracts';

export const ProviderNameSchema = z.nativeEnum(LlmProvider);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

/**
 * A message in a chat conversation — the normalized shape every provider consumes.
 * Provider-specific wrappers translate this into the SDK's expected format.
 */
export const ChatMessageRoleSchema = z.enum(['user', 'assistant', 'system', 'tool']);
export type ChatMessageRole = z.infer<typeof ChatMessageRoleSchema>;

export const ChatMessageSchema = z.object({
  role: ChatMessageRoleSchema,
  content: z.string(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

/**
 * Streaming chat parameters — passed to LlmService.streamChat().
 *
 * `temperature` and `maxTokens` are optional; provider defaults apply when omitted.
 */
export const StreamChatParamsSchema = z.object({
  systemPrompt: z.string().max(8000),
  messages: z.array(ChatMessageSchema).min(1).max(100),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().min(1).max(32000).optional(),
  /** Stop sequences — provider may differ in support; pass-through. */
  stopSequences: z.array(z.string().max(64)).max(8).optional(),
  /** Abort signal for cancellation (e.g., client disconnect). */
  signal: z.instanceof(AbortSignal).optional(),
});
export type StreamChatParams = z.infer<typeof StreamChatParamsSchema>;

/**
 * Token usage from a completed stream. Provider-reported (most accurate).
 */
export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export const FinishReasonSchema = z.enum([
  'stop',
  'length',
  'content-filter',
  'tool-calls',
  'error',
  'other',
]);
export type FinishReason = z.infer<typeof FinishReasonSchema>;

/**
 * Stream event emitted by LlmService.streamChat().
 * Mirrors ChatSseEvent shape from contracts but stays internal.
 */
export type StreamChatEvent =
  | { type: 'token'; delta: string }
  | { type: 'done'; usage: TokenUsage; finishReason: FinishReason }
  | { type: 'error'; code: string; message: string };
