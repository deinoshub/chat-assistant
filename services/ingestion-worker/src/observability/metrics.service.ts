import { Inject, Injectable } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';
import { Logger } from 'nestjs-pino';

/**
 * Prometheus metrics for ingestion-worker.
 *
 * Custom metrics:
 *   - ingestion_documents_processed_total{kind,outcome}     (file/url/qa, success/error)
 *   - ingestion_document_duration_seconds{kind,outcome}
 *   - ingestion_chunks_written_total{kind}
 *   - ingestion_embeddings_cached_total{outcome}           (hit/miss)
 *   - ingestion_in_flight_documents{kind}
 *   - ingestion_nats_messages_total{subject,outcome}
 */
@Injectable()
export class MetricsService {
  readonly registry: Registry;

  readonly documentsProcessedTotal: Counter<string>;
  readonly documentDuration: Histogram<string>;
  readonly chunksWritten: Counter<string>;
  readonly embeddingsCached: Counter<string>;
  readonly inFlight: Gauge<string>;
  readonly natsMessages: Counter<string>;

  constructor(@Inject(Logger) private readonly logger: Logger) {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    const buckets = [0.1, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300];

    this.documentsProcessedTotal = new Counter({
      name: 'ingestion_documents_processed_total',
      help: 'Documents processed by kind and outcome',
      labelNames: ['kind', 'outcome'],
      registers: [this.registry],
    });

    this.documentDuration = new Histogram({
      name: 'ingestion_document_duration_seconds',
      help: 'Document ingestion end-to-end duration',
      labelNames: ['kind', 'outcome'],
      buckets,
      registers: [this.registry],
    });

    this.chunksWritten = new Counter({
      name: 'ingestion_chunks_written_total',
      help: 'Total chunks persisted',
      labelNames: ['kind'],
      registers: [this.registry],
    });

    this.embeddingsCached = new Counter({
      name: 'ingestion_embeddings_cached_total',
      help: 'Embedding cache hit/miss',
      labelNames: ['outcome'],
      registers: [this.registry],
    });

    this.inFlight = new Gauge({
      name: 'ingestion_in_flight_documents',
      help: 'Documents currently being processed',
      labelNames: ['kind'],
      registers: [this.registry],
    });

    this.natsMessages = new Counter({
      name: 'ingestion_nats_messages_total',
      help: 'NATS messages handled',
      labelNames: ['subject', 'outcome'],
      registers: [this.registry],
    });
  }

  async scrape(): Promise<string> {
    return this.registry.metrics();
  }
}
