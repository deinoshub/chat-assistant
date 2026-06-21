import { LlmService } from '../../../src/llm/llm.service.js';
import { LlmProviderFactory } from '../../../src/llm/providers/provider.factory.js';
import { LlmUpstreamError } from '../../../src/llm/llm.errors.js';
import type { StreamChatEvent } from '../../../src/llm/llm.types.js';
import type { ConfigService } from '@nestjs/config';
import type { Logger } from 'nestjs-pino';
import * as tenantContext from '../../../src/auth/tenant-context.js';

/**
 * Live integration test against the real OpenAI API.
 *
 * Skipped unless OPENAI_API_KEY is set in the environment.
 *
 * Run with:
 *   OPENAI_API_KEY=sk-... pnpm test:integration
 *
 * This is a smoke test — verifies the SDK plumbing works end-to-end.
 * NOT part of CI by default (adds latency + cost).
 */

const hasKey = !!process.env.OPENAI_API_KEY;
const d = hasKey ? describe : describe.skip;

d('llm/integration — OpenAI live', () => {
  let service: LlmService;

  beforeAll(() => {
    const factory = new LlmProviderFactory(
      process.env.OPENAI_API_KEY,
      process.env.ANTHROPIC_API_KEY,
      process.env.GOOGLE_API_KEY,
    );
    const logger = {
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
      log: () => undefined,
      verbose: () => undefined,
      fatal: () => undefined,
    } as unknown as Logger;
    const config = {
      get: (k: string, fb?: unknown) =>
        k === 'LLM_MAX_ATTEMPTS' ? 1 : k === 'LLM_RETRY_BASE_MS' ? 100 : fb,
    } as unknown as ConfigService;
    service = new LlmService(factory, logger, config);
  });

  it('streams a real completion and reports token usage', async () => {
    const store: { current?: tenantContext.RequestTenantContext } = {};
    store.current = {
      tenantId: '00000000-0000-4000-8000-000000000000',
      tenantSlug: 'live-test',
      apiKeyId: '00000000-0000-4000-8000-000000000001',
      scopes: ['chat'],
      plan: 'free',
      llmProvider: 'openai',
      llmModel: 'gpt-4o-mini',
      embeddingModel: 'text-embedding-3-small',
    };

    await tenantContext.tenantContext.run(store, async () => {
      const result = await service.streamChat({
        systemPrompt: 'Reply with a single word.',
        messages: [{ role: 'user', content: 'Say "pong" and nothing else.' }],
        maxTokens: 10,
        temperature: 0,
      });

      const tokens: string[] = [];
      for await (const ev of result.events) {
        if (ev.type === 'token') tokens.push(ev.delta);
      }
      const final = await result.final;

      const reply = tokens.join('').trim().toLowerCase();
      expect(reply).toContain('pong');
      expect(final.usage.promptTokens).toBeGreaterThan(0);
      expect(final.usage.completionTokens).toBeGreaterThan(0);
      expect(final.finishReason).toBe('stop');
    });
  }, 30_000);

  it('throws LlmUpstreamError for invalid API key', async () => {
    // Construct a service with a bad key directly (don't pollute env).
    const factory = new LlmProviderFactory('sk-this-is-not-a-real-key', undefined, undefined);
    const logger = {
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
      log: () => undefined,
      verbose: () => undefined,
      fatal: () => undefined,
    } as unknown as Logger;
    const config = {
      get: () => 1,
    } as unknown as ConfigService;
    const bad = new LlmService(factory, logger, config);

    const store: { current?: tenantContext.RequestTenantContext } = {};
    store.current = {
      tenantId: '00000000-0000-4000-8000-000000000000',
      tenantSlug: 'live-test',
      apiKeyId: '00000000-0000-4000-8000-000000000001',
      scopes: ['chat'],
      plan: 'free',
      llmProvider: 'openai',
      llmModel: 'gpt-4o-mini',
      embeddingModel: 'text-embedding-3-small',
    };

    await tenantContext.tenantContext.run(store, async () => {
      await expect(
        bad.streamChat({
          systemPrompt: 'You are helpful.',
          messages: [{ role: 'user', content: 'hi' }],
          maxTokens: 5,
        }),
      ).rejects.toThrow(LlmUpstreamError);
    });
  }, 30_000);
});
