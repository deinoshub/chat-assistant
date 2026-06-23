import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { embed, embedMany } from 'ai';
import { createHash } from 'node:crypto';
import { Logger } from 'nestjs-pino';
import { createOpenAI } from '@ai-sdk/openai';
import { RedisService } from '../redis/redis.service.js';

/**
 * Computes query (and document) embeddings via OpenAI, with Redis caching.
 *
 * Cache key: `embed:{tenantId}:{model}:sha256(text)`
 *   - tenantId is included so per-tenant model swaps don't poison the cache
 *   - model is included for the same reason
 *   - sha256 keeps the key short and bounded
 *
 * Cache TTL: configurable via REDIS_EMBED_CACHE_TTL_SECONDS (default 1h).
 *
 * Cache misses call OpenAI; cache hits are free (no OpenAI roundtrip).
 *
 * The cache value is the JSON-serialized embedding array (vector of numbers).
 * Storing as JSON string is simple; for huge embeddings a packed buffer would be
 * more space-efficient. Current scale (per-tenant, per-model) makes JSON fine.
 */
@Injectable()
export class EmbeddingsService {
  private readonly client: ReturnType<typeof createOpenAI>;
  private readonly model: string;
  private readonly ttlSeconds: number;

  constructor(
    private readonly redis: RedisService,
    @Inject(Logger) private readonly logger: Logger,
    config: ConfigService,
  ) {
    const apiKey = config.getOrThrow<string>('OPENAI_API_KEY');
    this.client = createOpenAI({ apiKey });
    this.model = config.get<string>('EMBEDDING_MODEL', 'text-embedding-3-small');
    this.ttlSeconds = config.get<number>('REDIS_EMBED_CACHE_TTL_SECONDS', 3600);
  }

  /**
   * Embed a single text. Returns the vector as `number[]`.
   */
  async embedQuery(tenantId: string, text: string): Promise<number[]> {
    return this.embedWithCache(tenantId, text);
  }

  /**
   * Embed multiple texts (used by ingestion-worker in chunk 7).
   */
  async embedMany(tenantId: string, texts: string[]): Promise<number[][]> {
    // Each text gets cached independently — partial cache hits are useful
    // when re-ingesting a document where some chunks are unchanged.
    const results: number[][] = [];
    const misses: { index: number; text: string }[] = [];

    for (let i = 0; i < texts.length; i++) {
      const cached = await this.readCache(tenantId, texts[i]);
      if (cached) {
        results[i] = cached;
      } else {
        misses.push({ index: i, text: texts[i] });
      }
    }

    if (misses.length > 0) {
      const { embeddings } = await embedMany({
        model: this.client.embedding(this.model),
        values: misses.map((m) => m.text),
      });
      for (let j = 0; j < misses.length; j++) {
        const v: number[] = embeddings[j];
        results[misses[j].index] = v;
        await this.writeCache(tenantId, misses[j].text, v);
      }
    }

    return results;
  }

  private async embedWithCache(tenantId: string, text: string): Promise<number[]> {
    const cached = await this.readCache(tenantId, text);
    if (cached) {
      this.logger.debug({ tenantId, cache: 'hit' }, 'embeddings.cache.hit');
      return cached;
    }

    const { embedding } = await embed({
      model: this.client.embedding(this.model),
      value: text,
    });
    const vector: number[] = embedding;
    await this.writeCache(tenantId, text, vector);
    this.logger.debug({ tenantId, cache: 'miss' }, 'embeddings.cache.miss');
    return vector;
  }

  private cacheKey(tenantId: string, text: string): string {
    const hash = createHash('sha256').update(text).digest('hex');
    return `embed:${tenantId}:${this.model}:${hash}`;
  }

  private async readCache(tenantId: string, text: string): Promise<number[] | null> {
    try {
      const raw = await this.redis.get(this.cacheKey(tenantId, text));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && typeof parsed[0] === 'number') return parsed;
      return null;
    } catch {
      return null; // cache errors should never break retrieval
    }
  }

  private async writeCache(tenantId: string, text: string, vector: number[]): Promise<void> {
    try {
      await this.redis.setEx(
        this.cacheKey(tenantId, text),
        JSON.stringify(vector),
        this.ttlSeconds,
      );
    } catch {
      // Cache write failures are non-fatal — log but don't throw.
    }
  }

  /** Exposed for tests and chunk 7 ingestion. */
  get modelName(): string {
    return this.model;
  }
}
