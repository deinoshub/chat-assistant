import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import {
  IngestionJobEvent,
  DocumentReadyEvent,
  DocumentFailedEvent,
  ErrorCode,
  NATS_SUBJECTS,
} from '@chat-assistant/contracts';
import { DomainError } from '../common/filter/all-exceptions.filter.js';
import { DatabaseService } from '../database/database.service.js';
import { EmbeddingsService } from '../embeddings/embeddings.service.js';
import { chunkText, type Chunk } from '../chunking/chunker.js';
import { parseFile, FileParseError } from '../parsers/file-parser.js';
import { parseUrl, UrlFetchError } from '../parsers/url-parser.js';
import { NatsService } from '../nats/nats.service.js';

interface DocumentRow {
  [key: string]: unknown;
  id: string;
  tenant_id: string;
  source_type: string;
  title: string;
  status: string;
}

interface IngestionJobRow {
  [key: string]: unknown;
  id: string;
  document_id: string;
  attempts: number;
  status: string;
}

/**
 * Orchestrates the full ingestion pipeline:
 *   1. Mark document + job as `processing`, increment attempts.
 *   2. Parse the source (file/URL/QA).
 *   3. Chunk the text.
 *   4. Embed all chunks (batched, cached).
 *   5. Replace existing chunks for the document, write new ones.
 *   6. Mark ready, emit `kb.document.ready`.
 *
 * On failure: increment attempts, set error message, let JetStream re-deliver
 * up to `INGESTION_MAX_ATTEMPTS`. Final failure sets status='failed' and
 * emits `kb.document.failed`.
 */
@Injectable()
export class IngestionService {
  private readonly chunkSize: number;
  private readonly overlap: number;

  constructor(
    private readonly db: DatabaseService,
    private readonly embeddings: EmbeddingsService,
    private readonly nats: NatsService,
    private readonly config: ConfigService,
    @Inject(Logger) private readonly logger: Logger,
  ) {
    this.chunkSize = config.get<number>('CHUNK_SIZE_CHARS', 1500);
    this.overlap = config.get<number>('CHUNK_OVERLAP_CHARS', 200);
  }

