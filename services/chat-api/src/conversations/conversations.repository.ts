import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { Conversation, Message, CreateConversationRequest } from '@chat-assistant/contracts';
import { MessageRole, type MessageRoleType } from '@chat-assistant/contracts';

interface ConversationRow {
  id: string;
  tenant_id: string;
  external_user_id: string;
  channel: string | null;
  title: string | null;
  summary: string | null;
  created_at: Date;
  updated_at: Date;
}

interface MessageRow {
  id: string;
  tenant_id: string;
  conversation_id: string;
  role: string;
  content: string;
  citations: unknown[] | null;
  token_count: number | null;
  created_at: Date;
}

@Injectable()
export class ConversationsRepository {
  constructor(private readonly db: DatabaseService) {}

  async create(
    params: CreateConversationRequest & { tenantId: string; title: string },
  ): Promise<Conversation> {
    const result = await this.db.query<ConversationRow>(
      `
        INSERT INTO conversations (tenant_id, external_user_id, channel, title, summary)
        VALUES ($1, $2, $3, $4, NULL)
        RETURNING *
      `,
      [params.tenantId, params.external_user_id, params.channel, params.title],
    );
    return this.mapConversation(result.rows[0]);
  }

  async findById(tenantId: string, id: string): Promise<Conversation | null> {
    const result = await this.db.query<ConversationRow>(
      `SELECT * FROM conversations WHERE tenant_id = $1 AND id = $2`,
      [tenantId, id],
    );
    return result.rows[0] ? this.mapConversation(result.rows[0]) : null;
  }

  async list(
    tenantId: string,
    opts: { externalUserId?: string; channel?: string | null; limit: number; cursor?: string },
  ): Promise<{ conversations: Conversation[]; nextCursor: string | null }> {
    const params: unknown[] = [tenantId];
    const filters: string[] = ['tenant_id = $1'];

    if (opts.externalUserId) {
      params.push(opts.externalUserId);
      filters.push(`external_user_id = $${params.length}`);
    }
    if (opts.channel !== undefined) {
      if (opts.channel === null) {
        filters.push('channel IS NULL');
      } else {
        params.push(opts.channel);
        filters.push(`channel = $${params.length}`);
      }
    }
    if (opts.cursor) {
      params.push(opts.cursor);
      filters.push(
        `updated_at < (SELECT updated_at FROM conversations WHERE id = $${params.length})`,
      );
    }

    const sql = `
      SELECT *
      FROM conversations
      WHERE ${filters.join(' AND ')}
      ORDER BY updated_at DESC
      LIMIT $${params.length + 1}
    `;
    params.push(opts.limit + 1);

    const result = await this.db.query<ConversationRow>(sql, params);
    const hasMore = result.rows.length > opts.limit;
    const rows = hasMore ? result.rows.slice(0, opts.limit) : result.rows;
    const nextCursor = hasMore ? (rows[rows.length - 1]?.id ?? null) : null;

    return { conversations: rows.map(this.mapConversation), nextCursor };
  }

  async getWithMessages(
    tenantId: string,
    id: string,
    opts?: { limit?: number },
  ): Promise<{ conversation: Conversation; messages: Message[] } | null> {
    const limit = opts?.limit ?? 100;
    const conv = await this.findById(tenantId, id);
    if (!conv) return null;

    const messages = await this.db.query<MessageRow>(
      `
        SELECT *
        FROM messages
        WHERE tenant_id = $1 AND conversation_id = $2
        ORDER BY created_at DESC
        LIMIT $3
      `,
      [tenantId, id, limit],
    );

    return { conversation: conv, messages: messages.rows.reverse().map(this.mapMessage) };
  }

  async delete(tenantId: string, id: string): Promise<boolean> {
    const result = await this.db.query<{ id: string }>(
      `DELETE FROM conversations WHERE tenant_id = $1 AND id = $2 RETURNING id`,
      [tenantId, id],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async updateTitle(tenantId: string, id: string, title: string): Promise<void> {
    await this.db.query(`UPDATE conversations SET title = $3 WHERE tenant_id = $1 AND id = $2`, [
      tenantId,
      id,
      title,
    ]);
  }

  async updateSummary(tenantId: string, id: string, summary: string): Promise<void> {
    await this.db.query(`UPDATE conversations SET summary = $3 WHERE tenant_id = $1 AND id = $2`, [
      tenantId,
      id,
      summary,
    ]);
  }

  async touch(tenantId: string, id: string): Promise<void> {
    await this.db.query(
      `UPDATE conversations SET updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
      [tenantId, id],
    );
  }

  async insertMessage(params: {
    tenantId: string;
    conversationId: string;
    role: MessageRoleType;
    content: string;
    citations: unknown[] | null;
    tokenCount: number | null;
  }): Promise<Message> {
    const result = await this.db.query<MessageRow>(
      `
        INSERT INTO messages (tenant_id, conversation_id, role, content, citations, token_count)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `,
      [
        params.tenantId,
        params.conversationId,
        params.role,
        params.content,
        params.citations,
        params.tokenCount,
      ],
    );
    return this.mapMessage(result.rows[0]);
  }

  private mapConversation(row: ConversationRow): Conversation {
    return {
      id: row.id,
      tenant_id: row.tenant_id,
      external_user_id: row.external_user_id,
      channel: row.channel,
      title: row.title,
      summary: row.summary,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  private mapMessage(row: MessageRow): Message {
    return {
      id: row.id,
      tenant_id: row.tenant_id,
      conversation_id: row.conversation_id,
      role: row.role as MessageRoleType,
      content: row.content,
      citations: (row.citations as Message['citations']) ?? null,
      token_count: row.token_count,
      created_at: row.created_at.toISOString(),
    };
  }
}
