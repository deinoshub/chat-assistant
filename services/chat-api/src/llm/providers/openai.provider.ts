import { openai, createOpenAI } from '@ai-sdk/openai';
import { streamText, type APICallError } from 'ai';
import { LlmUpstreamError, LlmMissingApiKeyError } from '../llm.errors.js';
import type { LlmProvider, ProviderStreamResult } from './llm-provider.interface.js';
import type { FinishReason, StreamChatParams } from '../llm.types.js';

/**
 * OpenAI provider. Wraps `@ai-sdk/openai` for use via Vercel AI SDK's `streamText`.
 *
 * API key resolution:
 *   - Reads `OPENAI_API_KEY` from env on construction.
 *   - Fail-fast if missing (chunk 4 acceptance criterion 3).
 *
 * Why `createOpenAI` instead of the default `openai` import:
 *   - `createOpenAI` accepts an explicit `apiKey`, so we can pass a tenant-provided
 *     key in the future (BYOK — bring your own key). Currently all tenants share
 *     the env-level key, but the factory already injects via constructor arg.
 */
export class OpenAiProvider implements LlmProvider {
  readonly name = 'openai';
  private readonly client: ReturnType<typeof createOpenAI>;

  constructor(apiKey: string) {
    if (!apiKey) throw new LlmMissingApiKeyError(this.name);
    this.client = createOpenAI({ apiKey });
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
        // Disable OpenAI-specific extras we don't use yet.
        // Future: tools, structured output, logprobs.
      });
    } catch (err) {
      throw this.translateError(err);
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
              throw translateStreamError(err, 'openai');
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
        throw translateStreamError(err, 'openai');
      }
    })();

    return { events, final };
  }

  private translateError(err: unknown): LlmUpstreamError {
    return translateStreamError(err, this.name);
  }
}

function mapFinishReason(r: unknown): FinishReason {
  if (r === 'stop' || r === 'length' || r === 'content-filter' || r === 'tool-calls') return r;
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
