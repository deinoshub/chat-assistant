import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type {
  KbDocument,
  KbChunk,
  SourceTypeType,
  DocumentStatusType,
} from '@chat-assistant/contracts';

interface KbDocumentRow {
  [key: string]: unknown;
  id: string;
  tenant_id: string;
  source_type: string;
  title: string;
  source_uri: string | null;
  status: string;
  error: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

interface KbChunkRow {
  [key: string]: unknown;
  id: string;
  tenant_id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  token_count: number | null;
  metadata: Record<string, unknown>;
  created_at: Date;
}

@Injectable()
export class KbRepository {
  constructor(private readonly db: DatabaseService) {}

  async createDocument(params: {
    tenantId: string;
    sourceType: SourceTypeType;
    title: string;
    sourceUri: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<KbDocument> {
    const result = await this.db.query<KbDocumentRow>(
      `INSERT INTO kb_documents (tenant_id, source_type, title, source_uri, status, metadata)
       VALUES ($1, $2, $3, $4, 'pending', $5)
       RETURNING *`,
      [params.tenantId, params.sourceType, params.title, params.sourceUri, params.metadata ?? {}],
    );
    return this.mapDocument(result.rows[0]);
  }

  async findDocumentById(tenantId: string, id: string): Promise<KbDocument | null> {
    const result = await this.db.query<KbDocumentRow>(
      `SELECT * FROM kb_documents WHERE tenant_id = $1 AND id = $2`,
      [tenantId, id],
    );
    return result.rows[0] ? this.mapDocument(result.rows[0]) : null;
  }

  async listDocuments(
    tenantId: string,
    opts: {
      status?: DocumentStatusType;
      sourceType?: SourceTypeType;
      limit: number;
      cursor?: string;
    },
  ): Promise<{ documents: KbDocument[]; nextCursor: string | null }> {
    const params: unknown[] = [tenantId];
    const filters: string[] = ['tenant_id = $1'];

    if (opts.status) {
      params.push(opts.status);
      filters.push(`status = $${params.length}`);
    }
    if (opts.sourceType) {
      params.push(opts.sourceType);
      filters.push(`source_type = $${params.length}`);
    }
    if (opts.cursor) {
      params.push(opts.cursor);
      filters.push(
        `updated_at < (SELECT updated_at FROM kb_documents WHERE id = $${params.length})`,
      );
    }

    const sql = `
      SELECT *
      FROM kb_documents
      WHERE ${filters.join(' AND ')}
      ORDER BY updated_at DESC
      LIMIT $${params.length + 1}
    `;
    params.push(opts.limit + 1);

    const result = await this.db.query<KbDocumentRow>(sql, params);
    const hasMore = result.rows.length > opts.limit;
    const rows = hasMore ? result.rows.slice(0, opts.limit) : result.rows;
    const nextCursor = hasMore ? (rows[rows.length - 1]?.id ?? null) : null;

    return { documents: rows.map(this.mapDocument), nextCursor };
  }

  async deleteDocument(tenantId: string, id: string): Promise<boolean> {
    const result = await this.db.query<{ id: string }>(
      `DELETE FROM kb_documents WHERE tenant_id = $1 AND id = $2 RETURNING id`,
      [tenantId, id],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async listChunksForDocument(tenantId: string, documentId: string): Promise<KbChunk[]> {
    const result = await this.db.query<KbChunkRow>(
      `SELECT id, tenant_id, document_id, chunk_index, content, token_count, metadata, created_at
       FROM kb_chunks
       WHERE tenant_id = $1 AND document_id = $2
       ORDER BY chunk_index ASC`,
      [tenantId, documentId],
    );
    return result.rows.map(this.mapChunk);
  }

  private mapDocument(row: KbDocumentRow): KbDocument {
    return {
      id: row.id,
      tenant_id: row.tenant_id,
      source_type: row.source_type as KbDocument['source_type'],
      title: row.title,
      source_uri: row.source_uri,
      status: row.status as KbDocument['status'],
      error: row.error,
      metadata: row.metadata,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  private mapChunk(row: KbChunkRow): KbChunk {
    return {
      id: row.id,
      tenant_id: row.tenant_id,
      document_id: row.document_id,
      chunk_index: row.chunk_index,
      content: row.content,
      token_count: row.token_count,
      metadata: row.metadata,
      created_at: row.created_at.toISOString(),
    };
  }
}
