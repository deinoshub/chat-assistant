import { Inject, Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import type { JsMsg } from 'nats';
import { IngestionJobEventSchema, NATS_STREAMS, NATS_SUBJECTS } from '@chat-assistant/contracts';
import { NatsService } from '../nats/nats.service.js';
import { IngestionService } from './ingestion.service.js';

/**
 * NATS consumer for the three ingestion subjects.
 *
 * Subscribes to `kb.ingest.>` on the KB_INGEST stream and dispatches each
 * message to IngestionService.process(). Acks on success, naks on failure
 * (JetStream re-delivers up to max_deliver, after which the message is
 * dropped — handled separately by the next consumer).
 */
@Injectable()
export class IngestionController implements OnApplicationBootstrap, OnModuleDestroy {
  private consumers: Array<{ stop: () => Promise<void> }> = [];

  constructor(
    private readonly nats: NatsService,
    private readonly ingestion: IngestionService,
    @Inject(Logger) private readonly logger: Logger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Wait briefly for NATS bootstrap to finish.
    await this.waitForNats();

    const subjects = [
      NATS_SUBJECTS.ingestionFile,
      NATS_SUBJECTS.ingestionUrl,
      NATS_SUBJECTS.ingestionQa,
    ];

    for (const subject of subjects) {
      const consumer = await this.nats.consume(NATS_STREAMS.kbIngest, subject, (msg) =>
        this.handle(msg),
      );
      this.consumers.push(consumer);
    }

    this.logger.log({ subjects }, 'ingestion.consumer.ready');
  }

  private async handle(msg: JsMsg): Promise<void> {
    let parsed;
    try {
      const data = NatsService.decode<unknown>(msg);
      parsed = IngestionJobEventSchema.parse(data);
    } catch (err) {
      this.logger.error(
        { subject: msg.subject, seq: msg.seq, err: (err as Error).message },
        'ingestion.event.invalid',
      );
      // Drop the message — never deliver a malformed event again.
      msg.ack();
      return;
    }

    try {
      await this.ingestion.process(parsed);
      msg.ack();
    } catch (err) {
      this.logger.error(
        {
          subject: msg.subject,
          seq: msg.seq,
          document_id: parsed.document_id,
          err: (err as Error).message,
        },
        'ingestion.handler.failed',
      );
      // NAK with a small delay — JetStream will re-deliver up to max_deliver.
      msg.nak(2000);
    }
  }

  private async waitForNats(maxMs = 5000): Promise<void> {
    const start = Date.now();
    while (!this.nats.isConnected()) {
      if (Date.now() - start > maxMs) {
        throw new Error('NATS not connected within timeout');
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.consumers.map((c) => c.stop().catch(() => undefined)));
    this.consumers = [];
  }
}
