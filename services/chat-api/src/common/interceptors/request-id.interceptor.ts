import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';

/**
 * Sets a stable `id` on every request, used by:
 *   - AllExceptionsFilter (response `request_id` + log correlation)
 *   - Pino logger (`req.id` is auto-included in logs)
 *
 * Honors `X-Request-Id` header from upstream (e.g. Caddy) if present.
 */
@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { id?: string }>();
    const res = http.getResponse<Response>();

    const incoming = req.headers['x-request-id'];
    const id = typeof incoming === 'string' && incoming.length > 0 ? incoming : randomUUID();

    req.id = id;
    res.setHeader('X-Request-Id', id);

    return next.handle();
  }
}
