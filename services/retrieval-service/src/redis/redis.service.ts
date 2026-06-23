import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, RedisClientType } from 'redis';
import { HealthIndicatorResult } from '@nestjs/terminus';

/**
 * Thin Redis client wrapper. Used for:
 *   - Query embedding cache (avoid re-embedding identical queries)
 *   - (Future) rate limiting
 *
 * Single shared connection; no cluster support in chunk 5.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client!: RedisClientType;

  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const url = this.config.getOrThrow<string>('REDIS_URL');
    this.client = createClient({ url });
    this.client.on('error', (err) => {
      // eslint-disable-next-line no-console
      console.error('Redis error:', err);
    });
    await this.client.connect();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client?.isOpen) {
      await this.client.quit().catch(() => undefined);
    }
  }

  get raw(): RedisClientType {
    return this.client;
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async setEx(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.setEx(key, ttlSeconds, value);
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async ping(): Promise<HealthIndicatorResult> {
    try {
      const r = await this.client.ping();
      return { redis: { status: r === 'PONG' ? 'up' : 'down' } };
    } catch (e) {
      return { redis: { status: 'down', message: (e as Error).message } };
    }
  }
}
