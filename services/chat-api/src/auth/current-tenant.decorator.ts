import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';
import { RequestTenantContext } from './tenant-context.js';

/**
 * Resolves the current tenant context from the request.
 *
 * Usage:
 *   @Get('me')
 *   async me(@CurrentTenant() ctx: RequestTenantContext) { ... }
 */
export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestTenantContext | undefined => {
    const req = ctx.switchToHttp().getRequest<Request & { tenantContext?: RequestTenantContext }>();
    return req.tenantContext;
  },
);
