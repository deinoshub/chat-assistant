import { Inject, Injectable } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';
import { Logger } from 'nestjs-pino';

/**
 * Prometheus metrics for retrieval-service.
 *
 * Custom metrics:
 *   - retrieval_http_requests_total{method,route,status}
 *   - retrieval_http_request_duration_seconds{method,route,status}
 *   - retrieval_query_embedding_cache_total{outcome}     (hit / miss)
 *   - retrieval_query_duration_seconds{kind,outcome}     (vector | bm25 | fusion | total)
 *   - retrieval_kb_results_returned                      (histogram of chunk count)
 */
@Injectable()
export class MetricsService {
  readonly registry: Registry;

  readonly httpRequestsTotal: Counter<string>;
  readonly httpRequestDuration: Histogram<string>;

  readonly embeddingCacheTotal: Counter<string>;
  readonly queryDuration: Histogram<string>;
  readonly kbResultsReturned: Histogram<string>;

  constructor(@Inject(Logger) private readonly logger: Logger) {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    const buckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

    this.httpRequestsTotal = new Counter({
      name: 'retrieval_http_requests_total',
      help: 'Total HTTP requests',
      labelNames: ['method', 'route', 'status'],
      registers: [this.registry],
    });

    this.httpRequestDuration = new Histogram({
      name: 'retrieval_http_request_duration_seconds',
      help: 'HTTP request duration',
      labelNames: ['method', 'route', 'status'],
      buckets,
      registers: [this.registry],
    });

    this.embeddingCacheTotal = new Counter({
      name: 'retrieval_embedding_cache_total',
      help: 'Embedding cache hit/miss',
      labelNames: ['outcome'],
      registers: [this.registry],
    });

    this.queryDuration = new Histogram({
      name: 'retrieval_query_duration_seconds',
      help: 'Retrieval query stage duration',
      labelNames: ['kind', 'outcome'],
      buckets,
      registers: [this.registry],
    });

    this.kbResultsReturned = new Histogram({
      name: 'retrieval_kb_results_returned',
      help: 'Number of chunks returned per retrieval',
      buckets: [0, 1, 5, 10, 25, 50, 100],
      registers: [this.registry],
    });
  }

  async scrape(): Promise<string> {
    return this.registry.metrics();
  }
}
