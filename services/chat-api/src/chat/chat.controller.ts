import { Body, Controller, Inject, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import { Logger } from 'nestjs-pino';
import type { Tenant, ChatResponse } from '@chat-assistant/contracts';
import { ChatRequestSchema, type ChatRequest } from '@chat-assistant/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { ChatService } from './chat.service.js';
import { requireTenantContext } from '../auth/tenant-context.js';
import { ErrorCode } from '@chat-assistant/contracts';
import { DomainError } from '../common/filter/all-exceptions.filter.js';

function sseLine(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Chat endpoint — POST /v1/chat.
 *
 * - `stream: true` (default): returns `text/event-stream` with start/token/done/error events.
 * - `stream: false`: returns the full ChatResponse JSON.
 */
@Controller('v1')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    @Inject(Logger) private readonly logger: Logger,
  ) {}

  @Post('chat')
  async handle(
    @Body(new ZodPipe(ChatRequestSchema))
    body: ChatRequest,
    @Res() res: Response,
  ): Promise<ChatResponse | void> {
    const ctx = requireTenantContext();
    const tenant: Tenant = {
      id: ctx.tenantId,
      slug: ctx.tenantSlug,
      name: ctx.tenantName,
      plan: ctx.plan,
      llm_provider: ctx.llmProvider,
      llm_model: ctx.llmModel,
      embedding_model: ctx.embeddingModel,
      system_prompt: ctx.systemPrompt,
      settings: ctx.settings as Tenant['settings'],
      created_at: new Date().toISOString(), // not needed for chat logic
    };

    if (body.stream === false) {
      return this.chat.complete(tenant, body);
    }

    const handle = await this.chat.createStream(tenant, body);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    // Start event with conversation_id but placeholder message_id.
    res.write(
      sseLine('start', {
        type: 'start',
        conversation_id: handle.conversationId,
        message_id: null,
        model: handle.model,
      }),
    );

    try {
      for await (const event of handle.events) {
        res.write(sseLine('token', { type: 'token', delta: event.delta }));
      }

      const final = await handle.final;
      const message = await handle.persist(
        final.content,
        final.usage ? final.usage.promptTokens + final.usage.completionTokens : null,
      );

      res.write(
        sseLine('done', {
          type: 'done',
          finish_reason: final.finishReason,
          citations: message.citations ?? [],
          token_count: message.token_count,
        }),
      );
      res.end();
    } catch (err) {
      this.logger.error(
        { err: err instanceof Error ? err.message : String(err), tenantId: tenant.id },
        'chat.controller.stream.error',
      );
      const code = err instanceof DomainError ? err.code : ErrorCode.INTERNAL;
      const message = err instanceof Error ? err.message : 'Stream failed';
      res.write(sseLine('error', { type: 'error', code, message }));
      res.end();
      return;
    }
  }
}
