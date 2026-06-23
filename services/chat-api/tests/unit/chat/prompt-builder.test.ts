import { buildPrompt } from '../../../src/chat/prompt-builder.js';
import type { Tenant, Message, RetrievedChunk } from '@chat-assistant/contracts';
import { MessageRole } from '@chat-assistant/contracts';

function tenant(overrides: Partial<Tenant> = {}): Tenant {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'test',
    name: 'Test',
    plan: 'free' as const,
    llm_provider: 'openai' as const,
    llm_model: 'gpt-4o-mini',
    embedding_model: 'text-embedding-3-small',
    system_prompt: 'You are a helpful bot.',
    settings: {},
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function chunk(overrides: Partial<RetrievedChunk> = {}): RetrievedChunk {
  return {
    chunk_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    document_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    document_title: 'Doc',
    content: 'Content',
    snippet: 'Snippet',
    score: 0.9,
    metadata: {},
    ...overrides,
  };
}

function msg(role: Message['role'], content: string): Message {
  return {
    id: '00000000-0000-4000-8000-000000000000',
    tenant_id: '11111111-1111-4111-8111-111111111111',
    conversation_id: '22222222-2222-4222-8222-222222222222',
    role,
    content,
    citations: null,
    token_count: null,
    created_at: '2026-01-01T00:00:00Z',
  };
}

describe('chat/prompt-builder', () => {
  it('uses tenant system prompt', () => {
    const result = buildPrompt({
      tenant: tenant(),
      userMessage: 'hello',
      chunks: [],
      history: [],
    });
    expect(result.system).toContain('You are a helpful bot.');
  });

  it('falls back to default system prompt', () => {
    const result = buildPrompt({
      tenant: tenant({ system_prompt: null }),
      userMessage: 'hello',
      chunks: [],
      history: [],
    });
    expect(result.system).toContain('You are a helpful assistant');
  });

  it('includes retrieved context when chunks provided', () => {
    const result = buildPrompt({
      tenant: tenant(),
      userMessage: 'pricing?',
      chunks: [chunk({ document_title: 'Pricing', snippet: '$10/mo' })],
      history: [],
    });
    expect(result.system).toContain('Pricing');
    expect(result.system).toContain('$10/mo');
    expect(result.contextCitations).toHaveLength(1);
    expect(result.contextCitations[0].document_title).toBe('Pricing');
  });

  it('omits context block when no chunks', () => {
    const result = buildPrompt({
      tenant: tenant(),
      userMessage: 'hi',
      chunks: [],
      history: [],
    });
    expect(result.system).not.toContain('retrieved knowledge-base context');
    expect(result.contextCitations).toHaveLength(0);
  });

  it('appends user message as last history entry', () => {
    const result = buildPrompt({
      tenant: tenant(),
      userMessage: 'current question',
      chunks: [],
      history: [msg(MessageRole.USER, 'previous'), msg(MessageRole.ASSISTANT, 'answer')],
    });
    expect(result.history).toHaveLength(3);
    expect(result.history[2]).toEqual({ role: 'user', content: 'current question' });
  });
});
