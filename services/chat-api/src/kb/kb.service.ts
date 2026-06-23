import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  IngestionFileEvent,
  IngestionUrlEvent,
  IngestionQaEvent,
  IngestionJobEvent,
  NATS_SUBJECTS,
  SourceType,
  type SourceTypeType,
  type KbDocument,
  type FileUploadResponse,
  type UrlsResponse,
  type QaIngestResponse,
  type ListDocumentsResponse,
  type DocumentWithChunks,
  ErrorCode,
} from '@chat-assistant/contracts';
import { DomainError } from '../common/filter/all-exceptions.filter.js';
import { KbRepository } from './kb.repository.js';
import { NatsPublisherService } from '../nats/nats-publisher.service.js';
import { MetricsService } from '../observability/metrics.service.js';

const UPLOAD_WAIT_MS = 2000; // short delay to ensure stream is visible on the shared volume

/**
 * KB management — pre-creates documents, persists files, and publishes
 * ingestion events for the ingestion-worker to process.
 */
@Injectable()
export class KbService {
  private readonly uploadsDir: string;

  constructor(
    private readonly repo: KbRepository,
    private readonly nats: NatsPublisherService,
    private readonly config: ConfigService,
    private readonly metrics: MetricsService,
    @Inject(Logger) private readonly logger: Logger,
  ) {
    this.uploadsDir = config.getOrThrow<string>('UPLOADS_DIR');
  }

  /**
   * Persist an uploaded file to disk and enqueue it for ingestion.
   */
  async ingestFile(params: {
    tenantId: string;
    file: { originalname: string; mimetype: string; buffer: Buffer; size: number };
    title?: string;
  }): Promise<FileUploadResponse> {
    if (params.file.size === 0) {
      throw new DomainError(ErrorCode.VALIDATION_ERROR, 'File is empty');
    }

    const documentId = randomUUID();
    const tenantDir = path.join(this.uploadsDir, params.tenantId, documentId);
    await fs.mkdir(tenantDir, { recursive: true });

    const safeName = params.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = path.join(tenantDir, safeName);
    await fs.writeFile(filePath, params.file.buffer);
    // Allow the volume to sync before the ingestion worker reads it.
    await new Promise((r) => setTimeout(r, UPLOAD_WAIT_MS));

    // Use a path relative to the shared uploads root.
    const relativePath = path.relative(this.uploadsDir, filePath);

    const title = params.title ?? safeName;
    const document = await this.repo.createDocument({
      tenantId: params.tenantId,
      sourceType: SourceType.FILE,
      title,
      sourceUri: params.file.originalname,
      metadata: {
        mime_type: params.file.mimetype,
        size_bytes: params.file.size,
        path: relativePath,
      },
    });

    const event: IngestionFileEvent = {
      type: 'file',
      document_id: document.id,
      tenant_id: params.tenantId,
      path: filePath,
      mime_type: params.file.mimetype,
      original_name: params.file.originalname,
    };
    await this.publishEvent(event);

    return {
      document_id: document.id,
      status: 'pending',
      message: 'File uploaded; ingestion enqueued',
    };
  }

  /**
   * Enqueue a URL for ingestion. One document per URL.
   */
  async ingestUrls(tenantId: string, urls: string[], titlePrefix?: string): Promise<UrlsResponse> {
    if (urls.length === 0) {
      throw new DomainError(ErrorCode.VALIDATION_ERROR, 'No URLs provided');
    }

    const documentIds: string[] = [];
    for (const url of urls) {
      const title = titlePrefix ? `${titlePrefix} — ${url}` : url;
      const document = await this.repo.createDocument({
        tenantId,
        sourceType: SourceType.URL,
        title,
        sourceUri: url,
      });
      documentIds.push(document.id);

      const event: IngestionUrlEvent = {
        type: 'url',
        document_id: document.id,
        tenant_id: tenantId,
        url,
      };
      await this.publishEvent(event);
    }

    return { document_ids: documentIds, status: 'pending' };
  }

  /**
   * Enqueue one document per Q&A pair.
   */
  async ingestQa(
    tenantId: string,
    qa: { question: string; answer: string }[],
    title: string,
  ): Promise<QaIngestResponse> {
    if (qa.length === 0) {
      throw new DomainError(ErrorCode.VALIDATION_ERROR, 'No Q&A pairs provided');
    }

    const documentIds: string[] = [];
    for (let i = 0; i < qa.length; i++) {
      const pair = qa[i];
      const pairTitle = `${title} (${i + 1}/${qa.length})`;
      const document = await this.repo.createDocument({
        tenantId,
        sourceType: SourceType.QA,
        title: pairTitle,
        sourceUri: null,
        metadata: { question_length: pair.question.length, answer_length: pair.answer.length },
      });
      documentIds.push(document.id);

      const event: IngestionQaEvent = {
        type: 'qa',
        document_id: document.id,
        tenant_id: tenantId,
        question: pair.question,
        answer: pair.answer,
      };
      await this.publishEvent(event);
    }

    return { document_ids: documentIds, status: 'pending' };
  }

  async listDocuments(
    tenantId: string,
    opts: {
      status?: import('@chat-assistant/contracts').DocumentStatusType;
      sourceType?: SourceTypeType;
      limit: number;
      cursor?: string;
    },
  ): Promise<ListDocumentsResponse> {
    const { documents, nextCursor } = await this.repo.listDocuments(tenantId, opts);
    return { documents, next_cursor: nextCursor };
  }

  async getDocument(tenantId: string, id: string): Promise<DocumentWithChunks | null> {
    const document = await this.repo.findDocumentById(tenantId, id);
    if (!document) return null;
    const chunks = await this.repo.listChunksForDocument(tenantId, id);
    return { ...document, chunks };
  }

  async deleteDocument(tenantId: string, id: string): Promise<boolean> {
    return this.repo.deleteDocument(tenantId, id);
  }

  // ---------------------------------------------------------------------------
  // Internal
  // ---------------------------------------------------------------------------

  private async publishEvent(event: IngestionJobEvent): Promise<void> {
    const subject = this.subjectFor(event);
    const kind = event.type;
    try {
      await this.nats.publish(subject, event);
      this.metrics.kbIngestTotal.inc({ kind, outcome: 'success' });
      this.logger.debug({ subject, document_id: event.document_id }, 'kb.event.published');
    } catch (err) {
      this.metrics.kbIngestTotal.inc({ kind, outcome: 'error' });
      this.logger.error(
        { err: (err as Error).message, subject, document_id: event.document_id },
        'kb.event.publish.failed',
      );
      throw new DomainError(ErrorCode.SERVICE_UNAVAILABLE, 'Failed to enqueue ingestion job', {
        subject,
        document_id: event.document_id,
      });
    }
  }

  private subjectFor(event: IngestionJobEvent): string {
    switch (event.type) {
      case 'file':
        return NATS_SUBJECTS.ingestionFile;
      case 'url':
        return NATS_SUBJECTS.ingestionUrl;
      case 'qa':
        return NATS_SUBJECTS.ingestionQa;
    }
  }
}
