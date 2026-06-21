import { google, createGoogleGenerativeAI } from '@ai-sdk/google';
import { streamText, type APICallError } from 'ai';
import { LlmUpstreamError, LlmMissingApiKeyError } from '../llm.errors.js';
import type { LlmProvider, ProviderStreamResult } from './llm-provider.interface.js';
import type { FinishReason, StreamChatParams } from '../llm.types.js';

/**
 * Google Gemini provider. Wraps `@ai-sdk/google` via Vercel AI SDK.
 */
export class GoogleProvider implements LlmProvider {
  readonly name = 'google';
  private readonly client: ReturnType<typeof createGoogleGenerativeAI>;

  constructor(apiKey: string) {
    if (!apiKey) throw new LlmMissingApiKeyError(this.name);
    this.client = createGoogleGenerativeAI({ apiKey });
  }

  async streamChat(model: string, params: StreamChatParams): Promise<ProviderStreamResult> {
    let result;
    try {
      result = streamText({
        model: this.client(model),
        system: params.systemPrompt,
        messages: params.messages as Parameters<typeof streamText>[0]['messages'],
        temperature: params.temperature,
        maxTokens: params.maxTokens,
        stopSequences: params.stopSequences,
        abortSignal: params.signal,
      });
    } catch (err) {
      throw translateStreamError(err, this.name);
    }

    const events: AsyncIterable<{ type: 'token'; delta: string }> = {
      [Symbol.asyncIterator]() {
        return {
          async next() {
            try {
              const { value, done } = await result.textStream[Symbol.asyncIterator]().next();
              if (done) return { value: undefined, done: true };
              return { value: { type: 'token' as const, delta: value }, done: false };
            } catch (err) {
              throw translateStreamError(err, 'google');
            }
          },
        };
      },
    };

    const final = (async () => {
      try {
        const [usage, finishReasonRaw] = await Promise.all([result.usage, result.finishReason]);
        return {
          usage: {
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            totalTokens: usage.promptTokens + usage.completionTokens,
          },
          finishReason: mapFinishReason(finishReasonRaw),
        };
      } catch (err) {
        throw translateStreamError(err, this.name);
      }
    })();

    return { events, final };
  }
}

function mapFinishReason(r: unknown): FinishReason {
  if (r === 'stop' || r === 'length' || r === 'content-filter' || r === 'tool-calls') return r;
  // Google-specific: 'MAX_TOKENS' maps to 'length', 'STOP' to 'stop', etc.
  if (typeof r === 'string') {
    const upper = r.toUpperCase();
    if (upper === 'STOP') return 'stop';
    if (upper === 'MAX_TOKENS') return 'length';
    if (upper === 'SAFETY' || upper === 'RECITATION' || upper === 'BLOCKLIST')
      return 'content-filter';
  }
  return 'other';
}

function translateStreamError(err: unknown, provider: string): LlmUpstreamError {
  const e = err as Partial<APICallError> & { message?: string };
  const message = e?.message ?? (err instanceof Error ? err.message : String(err));
  const statusCode = typeof e?.statusCode === 'number' ? e.statusCode : undefined;
  return new LlmUpstreamError(message, provider, statusCode, false, {
    responseBody: e?.responseBody,
  });
}
