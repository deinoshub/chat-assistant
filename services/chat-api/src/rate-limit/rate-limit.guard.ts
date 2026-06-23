import { Injectable, CanActivate, ExecutionContext, Inject } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { Reflector } from '@nestjs/core';
import { RateLimitService } from './rate-limit.service.js';
import { getTenantContext } from '../auth/tenant-context.js';

/**
 * Token-bucket (per-minute window) rate limit guard.
 *
 * Applied globally. Bypass with @Public() on auth endpoints.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly rateLimit: RateLimitService,
    private readonly reflector: Reflector,
    @Inject(Logger) private readonly logger: Logger,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>('isPublic', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const tenant = getTenantContext();
    if (!tenant) {
      this.logger.warn('RateLimitGuard: no tenant context');
      return false;
    }

    await this.rateLimit.assert(tenant.tenantId, tenant.plan);
    return true;
  }
}
