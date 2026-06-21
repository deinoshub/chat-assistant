import { Injectable } from '@nestjs/common';
import { LlmMissingApiKeyError } from '../llm.errors.js';
import { LlmProvider } from './llm-provider.interface.js';
import { OpenAiProvider } from './openai.provider.js';
import { AnthropicProvider } from './anthropic.provider.js';
import { GoogleProvider } from './google.provider.js';
import { ProviderName } from '../llm.types.js';

interface ProviderCacheEntry {
  provider: LlmProvider;
  apiKey: string;
}

/**
 * Resolves LlmProvider instances by name, with API key from env.
 *
 * Construction is fail-fast: missing API key throws LlmMissingApiKeyError
 * at construction time (module init), not on first request.
 *
 * Cache: providers are cached per (name, apiKey). If apiKey is rotated via
 * env reload, the cache is bypassed. We don't expose a clear() method by
 * default — process restart picks up the new key.
 */
@Injectable()
export class LlmProviderFactory {
  private cache = new Map<ProviderName, ProviderCacheEntry>();

  constructor(
    private readonly openaiKey: string | undefined,
    private readonly anthropicKey: string | undefined,
    private readonly googleKey: string | undefined,
  ) {}

  resolve(name: ProviderName): LlmProvider {
    const cached = this.cache.get(name);
    const apiKey = this.apiKeyFor(name);
    if (!apiKey) throw new LlmMissingApiKeyError(name);

    if (cached && cached.apiKey === apiKey) return cached.provider;

    const provider = this.build(name, apiKey);
    this.cache.set(name, { provider, apiKey });
    return provider;
  }

  /**
   * Force-rebuild all providers (e.g., after env reload in tests).
   */
  reset(): void {
    this.cache.clear();
  }

  private apiKeyFor(name: ProviderName): string | undefined {
    switch (name) {
      case 'openai':
        return this.openaiKey;
      case 'anthropic':
        return this.anthropicKey;
      case 'google':
        return this.googleKey;
    }
  }

  private build(name: ProviderName, apiKey: string): LlmProvider {
    switch (name) {
      case 'openai':
        return new OpenAiProvider(apiKey);
      case 'anthropic':
        return new AnthropicProvider(apiKey);
      case 'google':
        return new GoogleProvider(apiKey);
    }
  }
}
