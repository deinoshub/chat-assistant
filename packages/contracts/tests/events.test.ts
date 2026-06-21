import {
  IngestionJobEventSchema,
  IngestionFileEventSchema,
  IngestionUrlEventSchema,
  IngestionQaEventSchema,
  DocumentResultEventSchema,
  DocumentReadyEventSchema,
  DocumentFailedEventSchema,
  NATS_SUBJECTS,
  NATS_STREAMS,
} from '../src/index';

const VALID_UUID = '11111111-2222-4333-8444-555555555555';

describe('events/ingestion — discriminated union', () => {
  it('parses a file event', () => {
    const ev = {
      type: 'file' as const,
      document_id: VALID_UUID,
      tenant_id: VALID_UUID,
      path: '/uploads/foo.pdf',
      mime_type: 'application/pdf',
    };
    const parsed = IngestionJobEventSchema.parse(ev);
    expect(parsed.type).toBe('file');
    if (parsed.type !== 'file') throw new Error('narrowed wrong');
    expect(IngestionFileEventSchema.parse(parsed).path).toBe('/uploads/foo.pdf');
  });

  it('parses a url event', () => {
    const ev = {
      type: 'url' as const,
      document_id: VALID_UUID,
      tenant_id: VALID_UUID,
      url: 'https://example.com/docs',
    };
    const parsed = IngestionJobEventSchema.parse(ev);
    expect(parsed.type).toBe('url');
    if (parsed.type !== 'url') throw new Error('narrowed wrong');
    expect(IngestionUrlEventSchema.parse(parsed).url).toBe('https://example.com/docs');
  });

  it('parses a qa event', () => {
    const ev = {
      type: 'qa' as const,
      document_id: VALID_UUID,
      tenant_id: VALID_UUID,
      question: 'Q?',
      answer: 'A.',
    };
    const parsed = IngestionJobEventSchema.parse(ev);
    expect(parsed.type).toBe('qa');
    if (parsed.type !== 'qa') throw new Error('narrowed wrong');
    expect(IngestionQaEventSchema.parse(parsed).answer).toBe('A.');
  });

  it('rejects unknown event type', () => {
    expect(() =>
      IngestionJobEventSchema.parse({
        type: 'sms',
        document_id: VALID_UUID,
        tenant_id: VALID_UUID,
      }),
    ).toThrow();
  });

  it('rejects file event without path', () => {
    expect(() =>
      IngestionJobEventSchema.parse({
        type: 'file',
        document_id: VALID_UUID,
        tenant_id: VALID_UUID,
        mime_type: 'application/pdf',
      }),
    ).toThrow();
  });

  it('rejects url event with non-url', () => {
    expect(() =>
      IngestionJobEventSchema.parse({
        type: 'url',
        document_id: VALID_UUID,
        tenant_id: VALID_UUID,
        url: 'not-a-url',
      }),
    ).toThrow();
  });
});

describe('events/ingestion — result events', () => {
  it('parses a ready event', () => {
    const ev = {
      type: 'ready' as const,
      document_id: VALID_UUID,
      tenant_id: VALID_UUID,
      chunk_count: 12,
      duration_ms: 1234,
    };
    expect(DocumentResultEventSchema.parse(ev).type).toBe('ready');
    expect(DocumentReadyEventSchema.parse(ev).chunk_count).toBe(12);
  });

  it('parses a failed event', () => {
    const ev = {
      type: 'failed' as const,
      document_id: VALID_UUID,
      tenant_id: VALID_UUID,
      error: 'pdf parse error',
      attempts: 3,
    };
    expect(DocumentResultEventSchema.parse(ev).type).toBe('failed');
    expect(DocumentFailedEventSchema.parse(ev).attempts).toBe(3);
  });
});

describe('events/ingestion — NATS constants', () => {
  it('exposes the expected subjects', () => {
    expect(NATS_SUBJECTS.ingestionFile).toBe('kb.ingest.file');
    expect(NATS_SUBJECTS.ingestionUrl).toBe('kb.ingest.url');
    expect(NATS_SUBJECTS.ingestionQa).toBe('kb.ingest.qa');
    expect(NATS_SUBJECTS.documentReady).toBe('kb.document.ready');
    expect(NATS_SUBJECTS.documentFailed).toBe('kb.document.failed');
  });

  it('exposes the expected stream names', () => {
    expect(NATS_STREAMS.kbIngest).toBe('KB_INGEST');
    expect(NATS_STREAMS.kbEvents).toBe('KB_EVENTS');
  });
});
