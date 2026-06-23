import { Injectable, Inject } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import type {
  ChatRequest,
  ChatResponse,
  Citation,
  Conversation,
  Message,
  RetrievedChunk,
  Tenant,
} from '@chat-assistant/contracts';
import { MessageRole, ErrorCode } from '@chat-assistant/contracts';
import { LlmService } from '../llm/llm.service.js';
import { RetrievalClientService } from '../retrieval/retrieval-client.service.js';
import { ConversationsRepository } from '../conversations/conversations.repository.js';
import { buildPrompt } from './prompt-builder.js';
import { DomainError } from '../common/filter/all-exceptions.filter.js';
import { estimateTokens, estimateMessagesTokens } from '../llm/token-counter.js';
import type { FinishReason } from '../llm/llm.types.js';
import { MetricsService } from '../observability/metrics.service.js';

export interface StreamHandle {
  conversationId: string;
  model: string;
  /** Token delta events. */
  events: AsyncIterable<{ type: 'token'; delta: string }>;
  /** Resolves to final content + usage + finish reason after stream ends. */
  final: Promise<{
    content: string;
    finishReason: FinishReason;
    usage: { promptTokens: number; completionTokens: number } | null;
  }>;
  /** Persist the assistant message after streaming. */
  persist: (content: string, tokenCount: number | null) => Promise<Message>;
}

@Injectable()
export class ChatService {
  constructor(
    private readonly llm: LlmService,
    private readonly retrieval: RetrievalClientService,
    private readonly repo: ConversationsRepository,
    private readonly metrics: MetricsService,
    @Inject(Logger) private readonly logger: Logger,
  ) {}

  /**
   * Non-streaming chat response.
   */
  async complete(tenant: Tenant, request: ChatRequest): Promise<ChatResponse> {
    const { conversation, prompt } = await this.prepareTurn(tenant, request);
    const model = `${tenant.llm_provider}/${tenant.llm_model}`;

    const streamResult = await this.llm.streamChat({
      systemPrompt: prompt.system,
      messages: prompt.history,
      temperature: tenant.settings?.temperature,
      maxTokens: tenant.settings?.max_tokens,
    });

    this.recordChatStart(tenant, request);

    const contentParts: string[] = [];
    for await (const event of streamResult.events) {
      if (event.type === 'token') contentParts.push(event.delta);
    }
    const content = contentParts.join('');
    const final = await streamResult.final;

    this.recordTokens(tenant, final.usage);

    const tokenCount = this.estimateTokenCount(prompt, content, final.usage);
    const citations = this.mapCitations(prompt.contextCitations);

    const assistantMessage = await this.persistAssistantMessage({
      tenantId: tenant.id,
      conversationId: conversation.id,
      content,
      citations,
      tokenCount,
    });

    return {
      conversation_id: conversation.id,
      message_id: assistantMessage.id,
      content,
      citations,
      token_count: assistantMessage.token_count,
      model,
      finish_reason: final.finishReason === 'other' ? 'error' : final.finishReason,
    };
  }

