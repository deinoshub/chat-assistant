import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';
import { Logger } from 'nestjs-pino';

/**
 * Prometheus metrics registry + custom metrics.
 *
 * Custom metrics:
 *   - chat_api_http_requests_total{method,route,status}
 *   - chat_api_http_request_duration_seconds{method,route,status}
 *   - chat_api_http_in_flight_requests{method,route}
 *   - chat_api_chat_messages_total{tenant_plan,stream}
 *   - chat_api_chat_tokens_total{tenant_plan,kind}
 *   - chat_api_llm_call_duration_seconds{provider,model,outcome}
 *   - chat_api_llm_call_errors_total{provider,model,reason}
 *   - chat_api_retrieval_call_duration_seconds{outcome}
 *   - chat_api_nats_publish_total{subject,outcome}
 *   - chat_api_kb_ingest_total{kind,outcome}
 */
@Injectable()
export class MetricsService {
  readonly registry: Registry;

  readonly httpRequestsTotal: Counter<string>;
  readonly httpRequestDuration: Histogram<string>;
  readonly httpInFlight: Gauge<string>;

  readonly chatMessagesTotal: Counter<string>;
  readonly chatTokensTotal: Counter<string>;

  readonly llmCallDuration: Histogram<string>;
  readonly llmCallErrors: Counter<string>;

  readonly retrievalCallDuration: Histogram<string>;

  readonly natsPublishTotal: Counter<string>;

  readonly kbIngestTotal: Counter<string>;

  private readonly enabled: boolean;

  constructor(
    private readonly config: ConfigService,
    @Inject(Logger) private readonly logger: Logger,
  ) {
    this.enabled = config.get<string>('METRICS_ENABLED', 'true') !== 'false';
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    const buckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

    this.httpRequestsTotal = new Counter({
      name: 'chat_api_http_requests_total',
      help: 'Total HTTP requests',
      labelNames: ['method', 'route', 'status'],
      registers: [this.registry],
    });

    this.httpRequestDuration = new Histogram({
      name: 'chat_api_http_request_duration_seconds',
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'route', 'status'],
      buckets,
      registers: [this.registry],
    });

    this.httpInFlight = new Gauge({
      name: 'chat_api_http_in_flight_requests',
      help: 'In-flight HTTP requests',
      labelNames: ['method', 'route'],
      registers: [this.registry],
    });

    this.chatMessagesTotal = new Counter({
      name: 'chat_api_chat_messages_total',
      help: 'Chat messages processed',
      labelNames: ['tenant_plan', 'stream'],
      registers: [this.registry],
    });

    this.chatTokensTotal = new Counter({
      name: 'chat_api_chat_tokens_total',
      help: 'Tokens processed (prompt + completion)',
      labelNames: ['tenant_plan', 'kind'],
      registers: [this.registry],
    });

    this.llmCallDuration = new Histogram({
      name: 'chat_api_llm_call_duration_seconds',
      help: 'LLM streaming call duration in seconds',
      labelNames: ['provider', 'model', 'outcome'],
      buckets,
      registers: [this.registry],
    });

    this.llmCallErrors = new Counter({
      name: 'chat_api_llm_call_errors_total',
      help: 'LLM call errors by reason',
      labelNames: ['provider', 'model', 'reason'],
      registers: [this.registry],
    });

    this.retrievalCallDuration = new Histogram({
      name: 'chat_api_retrieval_call_duration_seconds',
      help: 'Retrieval-service call duration',
      labelNames: ['outcome'],
      buckets,
      registers: [this.registry],
    });

    this.natsPublishTotal = new Counter({
      name: 'chat_api_nats_publish_total',
      help: 'NATS publish attempts',
      labelNames: ['subject', 'outcome'],
      registers: [this.registry],
    });

    this.kbIngestTotal = new Counter({
      name: 'chat_api_kb_ingest_total',
      help: 'KB ingestion requests',
      labelNames: ['kind', 'outcome'],
      registers: [this.registry],
    });

    if (!this.enabled) {
      this.logger.warn('metrics.disabled');
    }
  }

  async scrape(): Promise<string> {
    return this.registry.metrics();
  }
}
