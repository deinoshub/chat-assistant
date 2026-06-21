import {
  ChatRequestSchema,
  ChatSseEventSchema,
  RetrieveRequestSchema,
  RetrievedChunkSchema,
  ConversationSchema,
  ListConversationsQuerySchema,
  CreateConversationRequestSchema,
  UrlsRequestSchema,
  QaIngestRequestSchema,
  ApiKeySchema,
  CreateApiKeyResponseSchema,
  CreateTenantRequestSchema,
} from '../src/index';

const VALID_UUID = '11111111-2222-4333-8444-555555555555';

describe('api/chat', () => {
  it('ChatRequestSchema accepts a minimal valid request', () => {
    const valid = { external_user_id: 'user-1', message: 'hello' };
    expect(() => ChatRequestSchema.parse(valid)).not.toThrow();
  });

  it('ChatRequestSchema applies defaults', () => {
    const parsed = ChatRequestSchema.parse({ external_user_id: 'user-1', message: 'hello' });
    expect(parsed.stream).toBe(true);
    expect(parsed.channel).toBe(null);
    expect(parsed.metadata).toEqual({});
  });

  it('ChatRequestSchema rejects empty message', () => {
    expect(() => ChatRequestSchema.parse({ external_user_id: 'user-1', message: '' })).toThrow();
  });

  it('ChatRequestSchema rejects message > 32000 chars', () => {
    expect(() =>
      ChatRequestSchema.parse({ external_user_id: 'user-1', message: 'x'.repeat(32001) }),
    ).toThrow();
  });

  it('ChatSseEventSchema discriminates by type', () => {
    const start = {
      type: 'start',
      conversation_id: VALID_UUID,
      message_id: VALID_UUID,
      model: 'gpt-4o',
    };
    const token = { type: 'token', delta: 'hi' };
    const done = { type: 'done', finish_reason: 'stop', citations: [], token_count: 1 };
    const err = { type: 'error', code: 'INTERNAL', message: 'oops' };

    expect(ChatSseEventSchema.parse(start).type).toBe('start');
    expect(ChatSseEventSchema.parse(token).type).toBe('token');
    expect(ChatSseEventSchema.parse(done).type).toBe('done');
    expect(ChatSseEventSchema.parse(err).type).toBe('error');
  });

  it('ChatSseEventSchema rejects malformed event', () => {
    expect(() => ChatSseEventSchema.parse({ type: 'start', message_id: 'bad' })).toThrow();
  });
});

describe('api/retrieval', () => {
  it('RetrieveRequestSchema accepts a valid request', () => {
    const valid = { tenant_id: VALID_UUID, query: 'how do I reset password?' };
    expect(() => RetrieveRequestSchema.parse(valid)).not.toThrow();
  });

  it('RetrieveRequestSchema applies defaults', () => {
    const parsed = RetrieveRequestSchema.parse({ tenant_id: VALID_UUID, query: 'q' });
    expect(parsed.top_k).toBe(5);
    expect(parsed.rerank).toBe(true);
    expect(parsed.document_ids).toEqual([]);
  });

  it('RetrievedChunkSchema accepts a valid chunk', () => {
    const valid = {
      chunk_id: VALID_UUID,
      document_id: VALID_UUID,
      document_title: 'Manual',
      content: 'long content',
      snippet: 'short snippet',
      score: 0.5,
      metadata: {},
    };
    expect(() => RetrievedChunkSchema.parse(valid)).not.toThrow();
  });
});

describe('api/conversations', () => {
  it('ConversationSchema accepts a valid conversation', () => {
    const valid = {
      id: VALID_UUID,
      tenant_id: VALID_UUID,
      external_user_id: 'u1',
      channel: 'telegram',
      title: 'Help',
      summary: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    expect(() => ConversationSchema.parse(valid)).not.toThrow();
  });

  it('ListConversationsQuerySchema coerces limit from string', () => {
    const parsed = ListConversationsQuerySchema.parse({ limit: '25' });
    expect(parsed.limit).toBe(25);
    expect(typeof parsed.limit).toBe('number');
  });

  it('CreateConversationRequestSchema applies defaults', () => {
    const parsed = CreateConversationRequestSchema.parse({ external_user_id: 'u1' });
    expect(parsed.channel).toBe(null);
    expect(parsed.metadata).toEqual({});
  });
});

describe('api/kb', () => {
  it('UrlsRequestSchema rejects too many URLs', () => {
    const tooMany = { urls: Array.from({ length: 51 }, (_, i) => `https://example.com/${i}`) };
    expect(() => UrlsRequestSchema.parse(tooMany)).toThrow();
  });

  it('UrlsRequestSchema rejects invalid URL', () => {
    expect(() => UrlsRequestSchema.parse({ urls: ['not-a-url'] })).toThrow();
  });

  it('QaIngestRequestSchema accepts a single pair', () => {
    const valid = {
      title: 'Onboarding FAQ',
      qa: [{ question: 'How?', answer: 'Like this.' }],
    };
    expect(() => QaIngestRequestSchema.parse(valid)).not.toThrow();
  });

  it('QaIngestRequestSchema rejects empty qa array', () => {
    expect(() => QaIngestRequestSchema.parse({ title: 't', qa: [] })).toThrow();
  });

  it('QaIngestRequestSchema rejects too-large answer', () => {
    expect(() =>
      QaIngestRequestSchema.parse({
        title: 't',
        qa: [{ question: 'q', answer: 'x'.repeat(8001) }],
      }),
    ).toThrow();
  });
});

describe('api/tenants', () => {
  it('ApiKeySchema never contains hashed_key or plaintext', () => {
    const keys = ApiKeySchema.shape;
    expect(keys).not.toHaveProperty('hashed_key');
    expect(keys).not.toHaveProperty('plaintext_key');
  });

  it('CreateApiKeyResponseSchema requires plaintext_key matching ca_ pattern', () => {
    const valid = {
      id: VALID_UUID,
      tenant_id: VALID_UUID,
      label: 'prod',
      scopes: ['chat'],
      expires_at: null,
      last_used_at: null,
      created_at: new Date().toISOString(),
      plaintext_key: 'ca_live_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    };
    expect(() => CreateApiKeyResponseSchema.parse(valid)).not.toThrow();
  });

  it('CreateApiKeyResponseSchema rejects plaintext with wrong prefix', () => {
    const bad = {
      id: VALID_UUID,
      tenant_id: VALID_UUID,
      label: 'prod',
      scopes: ['chat'],
      expires_at: null,
      last_used_at: null,
      created_at: new Date().toISOString(),
      plaintext_key: 'sk_live_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    };
    expect(() => CreateApiKeyResponseSchema.parse(bad)).toThrow();
  });

  it('CreateTenantRequestSchema rejects slug with uppercase', () => {
    expect(() =>
      CreateTenantRequestSchema.parse({
        slug: 'Has-Upper',
        name: 'X',
        llm_provider: 'openai',
        llm_model: 'gpt-4o-mini',
        embedding_model: 'text-embedding-3-small',
      }),
    ).toThrow();
  });

  it('CreateTenantRequestSchema accepts a valid request', () => {
    const valid = {
      slug: 'acme-corp',
      name: 'Acme',
      llm_provider: 'openai',
      llm_model: 'gpt-4o-mini',
      embedding_model: 'text-embedding-3-small',
    };
    expect(() => CreateTenantRequestSchema.parse(valid)).not.toThrow();
  });
});
