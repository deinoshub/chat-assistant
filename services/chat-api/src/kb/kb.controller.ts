import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ALLOWED_FILE_MIME_TYPES,
  MAX_FILE_BYTES,
  FileUploadResponseSchema,
  QaIngestRequestSchema,
  UrlsRequestSchema,
  ListDocumentsQuerySchema,
  type FileUploadResponse,
  type QaIngestRequest,
  type UrlsRequest,
  type ListDocumentsQuery,
} from '@chat-assistant/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { KbService } from './kb.service.js';
import { requireTenantContext } from '../auth/tenant-context.js';
import { DomainError } from '../common/filter/all-exceptions.filter.js';
import { ErrorCode } from '@chat-assistant/contracts';

const MB = 1024 * 1024;

@Controller('v1/kb')
export class KbController {
  constructor(private readonly kb: KbService) {}

  /**
   * Upload a file for ingestion.
   *
   * Accepted MIME types: PDF, DOCX, TXT, MD, HTML.
   * Max size: 50 MB.
   */
  @Post('files')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1 },
    }),
  )
  async uploadFile(@UploadedFile() file: Express.Multer.File): Promise<FileUploadResponse> {
    const ctx = requireTenantContext();

    if (!file) {
      throw new BadRequestException('Missing "file" field in multipart form-data');
    }
    if (!(ALLOWED_FILE_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      throw new DomainError(ErrorCode.VALIDATION_ERROR, `Unsupported MIME type: ${file.mimetype}`, {
        allowed: ALLOWED_FILE_MIME_TYPES,
      });
    }

    const result = await this.kb.ingestFile({
      tenantId: ctx.tenantId,
      file: {
        originalname: file.originalname,
        mimetype: file.mimetype,
        buffer: file.buffer,
        size: file.size,
      },
    });
    return FileUploadResponseSchema.parse(result);
  }

  /**
   * Enqueue one or more URLs for crawl + ingestion.
   */
  @Post('urls')
  @HttpCode(HttpStatus.ACCEPTED)
  async ingestUrls(
    @Body(new ZodPipe(UrlsRequestSchema))
    body: UrlsRequest,
  ) {
    const ctx = requireTenantContext();
    return this.kb.ingestUrls(ctx.tenantId, body.urls, body.title_prefix);
  }

  /**
   * Enqueue one Q&A pair (or batch) for ingestion. Each pair becomes a separate document.
   */
  @Post('qa')
  @HttpCode(HttpStatus.ACCEPTED)
  async ingestQa(
    @Body(new ZodPipe(QaIngestRequestSchema))
    body: QaIngestRequest,
  ) {
    const ctx = requireTenantContext();
    return this.kb.ingestQa(ctx.tenantId, body.qa, body.title);
  }

  /**
   * List documents (tenant-scoped, filterable by status / source_type).
   */
  @Get('documents')
  async list(@Query(new ZodPipe(ListDocumentsQuerySchema)) query: ListDocumentsQuery) {
    const ctx = requireTenantContext();
    return this.kb.listDocuments(ctx.tenantId, {
      status: query.status,
      sourceType: query.source_type,
      limit: query.limit,
      cursor: query.cursor,
    });
  }

  /**
   * Get one document with its chunks.
   */
  @Get('documents/:id')
  async getOne(@Param('id') id: string) {
    const ctx = requireTenantContext();
    const doc = await this.kb.getDocument(ctx.tenantId, id);
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }

  /**
   * Delete a document (cascades to chunks via FK).
   */
  @Delete('documents/:id')
  async delete(@Param('id') id: string) {
    const ctx = requireTenantContext();
    const deleted = await this.kb.deleteDocument(ctx.tenantId, id);
    if (!deleted) throw new NotFoundException('Document not found');
    return { deleted: true };
  }
}
