import type { FinishReason, StreamChatEvent, StreamChatParams, TokenUsage } from '../llm.types.js';

/**
 * Result of a streaming chat completion.
 *
 * - `events` is the token-level stream (consumed by the HTTP layer to push SSE).
 * - `final` resolves once the stream is complete with usage + finish reason.
 *   If the provider errors mid-stream, `final` rejects and `events` ends.
 *
 * Both are populated lazily by the provider implementation; this type is just the contract.
 */
export interface ProviderStreamResult {
  events: AsyncIterable<StreamChatEvent>;
  final: Promise<{ usage: TokenUsage; finishReason: FinishReason }>;
}

/**
 * Abstract LLM provider. Each implementation wraps a Vercel AI SDK provider
 * package (OpenAI / Anthropic / Google) and exposes a normalized streaming API.
 *
 * Why a thin wrapper rather than calling `streamText` directly from LlmService:
 *   - Provider-specific message/tool/structure translation stays localized.
 *   - Easier to mock in unit tests (mock the wrapper, not the SDK).
 *   - Future provider swap (e.g., Mistral) only touches this folder.
 */
export interface LlmProvider {
  readonly name: string;
  /**
   * Stream a chat completion.
   *
   * Implementations MUST translate provider/SDK errors into LlmUpstreamError
   * (or another DomainError subclass) so the global exception filter renders
   * them with the standard ErrorResponse envelope.
   */
  streamChat(model: string, params: StreamChatParams): Promise<ProviderStreamResult>;
}
