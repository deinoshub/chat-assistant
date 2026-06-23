import { RateLimitService } from '../../../src/rate-limit/rate-limit.service.js';
import { RedisService } from '../../../src/redis/redis.service.js';
import { Plan } from '@chat-assistant/contracts';
import { DomainError } from '../../../src/common/filter/all-exceptions.filter.js';

class MockRedisService {
  values = new Map<string, number>();

  async pipelineIncrExpire(key: string): Promise<number> {
    const next = (this.values.get(key) ?? 0) + 1;
    this.values.set(key, next);
    return next;
  }
}

class MockConfig {
  private readonly map = new Map<string, number>([
    ['RATE_LIMIT_FREE_PER_MIN', 2],
    ['RATE_LIMIT_PRO_PER_MIN', 10],
    ['RATE_LIMIT_ENTERPRISE_PER_MIN', 100],
  ]);

  get<T>(key: string, fallback?: T): T {
    return (this.map.has(key) ? (this.map.get(key) as T) : fallback) as T;
  }
}

describe('rate-limit/RateLimitService', () => {
  let redis: MockRedisService;
  let service: RateLimitService;

  beforeEach(() => {
    redis = new MockRedisService();
    service = new RateLimitService(
      new MockConfig() as unknown as import('@nestjs/config').ConfigService,
      redis as unknown as RedisService,
    );
  });

  it('allows requests under the free limit', async () => {
    const first = await service.check('t1', Plan.FREE);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    const second = await service.check('t1', Plan.FREE);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);
  });

  it('rejects requests over the free limit', async () => {
    await service.check('t1', Plan.FREE);
    await service.check('t1', Plan.FREE);
    const third = await service.check('t1', Plan.FREE);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
  });

  it('uses pro limit for pro tenants', async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop
      const r = await service.check('pro', Plan.PRO);
      expect(r.allowed).toBe(true);
    }
    const over = await service.check('pro', Plan.PRO);
    expect(over.allowed).toBe(false);
  });

  it('throws on assert when limit exceeded', async () => {
    await service.check('t1', Plan.FREE);
    await service.check('t1', Plan.FREE);
    await expect(service.assert('t1', Plan.FREE)).rejects.toBeInstanceOf(DomainError);
  });

  it('isolates tenants by key', async () => {
    await service.check('a', Plan.FREE);
    await service.check('a', Plan.FREE);
    const b = await service.check('b', Plan.FREE);
    expect(b.allowed).toBe(true);
  });
});
