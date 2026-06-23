import { Injectable } from '@nestjs/common';
import { ConversationsRepository } from './conversations.repository.js';
import type {
  Conversation,
  ConversationWithMessages,
  CreateConversationRequest,
  ListConversationsQuery,
  ListConversationsResponse,
} from '@chat-assistant/contracts';

@Injectable()
export class ConversationsService {
  constructor(private readonly repo: ConversationsRepository) {}

  async create(tenantId: string, input: CreateConversationRequest): Promise<Conversation> {
    const title = input.title ?? input.external_user_id;
    return this.repo.create({ ...input, tenantId, title });
  }

  async list(tenantId: string, query: ListConversationsQuery): Promise<ListConversationsResponse> {
    const { conversations, nextCursor } = await this.repo.list(tenantId, {
      externalUserId: query.external_user_id,
      channel: query.channel,
      limit: query.limit,
      cursor: query.cursor,
    });
    return { conversations, next_cursor: nextCursor };
  }

  async getById(tenantId: string, id: string): Promise<ConversationWithMessages | null> {
    const result = await this.repo.getWithMessages(tenantId, id);
    if (!result) return null;
    return { ...result.conversation, messages: result.messages };
  }

  async delete(tenantId: string, id: string): Promise<boolean> {
    return this.repo.delete(tenantId, id);
  }
}
