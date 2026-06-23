import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { createHash } from 'node:crypto';
import { embed, embedMany } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { RedisService } from '../redis/redis.service.js';

const CACHE_TTL_SECONDS = 3600; // 1h

@Injectable()
export class EmbeddingsService {
  private readonly client: ReturnType<typeof createOpenAI>;
  private readonly model: string;

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    @Inject(Logger) private readonly logger: Logger,
  ) {
    const apiKey = config.getOrThrow<string>('OPENAI_API_KEY');
    this.client = createOpenAI({ apiKey });
    this.model = config.getOrThrow<string>('EMBEDDING_MODEL');
  }

  async embedBatch(tenantId: string, texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const results: (number[] | null)[] = new Array(texts.length).fill(null);
    const misses: Array<{ index: number; text: string }> = [];

    // Read cache for each input.
    for (let i = 0; i < texts.length; i++) {
      const key = this.cacheKey(tenantId, texts[i]);
      const cached = await this.redis.get(key);
      if (cached) {
        try {
          results[i] = JSON.parse(cached) as number[];
        } catch {
          misses.push({ index: i, text: texts[i] });
        }
      } else {
        misses.push({ index: i, text: texts[i] });
      }
    }

    if (misses.length > 0) {
      const batches: Array<typeof misses> = [];
      const batchSize = this.config.get<number>('EMBED_BATCH_SIZE', 100);
      for (let i = 0; i < misses.length; i += batchSize) {
        batches.push(misses.slice(i, i + batchSize));
      }

      for (const batch of batches) {
        const { embeddings } = await embedMany({
          model: this.client.embedding(this.model),
          values: batch.map((m) => m.text),
        });

        for (let j = 0; j < batch.length; j++) {
          const vector: number[] = embeddings[j];
          results[batch[j].index] = vector;
          await this.redis.setEx(
            this.cacheKey(tenantId, batch[j].text),
            CACHE_TTL_SECONDS,
            JSON.stringify(vector),
          );
        }
      }
    }

    this.logger.debug(
      {
        tenantId,
        total: texts.length,
        cacheHits: texts.length - misses.length,
        misses: misses.length,
      },
      'embeddings.batch.done',
    );

    return results as number[][];
  }

  async embedOne(tenantId: string, text: string): Promise<number[]> {
    const [vector] = await this.embedBatch(tenantId, [text]);
    return vector;
  }

  private cacheKey(tenantId: string, text: string): string {
    const hash = createHash('sha256').update(text).digest('hex');
    return `embed:${tenantId}:${this.model}:${hash}`;
  }
}
