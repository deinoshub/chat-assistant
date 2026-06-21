import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorResult,
  TypeOrmHealthIndicator,
  // Note: TypeOrmHealthIndicator is illustrative — we use raw `pg`, so we
  // substitute a custom pg health indicator below. Kept import commented
  // because @nestjs/terminus ships this but we're not using TypeORM.
} from '@nestjs/terminus';
import { Public } from '../../auth/public.decorator.js';
import { DatabaseService } from '../../database/database.service.js';

@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: DatabaseService,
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
   * Readiness — Postgres reachable. Use for orchestrator rolling updates.
   */
  @Public()
  @Get('ready')
  @HealthCheck()
  readiness() {
    return this.health.check([async () => this.db.ping()]);
  }
}
