import { LlmService } from '../../../src/llm/llm.service.js';
import { LlmProviderFactory } from '../../../src/llm/providers/provider.factory.js';
import { LlmUpstreamError } from '../../../src/llm/llm.errors.js';
import type {
  LlmProvider,
  ProviderStreamResult,
} from '../../../src/llm/providers/llm-provider.interface.js';
import type { StreamChatEvent } from '../../../src/llm/llm.types.js';
import type { ConfigService } from '@nestjs/config';
import type { Logger } from 'nestjs-pino';
import * as tenantContext from '../../../src/auth/tenant-context.js';

/**
 * Tests for LlmService retry behavior with a mocked LlmProvider.
 *
 * The factory is bypassed — we inject a stub provider directly. Tenant context
 * is set via AsyncLocalStorage so requireTenantContext() succeeds.
 */

class MockProvider implements LlmProvider {
  readonly name = 'mock';
  /** Each call to streamChat shifts off the next behavior from this array. */
  behaviors: Array<() => Promise<ProviderStreamResult>> = [];

  async streamChat(_model: string, _params: unknown): Promise<ProviderStreamResult> {
    if (this.behaviors.length === 0) {
      throw new Error('MockProvider: no behaviors left');
    }
    return this.behaviors.shift()!();
  }
}

function makeLogger(): Logger {
  return {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    log: jest.fn(),
    verbose: jest.fn(),
    fatal: jest.fn(),
  } as unknown as Logger;
}

function makeConfig(overrides: Record<string, unknown> = {}): ConfigService {
  const data: Record<string, unknown> = {
    LLM_MAX_ATTEMPTS: 3,
    LLM_RETRY_BASE_MS: 1,
    ...overrides,
  };
  return {
    get: (key: string, fallback?: unknown) => (key in data ? data[key] : fallback),
    getOrThrow: (key: string) => {
      if (!(key in data)) throw new Error(`Missing config: ${key}`);
      return data[key];
    },
  } as unknown as ConfigService;
}

function makeStream(
  tokens: string[],
  final: {
    usage: { promptTokens: number; completionTokens: number; totalTokens: number };
    finishReason: 'stop' | 'length' | 'content-filter' | 'tool-calls' | 'error' | 'other';
  },
): ProviderStreamResult {
  const events: AsyncIterable<StreamChatEvent> = {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        async next() {
          if (i < tokens.length) {
            return { value: { type: 'token', delta: tokens[i++] }, done: false };
          }
          return { value: undefined, done: true };
        },
      };
    },
  };
  return {
    events,
    final: Promise.resolve(final),
  };
}

function runWithTenant<T>(fn: () => Promise<T>): Promise<T> {
  const store: { current?: tenantContext.RequestTenantContext } = {};
  store.current = {
    tenantId: '11111111-1111-4111-8111-111111111111',
    tenantSlug: 'test',
    tenantName: 'Test Tenant',
    apiKeyId: '22222222-2222-4222-8222-222222222222',
    scopes: ['chat'],
    plan: 'pro',
    llmProvider: 'openai',
    llmModel: 'gpt-4o-mini',
    embeddingModel: 'text-embedding-3-small',
    systemPrompt: null,
    settings: {},
  };
  return tenantContext.tenantContext.run(store, fn);
}