  async process(event: IngestionJobEvent): Promise<void> {
    const start = Date.now();

    const job = await this.markProcessing(event.document_id);
    if (!job) {
      this.logger.warn({ document_id: event.document_id }, 'ingestion.document.not_found');
      return;
    }

    try {
      const parsed = await this.parseSource(event);

      const chunks = this.eventToChunks(event, parsed.text);

      this.logger.debug(
        {
          document_id: event.document_id,
          tenant_id: event.tenant_id,
          type: event.type,
          textLength: parsed.text.length,
          chunkCount: chunks.length,
        },
        'ingestion.chunks.ready',
      );

      // Embed in batches.
      const vectors = await this.embeddings.embedBatch(
        event.tenant_id,
        chunks.map((c) => c.content),
      );

      // Persist: replace existing chunks for this document atomically.
      await this.db.withTransaction(async (client) => {
        await client.query(`DELETE FROM kb_chunks WHERE tenant_id = $1 AND document_id = $2`, [
          event.tenant_id,
          event.document_id,
        ]);
        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          const vector = vectors[i];
          const vectorLiteral = `[${vector.join(',')}]`;
          await client.query(
            `INSERT INTO kb_chunks (tenant_id, document_id, chunk_index, content, token_count, embedding, metadata)
             VALUES ($1, $2, $3, $4, $5, $6::vector, $7)`,
            [
              event.tenant_id,
              event.document_id,
              chunk.index,
              chunk.content,
              null,
              vectorLiteral,
              JSON.stringify(parsed.metadata),
            ],
          );
        }

        await client.query(
          `UPDATE kb_documents
           SET status = 'ready', error = NULL, updated_at = NOW()
           WHERE tenant_id = $1 AND id = $2`,
          [event.tenant_id, event.document_id],
        );

        await client.query(
          `UPDATE ingestion_jobs
           SET status = 'ready', completed_at = NOW(), last_error = NULL
           WHERE id = $1`,
          [job.id],
        );
      });

      const readyEvent: DocumentReadyEvent = {
        type: 'ready',
        document_id: event.document_id,
        tenant_id: event.tenant_id,
        chunk_count: chunks.length,
        duration_ms: Date.now() - start,
      };
      await this.nats.publish(NATS_SUBJECTS.documentReady, readyEvent);

      this.logger.log(
        {
          document_id: event.document_id,
          chunkCount: chunks.length,
          durationMs: readyEvent.duration_ms,
        },
        'ingestion.ready',
      );
    } catch (err) {
      await this.recordFailure(event.document_id, job, err as Error);
      const failedEvent: DocumentFailedEvent = {
        type: 'failed',
        document_id: event.document_id,
        tenant_id: event.tenant_id,
        error: (err as Error).message,
        attempts: job.attempts + 1,
      };
      // Only publish the failure event once max attempts are exhausted.
      if (job.attempts + 1 >= this.config.get<number>('INGESTION_MAX_ATTEMPTS', 3)) {
        await this.nats.publish(NATS_SUBJECTS.documentFailed, failedEvent);
      }
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async parseSource(
    event: IngestionJobEvent,
  ): Promise<{ text: string; metadata: Record<string, unknown> }> {
    if (event.type === 'file') {
      try {
        const result = await parseFile(event.path, event.mime_type);
        return { text: result.text, metadata: result.metadata };
      } catch (err) {
        if (err instanceof FileParseError) {
          throw new DomainError(ErrorCode.INGESTION_FAILED, `File parse failed: ${err.message}`);
        }
        throw err;
      }
    }

    if (event.type === 'url') {
      try {
        const result = await parseUrl(event.url);
        return { text: result.text, metadata: result.metadata };
      } catch (err) {
        if (err instanceof UrlFetchError) {
          throw new DomainError(ErrorCode.INGESTION_FAILED, `URL fetch failed: ${err.message}`);
        }
        throw err;
      }
    }

    // QA: question + answer formatted as a single chunk.
    const qaText = `Question: ${event.question}\n\nAnswer: ${event.answer}`;
    return {
      text: qaText,
      metadata: {
        type: 'qa',
        question_length: event.question.length,
        answer_length: event.answer.length,
      },
    };
  }

  private eventToChunks(event: IngestionJobEvent, text: string): Chunk[] {
    if (event.type === 'qa') {
      return [{ index: 0, content: text }];
    }
    return chunkText(text, { chunkSize: this.chunkSize, overlap: this.overlap });
  }

  private async markProcessing(documentId: string): Promise<IngestionJobRow | null> {
    const docResult = await this.db.query<DocumentRow>(
      `SELECT id, tenant_id, source_type, title, status FROM kb_documents WHERE id = $1`,
      [documentId],
    );
    if (docResult.rowCount === 0) return null;

    await this.db.query(
      `UPDATE kb_documents SET status = 'processing', error = NULL, updated_at = NOW() WHERE id = $1`,
      [documentId],
    );

    // Find or create the latest ingestion_job for this document.
    const jobResult = await this.db.query<IngestionJobRow>(
      `SELECT id, document_id, attempts, status FROM ingestion_jobs
       WHERE document_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [documentId],
    );

    if (jobResult.rowCount && jobResult.rowCount > 0) {
      const job = jobResult.rows[0];
      await this.db.query(
        `UPDATE ingestion_jobs SET status = 'processing', attempts = attempts + 1, last_error = NULL WHERE id = $1`,
        [job.id],
      );
      return { ...job, attempts: job.attempts + 1, status: 'processing' };
    }

    // No job exists — create one on the fly (defensive; production callers
    // should pre-create the job when publishing the event).
    const inserted = await this.db.query<IngestionJobRow>(
      `INSERT INTO ingestion_jobs (tenant_id, document_id, type, status, attempts)
       VALUES ($1, $2, $3, 'processing', 1)
       RETURNING id, document_id, attempts, status`,
      [docResult.rows[0].tenant_id, documentId, docResult.rows[0].source_type],
    );
    return inserted.rows[0];
  }

  private async recordFailure(documentId: string, job: IngestionJobRow, err: Error): Promise<void> {
    const message = err.message.slice(0, 1024);

    await this.db.withTransaction(async (client) => {
      await client.query(
        `UPDATE kb_documents
         SET status = $3, error = $4, updated_at = NOW()
         WHERE id = $1`,
        [
          documentId,
          message,
          job.attempts + 1 >= this.config.get<number>('INGESTION_MAX_ATTEMPTS', 3)
            ? 'failed'
            : 'processing',
          message,
        ],
      );
      await client.query(
        `UPDATE ingestion_jobs
         SET last_error = $2
         WHERE id = $1`,
        [job.id, message],
      );
    });

    this.logger.warn(
      { document_id: documentId, job_id: job.id, attempts: job.attempts + 1, err: message },
      'ingestion.attempt.failed',
    );
  }
}