  /**
   * Streaming chat response.
   */
  async createStream(tenant: Tenant, request: ChatRequest): Promise<StreamHandle> {
    const { conversation, prompt } = await this.prepareTurn(tenant, request);
    const model = `${tenant.llm_provider}/${tenant.llm_model}`;

    const streamResult = await this.llm.streamChat({
      systemPrompt: prompt.system,
      messages: prompt.history,
      temperature: tenant.settings?.temperature,
      maxTokens: tenant.settings?.max_tokens,
    });

    this.recordChatStart(tenant, request);

    const contentParts: string[] = [];
    const events = (async function* () {
      for await (const event of streamResult.events) {
        if (event.type === 'token') {
          contentParts.push(event.delta);
          yield event;
        }
      }
    })();

    const final = streamResult.final.then((final) => {
      this.recordTokens(tenant, final.usage);
      return {
        content: contentParts.join(''),
        finishReason: final.finishReason,
        usage: final.usage,
      };
    });

    return {
      conversationId: conversation.id,
      model,
      events,
      final,
      persist: (content, tokenCount) =>
        this.persistAssistantMessage({
          tenantId: tenant.id,
          conversationId: conversation.id,
          content,
          citations: this.mapCitations(prompt.contextCitations),
          tokenCount,
        }),
    };
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  private async prepareTurn(
    tenant: Tenant,
    request: ChatRequest,
  ): Promise<{ conversation: Conversation; prompt: ReturnType<typeof buildPrompt> }> {
    const conversation = await this.getOrCreateConversation(tenant.id, request);

    const result = await this.repo.getWithMessages(tenant.id, conversation.id, { limit: 20 });
    const messages = result?.messages ?? [];

    await this.repo.insertMessage({
      tenantId: tenant.id,
      conversationId: conversation.id,
      role: MessageRole.USER,
      content: request.message,
      citations: null,
      tokenCount: estimateTokens(request.message).tokens,
    });
    await this.repo.touch(tenant.id, conversation.id);

    let chunks: RetrievedChunk[] = [];
    try {
      const retrieved = await this.retrieval.retrieve({
        tenant_id: tenant.id,
        query: request.message,
        top_k: tenant.settings?.top_k ?? 5,
        rerank: true,
        document_ids: [],
      });
      chunks = retrieved.chunks;
    } catch (err) {
      this.logger.warn(
        { err: (err as Error).message, tenantId: tenant.id, conversationId: conversation.id },
        'chat.retrieval.degraded',
      );
    }

    const prompt = buildPrompt({
      tenant,
      userMessage: request.message,
      chunks,
      history: messages,
    });

    return { conversation, prompt };
  }

  private async getOrCreateConversation(
    tenantId: string,
    request: ChatRequest,
  ): Promise<Conversation> {
    if (request.conversation_id) {
      const existing = await this.repo.findById(tenantId, request.conversation_id);
      if (!existing) {
        throw new DomainError(ErrorCode.NOT_FOUND, 'Conversation not found');
      }
      return existing;
    }

    const title = request.message.slice(0, 80);
    return this.repo.create({
      tenantId,
      external_user_id: request.external_user_id,
      channel: request.channel,
      title,
      metadata: {},
    });
  }

  private async persistAssistantMessage(params: {
    tenantId: string;
    conversationId: string;
    content: string;
    citations: Citation[];
    tokenCount: number | null;
  }): Promise<Message> {
    const message = await this.repo.insertMessage({
      tenantId: params.tenantId,
      conversationId: params.conversationId,
      role: MessageRole.ASSISTANT,
      content: params.content,
      citations: params.citations,
      tokenCount: params.tokenCount,
    });
    await this.repo.touch(params.tenantId, params.conversationId);
    return message;
  }

  private mapCitations(
    contextCitations: {
      document_id: string;
      chunk_id: string;
      document_title: string;
      snippet: string;
      score: number;
    }[],
  ): Citation[] {
    return contextCitations.map((c) => ({
      document_id: c.document_id,
      chunk_id: c.chunk_id,
      document_title: c.document_title,
      snippet: c.snippet,
      score: c.score,
    }));
  }

  private estimateTokenCount(
    prompt: ReturnType<typeof buildPrompt>,
    content: string,
    usage: { promptTokens: number; completionTokens: number } | null,
  ): number {
    if (usage) {
      return usage.promptTokens + usage.completionTokens;
    }
    return (
      estimateTokens(prompt.system).tokens +
      estimateMessagesTokens(prompt.history) +
      estimateTokens(content).tokens
    );
  }

  private recordChatStart(tenant: Tenant, request: ChatRequest): void {
    const stream = request.stream === false ? 'false' : 'true';
    this.metrics.chatMessagesTotal.inc({ tenant_plan: tenant.plan, stream });
  }

  private recordTokens(
    tenant: Tenant,
    usage: { promptTokens: number; completionTokens: number } | null,
  ): void {
    if (!usage) return;
    this.metrics.chatTokensTotal.inc(
      { tenant_plan: tenant.plan, kind: 'prompt' },
      usage.promptTokens,
    );
    this.metrics.chatTokensTotal.inc(
      { tenant_plan: tenant.plan, kind: 'completion' },
      usage.completionTokens,
    );
  }
}
