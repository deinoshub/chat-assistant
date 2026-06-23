import { Inject, Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { connect, JSONCodec, type NatsConnection, type JetStreamClient } from 'nats';
import { MetricsService } from '../observability/metrics.service.js';

const jsonCodec = JSONCodec();

/**
 * NATS JetStream publisher used by chat-api to enqueue KB ingestion jobs.
 *
 * This is a thin write-only wrapper — chat-api does not consume from any
 * stream. The ingestion-worker does the consuming.
 */
@Injectable()
export class NatsPublisherService implements OnApplicationBootstrap, OnModuleDestroy {
  private nc: NatsConnection | null = null;
  private js: JetStreamClient | null = null;
  private readonly url: string;
  private connected = false;

  constructor(
    private readonly config: ConfigService,
    private readonly metrics: MetricsService,
    @Inject(Logger) private readonly logger: Logger,
  ) {
    this.url = config.getOrThrow<string>('NATS_URL');
  }

  async onApplicationBootstrap(): Promise<void> {
    try {
      this.nc = await connect({ servers: this.url });
      this.connected = true;
      this.logger.log({ url: this.url }, 'nats.publisher.connected');

      this.nc.closed().catch((err) => {
        this.logger.error({ err: err.message }, 'nats.publisher.closed.error');
        this.connected = false;
      });

      this.js = this.nc.jetstream();
    } catch (err) {
      // Don't crash chat-api if NATS is briefly unreachable — we degrade
      // gracefully and log errors on each publish attempt.
      this.logger.error({ err: (err as Error).message }, 'nats.publisher.bootstrap.failed');
    }
  }

  async publish<T>(subject: string, payload: T): Promise<void> {
    if (!this.js) {
      this.metrics.natsPublishTotal.inc({ subject, outcome: 'unreachable' });
      throw new Error('NATS not connected');
    }
    try {
      await this.js.publish(
        subject,
        jsonCodec.encode(payload as unknown as Record<string, unknown>),
      );
      this.metrics.natsPublishTotal.inc({ subject, outcome: 'success' });
    } catch (err) {
      this.metrics.natsPublishTotal.inc({ subject, outcome: 'error' });
      throw err;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.nc) {
      this.logger.log('nats.publisher.draining');
      await this.nc.drain().catch(() => undefined);
      this.connected = false;
    }
  }
}
