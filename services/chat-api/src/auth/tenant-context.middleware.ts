import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { tenantContext } from './tenant-context.js';

/**
 * Establishes an AsyncLocalStorage scope for each HTTP request.
 * The scope starts with `current: undefined` — ApiKeyGuard populates it on success.
 *
 * Runs AFTER body parsing but BEFORE route handlers (and before ApiKeyGuard).
 */
@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  use(_req: Request, _res: Response, next: NextFunction): void {
    tenantContext.run({}, () => next());
  }
}