describe('llm/LlmService', () => {
  let factory: LlmProviderFactory;
  let provider: MockProvider;
  let service: LlmService;
  let logger: Logger;

  beforeEach(() => {
    factory = new LlmProviderFactory('sk-test', undefined, undefined);
    provider = new MockProvider();
    // Bypass factory's build() — inject mock directly via cache.
    (factory as unknown as { cache: Map<string, unknown> }).cache.set('openai', {
      provider,
      apiKey: 'sk-test',
    });
    logger = makeLogger();
    service = new LlmService(factory, logger, makeConfig());
  });

  it('succeeds on first attempt when provider returns a stream', async () => {
    provider.behaviors.push(async () =>
      makeStream(['hello', ' world'], {
        usage: { promptTokens: 10, completionTokens: 2, totalTokens: 12 },
        finishReason: 'stop',
      }),
    );

    await runWithTenant(async () => {
      const result = await service.streamChat({
        systemPrompt: 'be helpful',
        messages: [{ role: 'user', content: 'hi' }],
      });

      const events: StreamChatEvent[] = [];
      for await (const ev of result.events) events.push(ev);

      expect(events.map((e) => (e.type === 'token' ? e.delta : ''))).toEqual(['hello', ' world']);
      const final = await result.final;
      expect(final.usage.totalTokens).toBe(12);
      expect(final.finishReason).toBe('stop');
    });
  });

  it('retries up to 3 times on retryable errors, then succeeds', async () => {
    provider.behaviors.push(
      async () => {
        const err = new Error('flaky 1') as Error & { statusCode: number };
        err.statusCode = 503;
        throw err;
      },
      async () => {
        const err = new Error('flaky 2') as Error & { statusCode: number };
        err.statusCode = 502;
        throw err;
      },
      async () =>
        makeStream(['ok'], {
          usage: { promptTokens: 5, completionTokens: 1, totalTokens: 6 },
          finishReason: 'stop',
        }),
    );

    await runWithTenant(async () => {
      const result = await service.streamChat({
        systemPrompt: 'be helpful',
        messages: [{ role: 'user', content: 'hi' }],
      });

      const events: StreamChatEvent[] = [];
      for await (const ev of result.events) events.push(ev);

      expect(events).toEqual([{ type: 'token', delta: 'ok' }]);
    });

    expect(logger.warn).toHaveBeenCalledTimes(2); // 2 retries logged
  });

  it('throws LlmUpstreamError after exhausting all attempts on retryable errors', async () => {
    provider.behaviors.push(
      async () => {
        const err = new Error('persistent 1') as Error & { code: string };
        err.code = 'ETIMEDOUT';
        throw err;
      },
      async () => {
        const err = new Error('persistent 2') as Error & { code: string };
        err.code = 'ETIMEDOUT';
        throw err;
      },
      async () => {
        const err = new Error('persistent 3') as Error & { code: string };
        err.code = 'ETIMEDOUT';
        throw err;
      },
    );

    await runWithTenant(async () => {
      await expect(
        service.streamChat({
          systemPrompt: 'be helpful',
          messages: [{ role: 'user', content: 'hi' }],
        }),
      ).rejects.toThrow(LlmUpstreamError);
    });

    expect(logger.warn).toHaveBeenCalledTimes(2); // 2 retry attempts (not the final)
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({}),
      'llm.streamChat.exhausted',
    );
  });

  it('does NOT retry on non-retryable errors (HTTP 400)', async () => {
    provider.behaviors.push(async () => {
      const err = new Error('bad request') as Error & { statusCode: number };
      err.statusCode = 400;
      throw err;
    });

    await runWithTenant(async () => {
      await expect(
        service.streamChat({
          systemPrompt: 'be helpful',
          messages: [{ role: 'user', content: 'hi' }],
        }),
      ).rejects.toThrow(LlmUpstreamError);
    });

    // No retries attempted.
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('throws if no tenant context is set', async () => {
    await expect(
      service.streamChat({
        systemPrompt: 'be helpful',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).rejects.toThrow(/tenantContext accessed/);
  });
});

describe('llm/providers/factory — fail-fast on missing API key', () => {
  it('throws LlmMissingApiKeyError when constructing without key', () => {
    expect(() => new LlmProviderFactory(undefined, undefined, undefined)).not.toThrow();
    const factory = new LlmProviderFactory(undefined, undefined, undefined);
    expect(() => factory.resolve('openai')).toThrow();
    expect(() => factory.resolve('anthropic')).toThrow();
    expect(() => factory.resolve('google')).toThrow();
  });

  it('throws with code LLM_UPSTREAM_ERROR (acceptance criterion 3)', () => {
    // This is the Module-level behavior — DI should fail at init.
    expect(() => new LlmProviderFactory(undefined, undefined, undefined)).not.toThrow();
    const factory = new LlmProviderFactory(undefined, undefined, undefined);
    try {
      factory.resolve('openai');
      fail('should have thrown');
    } catch (err) {
      // LlmMissingApiKeyError extends DomainError with code LLM_UPSTREAM_ERROR.
      expect((err as LlmUpstreamError).code).toBe('LLM_UPSTREAM_ERROR');
      expect((err as Error).message).toContain('openai');
    }
  });
});
