import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import type { FinishReason, StreamChatEvent, StreamChatParams, TokenUsage } from './llm.types.js';
import { LlmUpstreamError } from './llm.errors.js';
import { withRetry } from './retry.js';
import { LlmProviderFactory } from './providers/provider.factory.js';
import { requireTenantContext } from '../auth/tenant-context.js';
import type { ProviderStreamResult } from './providers/llm-provider.interface.js';

/**
 * Public-facing LLM API for chat-api.
 *
 * - `streamChat` resolves the right provider from the current tenant context
 *   and returns a normalized stream.
 * - Provider selection is **automatic** based on `tenants.llm_provider`.
 * - The HTTP layer (chunk 6) consumes the events stream to drive SSE.
 *
 * Retry:
 *   - 3 attempts by default (configurable via env).
 *   - Exponential backoff with full jitter.
 *   - Only retries on transient errors (5xx, 429, network).
 *
 * Cancellation:
 *   - Pass `signal: AbortSignal` in params to cancel mid-stream.
 *   - The signal propagates to the underlying SDK.
 */
@Injectable()
export class LlmService {
  private readonly maxAttempts: number;
  private readonly retryBaseMs: number;

  constructor(
    private readonly factory: LlmProviderFactory,
    @Inject(Logger) private readonly logger: Logger,
    config: ConfigService,
  ) {
    this.maxAttempts = config.get<number>('LLM_MAX_ATTEMPTS', 3);
    this.retryBaseMs = config.get<number>('LLM_RETRY_BASE_MS', 500);
  }

  /**
   * Stream a chat completion.
   *
   * Returns a result whose `events` is consumed by the HTTP layer for SSE.
   * Provider + model are read from the current request's tenant context.
   */
  async streamChat(params: StreamChatParams): Promise<ProviderStreamResult> {
    const ctx = requireTenantContext();
    const provider = this.factory.resolve(ctx.llmProvider);
    const model = ctx.llmModel;

    this.logger.debug(
      { provider: provider.name, model, promptMessages: params.messages.length },
      'llm.streamChat.start',
    );

    // The retry loop wraps the START of the stream — once tokens begin flowing,
    // we do NOT retry (partial responses are not idempotent for most providers).
    let result: ProviderStreamResult;
    try {
      result = await withRetry(() => provider.streamChat(model, params), {
        maxAttempts: this.maxAttempts,
        baseMs: this.retryBaseMs,
        signal: params.signal,
        onRetry: ({ attempt, delayMs, error }) => {
          this.logger.warn(
            { provider: provider.name, model, attempt, delayMs, err: error },
            'llm.streamChat.retry',
          );
        },
      });
    } catch (err) {
      // Translate any error into LlmUpstreamError (the global filter maps this to 502/503).
      const wrapped =
        err instanceof LlmUpstreamError
          ? err
          : new LlmUpstreamError(
              err instanceof Error ? err.message : String(err),
              provider.name,
              undefined,
              false,
            );
      this.logger.error(
        { provider: provider.name, model, err: wrapped },
        'llm.streamChat.exhausted',
      );
      throw wrapped;
    }

    // Wrap the final promise to log completion + usage.
    const finalWithLogging = result.final
      .then((final) => {
        this.logger.debug(
          {
            provider: provider.name,
            model,
            promptTokens: final.usage.promptTokens,
            completionTokens: final.usage.completionTokens,
            finishReason: final.finishReason,
          },
          'llm.streamChat.done',
        );
        return final;
      })
      .catch((err) => {
        this.logger.error({ provider: provider.name, model, err }, 'llm.streamChat.failed');
        throw err instanceof LlmUpstreamError
          ? err
          : new LlmUpstreamError(err instanceof Error ? err.message : String(err), provider.name);
      });

    return { events: result.events, final: finalWithLogging };
  }
}
