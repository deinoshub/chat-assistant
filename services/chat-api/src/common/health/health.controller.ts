import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService, HealthIndicatorResult } from '@nestjs/terminus';
import { Public } from '../../auth/public.decorator.js';
import { DatabaseService } from '../../database/database.service.js';
import { RedisService } from '../../redis/redis.service.js';

@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Liveness — process is running. No deps checked.
   */
  @Public()
  @Get('health')
  @HealthCheck()
  liveness() {
    return this.health.check([
      async (): Promise<HealthIndicatorResult> => ({ app: { status: 'up' } }),
    ]);
  }

  /**
   * Readiness — Postgres + Redis reachable. Use for orchestrator rolling updates.
   */
  @Public()
  @Get('ready')
  @HealthCheck()
  readiness() {
    return this.health.check([
      async () => this.db.ping(),
      async (): Promise<HealthIndicatorResult> => {
        await this.redis.ping();
        return { redis: { status: 'up' } };
      },
    ]);
  }
}
