import { SetMetadata } from '@nestjs/common';

/**
 * Marks a route as public — bypasses ApiKeyGuard.
 *
 * Use sparingly. Public routes:
 *   - /health, /ready (orchestrator probes)
 *   - /metrics (Prometheus scrape; firewall in production)
 *   - POST /v1/tenants + POST /v1/tenants/:id/keys (bootstrap)
 */
export const IS_PUBLIC_KEY = 'auth:isPublic';
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
