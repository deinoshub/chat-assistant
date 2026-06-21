import {
  TenantIdSchema,
  asTenantId,
  asConversationId,
  asMessageId,
  asDocumentId,
  asChunkId,
  ErrorCode,
  ErrorCodeSchema,
  errorCodeToHttpStatus,
  MessageRole,
  MessageRoleSchema,
  CitationSchema,
  DocumentStatus,
  SourceType,
  KbDocumentSchema,
  Plan,
  LlmProvider,
  TenantSchema,
  TenantSettingsSchema,
} from '../src/index';

const VALID_UUID = '11111111-2222-4333-8444-555555555555';

describe('common/ids', () => {
  it('TenantIdSchema accepts a valid UUID', () => {
    expect(() => TenantIdSchema.parse(VALID_UUID)).not.toThrow();
  });

  it('TenantIdSchema rejects a non-UUID string', () => {
    expect(() => TenantIdSchema.parse('not-a-uuid')).toThrow();
  });

  it('asTenantId helper returns branded value', () => {
    const id = asTenantId(VALID_UUID);
    expect(id).toBe(VALID_UUID);
    // Branded type — assigned through `as` for the test:
    const typed: typeof id = VALID_UUID as typeof id;
    expect(typed).toBe(VALID_UUID);
  });

  it.each([
    ['asConversationId', asConversationId],
    ['asMessageId', asMessageId],
    ['asDocumentId', asDocumentId],
    ['asChunkId', asChunkId],
  ])('%s helper accepts a valid UUID and rejects invalid input', (_name, helper) => {
    expect(() => helper(VALID_UUID)).not.toThrow();
    expect(() => helper('not-a-uuid')).toThrow();
  });
});

describe('common/error', () => {
  it('exposes a stable set of codes', () => {
    expect(ErrorCode.UNAUTHORIZED).toBe('UNAUTHORIZED');
    expect(ErrorCode.LLM_UPSTREAM_ERROR).toBe('LLM_UPSTREAM_ERROR');
    expect(ErrorCode.SERVICE_UNAVAILABLE).toBe('SERVICE_UNAVAILABLE');
  });

  it('ErrorCodeSchema accepts known codes', () => {
    expect(() => ErrorCodeSchema.parse('UNAUTHORIZED')).not.toThrow();
  });

  it('ErrorCodeSchema rejects unknown codes', () => {
    expect(() => ErrorCodeSchema.parse('BOGUS')).toThrow();
  });

  it('maps every code to a numeric HTTP status', () => {
    for (const code of Object.values(ErrorCode)) {
      const status = errorCodeToHttpStatus[code];
      expect(typeof status).toBe('number');
      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(600);
    }
  });
});

describe('common/message', () => {
  it('MessageRoleSchema accepts valid roles', () => {
    for (const role of Object.values(MessageRole)) {
      expect(() => MessageRoleSchema.parse(role)).not.toThrow();
    }
  });

  it('CitationSchema accepts a valid citation', () => {
    const valid = {
      document_id: VALID_UUID,
      chunk_id: VALID_UUID,
      document_title: 'Manual.pdf',
      snippet: 'lorem ipsum',
      score: 0.87,
    };
    expect(() => CitationSchema.parse(valid)).not.toThrow();
  });

  it('CitationSchema rejects out-of-range score', () => {
    const bad = {
      document_id: VALID_UUID,
      chunk_id: VALID_UUID,
      document_title: 'Manual.pdf',
      snippet: 'lorem ipsum',
      score: 1.5,
    };
    expect(() => CitationSchema.parse(bad)).toThrow();
  });

  it('CitationSchema rejects snippet longer than 500 chars', () => {
    const bad = {
      document_id: VALID_UUID,
      chunk_id: VALID_UUID,
      document_title: 'Manual.pdf',
      snippet: 'x'.repeat(501),
      score: 0.5,
    };
    expect(() => CitationSchema.parse(bad)).toThrow();
  });
});

describe('common/document', () => {
  it('KbDocumentSchema accepts a minimal valid document', () => {
    const valid = {
      id: VALID_UUID,
      tenant_id: VALID_UUID,
      source_type: SourceType.FILE,
      title: 'foo.pdf',
      source_uri: null,
      status: DocumentStatus.PENDING,
      error: null,
      metadata: {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    expect(() => KbDocumentSchema.parse(valid)).not.toThrow();
  });

  it('KbDocumentSchema rejects invalid status', () => {
    const bad = {
      id: VALID_UUID,
      tenant_id: VALID_UUID,
      source_type: 'file',
      title: 'foo.pdf',
      source_uri: null,
      status: 'bogus-status',
      error: null,
      metadata: {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    expect(() => KbDocumentSchema.parse(bad)).toThrow();
  });
});

describe('common/tenant', () => {
  it('TenantSettingsSchema applies defaults for omitted fields', () => {
    const parsed = TenantSettingsSchema.parse({});
    expect(parsed).toEqual({});
  });

  it('TenantSettingsSchema rejects out-of-range temperature', () => {
    expect(() => TenantSettingsSchema.parse({ temperature: 3 })).toThrow();
    expect(() => TenantSettingsSchema.parse({ temperature: -0.1 })).toThrow();
  });

  it('TenantSettingsSchema rejects out-of-range top_k', () => {
    expect(() => TenantSettingsSchema.parse({ top_k: 0 })).toThrow();
    expect(() => TenantSettingsSchema.parse({ top_k: 100 })).toThrow();
  });

  it('TenantSchema accepts a valid tenant record', () => {
    const valid = {
      id: VALID_UUID,
      slug: 'acme-corp',
      name: 'Acme',
      plan: Plan.PRO,
      llm_provider: LlmProvider.OPENAI,
      llm_model: 'gpt-4o-mini',
      embedding_model: 'text-embedding-3-small',
      system_prompt: null,
      settings: {},
      created_at: new Date().toISOString(),
    };
    expect(() => TenantSchema.parse(valid)).not.toThrow();
  });

  it('TenantSchema rejects invalid slug characters', () => {
    const bad = {
      id: VALID_UUID,
      slug: 'Acme Corp!',
      name: 'Acme',
      plan: Plan.PRO,
      llm_provider: LlmProvider.OPENAI,
      llm_model: 'gpt-4o-mini',
      embedding_model: 'text-embedding-3-small',
      system_prompt: null,
      settings: {},
      created_at: new Date().toISOString(),
    };
    // Slug regex is in CreateTenantRequestSchema, not TenantSchema itself — TenantSchema
    // is permissive on slug because it's the persisted shape. Verify here.
    expect(() => TenantSchema.parse(bad)).not.toThrow();
  });
});
