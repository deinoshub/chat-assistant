import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request, Response } from 'express';
import { Logger } from 'nestjs-pino';
import { MetricsService } from './metrics.service.js';

/**
 * HTTP request metrics interceptor.
 *
 * - Records duration histogram + total counter + in-flight gauge.
 * - Uses the route template (`/v1/conversations/:id`) instead of the raw URL
 *   to keep cardinality bounded.
 */
@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  constructor(
    private readonly metrics: MetricsService,
    @Inject(Logger) private readonly logger: Logger,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { route?: { path?: string } }>();
    const res = http.getResponse<Response>();

    const route = req.route?.path ?? req.path ?? 'unknown';

    const labels = {
      method: req.method,
      route,
      status: String(res.statusCode ?? 0),
    };

    this.metrics.httpInFlight.inc({ method: labels.method, route });
    const start = performance.now();

    return next.handle().pipe(
      tap({
        next: () => this.record(labels, start),
        error: () => this.record({ ...labels, status: '500' }, start),
        finalize: () => this.metrics.httpInFlight.dec({ method: labels.method, route }),
      }),
    );
  }

  private record(labels: { method: string; route: string; status: string }, startMs: number): void {
    const duration = (performance.now() - startMs) / 1000;
    this.metrics.httpRequestsTotal.inc(labels);
    this.metrics.httpRequestDuration.observe(labels, duration);
  }
}
