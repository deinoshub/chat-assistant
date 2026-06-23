import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ConversationsService } from './conversations.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import {
  CreateConversationRequestSchema,
  ListConversationsQuerySchema,
} from '@chat-assistant/contracts';
import type { CreateConversationRequest, ListConversationsQuery } from '@chat-assistant/contracts';
import { requireTenantContext } from '../auth/tenant-context.js';

@Controller('v1/conversations')
export class ConversationsController {
  constructor(private readonly service: ConversationsService) {}

  @Get()
  async list(
    @Query(new ZodPipe(ListConversationsQuerySchema))
    query: ListConversationsQuery,
  ) {
    const ctx = requireTenantContext();
    return this.service.list(ctx.tenantId, query);
  }

  @Post()
  async create(
    @Body(new ZodPipe(CreateConversationRequestSchema))
    body: CreateConversationRequest,
  ) {
    const ctx = requireTenantContext();
    return this.service.create(ctx.tenantId, body);
  }

  @Get(':id')
  async getById(@Param('id') id: string) {
    const ctx = requireTenantContext();
    const conv = await this.service.getById(ctx.tenantId, id);
    if (!conv) throw new NotFoundException('Conversation not found');
    return conv;
  }

  @Delete(':id')
  async delete(@Param('id') id: string) {
    const ctx = requireTenantContext();
    const deleted = await this.service.delete(ctx.tenantId, id);
    if (!deleted) throw new NotFoundException('Conversation not found');
    return { deleted: true };
  }
}
