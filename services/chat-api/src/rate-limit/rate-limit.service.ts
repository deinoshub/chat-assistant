import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../redis/redis.service.js';
import { DomainError } from '../common/filter/all-exceptions.filter.js';
import { ErrorCode, Plan, PlanType } from '@chat-assistant/contracts';

export interface RateLimitCheck {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: Date;
}

@Injectable()
export class RateLimitService {
  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  async check(tenantId: string, plan: PlanType): Promise<RateLimitCheck> {
    const limit = this.getLimit(plan);
    const windowSeconds = 60;
    const now = Math.floor(Date.now() / 1000);
    const windowStart = Math.floor(now / windowSeconds) * windowSeconds;
    const key = `rl:${tenantId}:${windowStart}`;

    const current = await this.redis.pipelineIncrExpire(key, windowSeconds);
    const allowed = current <= limit;
    const resetAt = new Date((windowStart + windowSeconds) * 1000);

    return {
      allowed,
      limit,
      remaining: Math.max(0, limit - current),
      resetAt,
    };
  }

  async assert(tenantId: string, plan: PlanType): Promise<void> {
    const result = await this.check(tenantId, plan);
    if (!result.allowed) {
      throw new DomainError(
        ErrorCode.RATE_LIMITED,
        'Rate limit exceeded. Retry after the window resets.',
        {
          limit: result.limit,
          reset_at: result.resetAt.toISOString(),
        },
      );
    }
  }

  private getLimit(plan: PlanType): number {
    switch (plan) {
      case Plan.FREE:
        return this.config.get<number>('RATE_LIMIT_FREE_PER_MIN', 60);
      case Plan.PRO:
        return this.config.get<number>('RATE_LIMIT_PRO_PER_MIN', 600);
      case Plan.ENTERPRISE:
        return this.config.get<number>('RATE_LIMIT_ENTERPRISE_PER_MIN', 10_000);
      default:
        return this.config.get<number>('RATE_LIMIT_FREE_PER_MIN', 60);
    }
  }
}
