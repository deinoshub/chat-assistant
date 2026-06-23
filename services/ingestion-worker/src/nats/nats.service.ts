import { Inject, Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import {
  connect,
  JSONCodec,
  type NatsConnection,
  type JetStreamClient,
  type JetStreamManager,
  type Consumer,
  type JsMsg,
  AckPolicy,
  RetentionPolicy,
  StorageType,
  DiscardPolicy,
} from 'nats';

const jsonCodec = JSONCodec();

interface ConsumerHandle {
  consumer: Consumer;
  stop: () => Promise<void>;
}

/**
 * Wrapper around NATS JetStream.
 *
 * - Connects on bootstrap.
 * - Uses JetStreamManager to create the KB_INGEST + KB_EVENTS streams.
 * - Subscribes to the three ingestion subjects via durable consumers.
 * - Exposes `publish` for emitting `kb.document.ready` / `failed` events.
 * - Disconnects gracefully on shutdown.
 */
@Injectable()
export class NatsService implements OnApplicationBootstrap, OnModuleDestroy {
  private nc: NatsConnection | null = null;
  private js: JetStreamClient | null = null;
  private jsm: JetStreamManager | null = null;
  private readonly url: string;
  private readonly consumerName: string;
  private readonly consumers: ConsumerHandle[] = [];
  private connected = false;

  constructor(
    private readonly config: ConfigService,
    @Inject(Logger) private readonly logger: Logger,
  ) {
    this.url = config.getOrThrow<string>('NATS_URL');
    this.consumerName = config.getOrThrow<string>('NATS_CONSUMER_NAME');
  }

  async onApplicationBootstrap(): Promise<void> {
    try {
      this.nc = await connect({ servers: this.url });
      this.connected = true;
      this.logger.log({ url: this.url }, 'nats.connected');

      this.nc.closed().catch((err) => {
        this.logger.error({ err: err.message }, 'nats.closed.error');
        this.connected = false;
      });

      this.js = this.nc.jetstream();
      this.jsm = await this.nc.jetstreamManager();

      await this.ensureStream(
        'KB_INGEST',
        ['kb.ingest.>'],
        RetentionPolicy.Workqueue,
        StorageType.File,
      );
      await this.ensureStream(
        'KB_EVENTS',
        ['kb.document.>'],
        RetentionPolicy.Limits,
        StorageType.File,
      );

      this.logger.log({ streams: ['KB_INGEST', 'KB_EVENTS'] }, 'nats.streams.ready');
    } catch (err) {
      this.logger.error({ err: (err as Error).message }, 'nats.bootstrap.failed');
      throw err;
    }
  }

  /**
   * Subscribe to a JetStream consumer with ack.
   *
   * - Each `handler(msg)` invocation MUST ack/nak the message when done.
   * - The consumer is durable so message state survives worker restarts.
   */
  async consume(
    stream: string,
    filterSubject: string,
    handler: (msg: JsMsg) => Promise<void>,
  ): Promise<ConsumerHandle> {
    if (!this.jsm || !this.js) {
      throw new Error('NATS not connected');
    }

    // Ensure the consumer exists via the JetStreamManager (idempotent).
    try {
      await this.jsm.consumers.info(stream, this.consumerName);
    } catch {
      await this.jsm.consumers.add(stream, {
        durable_name: this.consumerName,
        filter_subject: filterSubject,
        ack_policy: AckPolicy.Explicit,
        max_deliver: this.config.get<number>('INGESTION_MAX_ATTEMPTS', 3),
        ack_wait: 5 * 60 * 1_000_000_000, // 5 minutes in nanoseconds
        max_ack_pending: 1000,
        description: `${this.consumerName} consumer for ${filterSubject}`,
      });
    }

    // Now bind a JS Consumer object via the JetStreamClient.
    const consumer = await this.js.consumers.get(stream, this.consumerName);
    const iter = await consumer.consume();

    // Fire-and-forget message loop.
    void (async () => {
      for await (const msg of iter) {
        try {
          await handler(msg);
        } catch (err) {
          this.logger.error(
            { subject: msg.subject, err: (err as Error).message },
            'nats.handler.error',
          );
        }
      }
    })();

    const handle: ConsumerHandle = {
      consumer,
      stop: async () => {
        await iter.close();
      },
    };
    this.consumers.push(handle);

    this.logger.log({ stream, filterSubject, consumer: this.consumerName }, 'nats.consume.started');
    return handle;
  }

  /**
   * Publish a JSON event to a subject.
   */
  async publish<T>(subject: string, payload: T): Promise<void> {
    if (!this.js) {
      throw new Error('NATS not connected');
    }
    await this.js.publish(subject, jsonCodec.encode(payload as unknown as Record<string, unknown>));
  }

  /**
   * Decode the JSON payload of a JetStream message.
   */
  static decode<T>(msg: JsMsg): T {
    return jsonCodec.decode(msg.data) as T;
  }

  isConnected(): boolean {
    return this.connected;
  }

  private async ensureStream(
    name: string,
    subjects: string[],
    retention: RetentionPolicy,
    storage: StorageType,
  ): Promise<void> {
    if (!this.jsm) {
      throw new Error('NATS not connected');
    }
    try {
      await this.jsm.streams.add({
        name,
        subjects,
        retention,
        storage,
        discard: DiscardPolicy.Old,
        max_msgs: -1,
        max_bytes: -1,
        max_age: 7 * 24 * 60 * 60 * 1_000_000_000, // 7 days in nanoseconds
      });
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.includes('stream name already in use')) {
        // Already exists; that's fine.
        return;
      }
      throw err;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.consumers.map((c) => c.stop().catch(() => undefined)));
    this.consumers.length = 0;
    if (this.nc) {
      this.logger.log('nats.draining');
      await this.nc.drain();
      this.connected = false;
    }
  }
}
