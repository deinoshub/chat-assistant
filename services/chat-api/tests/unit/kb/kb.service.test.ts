import { KbService } from '../../../src/kb/kb.service.js';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Logger } from 'nestjs-pino';

class MockKbRepository {
  documents: Array<{
    id: string;
    tenant_id: string;
    source_type: string;
    title: string;
    source_uri: string | null;
    status: string;
    error: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
    updated_at: string;
  }> = [];
  nextId = 1;

  async createDocument(params: {
    tenantId: string;
    sourceType: string;
    title: string;
    sourceUri: string | null;
    metadata?: Record<string, unknown>;
  }) {
    const doc = {
      id: `00000000-0000-4000-8000-${String(this.nextId++).padStart(12, '0')}`,
      tenant_id: params.tenantId,
      source_type: params.sourceType,
      title: params.title,
      source_uri: params.sourceUri,
      status: 'pending',
      error: null,
      metadata: params.metadata ?? {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    this.documents.push(doc);
    return doc;
  }

  async listDocuments() {
    return { documents: this.documents, nextCursor: null as string | null };
  }

  async findDocumentById() {
    return this.documents[0] ?? null;
  }

  async listChunksForDocument() {
    return [];
  }

  async deleteDocument() {
    return true;
  }
}

class MockNatsPublisher {
  published: Array<{ subject: string; payload: unknown }> = [];

  async publish<T>(subject: string, payload: T): Promise<void> {
    this.published.push({ subject, payload });
  }

  isConnected(): boolean {
    return true;
  }
}

class MockMetrics {
  kbIngestTotal = { inc: () => undefined };
  counters = { kbIngest: 0 };
}

class MockConfig {
  private readonly map = new Map<string, string>([['UPLOADS_DIR', '']]);

  getOrThrow<T>(key: string): T {
    const v = this.map.get(key);
    if (v === undefined) throw new Error(`Missing key: ${key}`);
    return v as T;
  }

  get<T>(key: string, fallback?: T): T {
    return (this.map.has(key) ? (this.map.get(key) as T) : fallback) as T;
  }
}

function buildService(uploadsDir: string): {
  service: KbService;
  repo: MockKbRepository;
  nats: MockNatsPublisher;
} {
  const repo = new MockKbRepository();
  const nats = new MockNatsPublisher();
  const metrics = new MockMetrics();
  const config = new MockConfig();
  (config as unknown as { map: Map<string, string> }).map.set('UPLOADS_DIR', uploadsDir);

  const logger: Logger = {
    log: () => undefined,
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    trace: () => undefined,
    fatal: () => undefined,
  } as unknown as Logger;

  const service = new KbService(
    repo as unknown as import('../../../src/kb/kb.repository.js').KbRepository,
    nats as unknown as import('../../../src/nats/nats-publisher.service.js').NatsPublisherService,
    config as unknown as import('@nestjs/config').ConfigService,
    metrics as unknown as import('../../../src/observability/metrics.service.js').MetricsService,
    logger,
  );

  return { service, repo, nats };
}

describe('kb/KbService — ingestFile', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('persists file, creates document, publishes event', async () => {
    const { service, repo, nats } = buildService(tmpDir);

    const result = await service.ingestFile({
      tenantId: '11111111-1111-4111-8111-111111111111',
      file: {
        originalname: 'hello.txt',
        mimetype: 'text/plain',
        buffer: Buffer.from('Hello world'),
        size: 11,
      },
    });

    expect(result.status).toBe('pending');
    expect(result.document_id).toBeDefined();

    expect(repo.documents).toHaveLength(1);
    expect(repo.documents[0].source_type).toBe('file');
    expect(repo.documents[0].title).toBe('hello.txt');
    expect(repo.documents[0].metadata.mime_type).toBe('text/plain');

    expect(nats.published).toHaveLength(1);
    expect(nats.published[0].subject).toBe('kb.ingest.file');
    expect((nats.published[0].payload as { type: string }).type).toBe('file');

    // File exists on disk
    const written = await fs.readdir(tmpDir);
    expect(written.length).toBeGreaterThan(0);
  });

  it('rejects empty file', async () => {
    const { service } = buildService(tmpDir);
    await expect(
      service.ingestFile({
        tenantId: 't1',
        file: {
          originalname: 'empty.txt',
          mimetype: 'text/plain',
          buffer: Buffer.alloc(0),
          size: 0,
        },
      }),
    ).rejects.toThrow(/empty/i);
  });
});

describe('kb/KbService — ingestUrls', () => {
  it('creates one document per URL and publishes events', async () => {
    const { service, repo, nats } = buildService('/tmp');

    const result = await service.ingestUrls(
      't1',
      ['https://example.com/a', 'https://example.com/b'],
      'Docs',
    );

    expect(result.status).toBe('pending');
    expect(result.document_ids).toHaveLength(2);
    expect(repo.documents).toHaveLength(2);
    expect(repo.documents.every((d) => d.source_type === 'url')).toBe(true);
    expect(nats.published).toHaveLength(2);
    expect(nats.published.every((p) => p.subject === 'kb.ingest.url')).toBe(true);
  });

  it('rejects empty urls array', async () => {
    const { service } = buildService('/tmp');
    await expect(service.ingestUrls('t1', [])).rejects.toThrow();
  });
});

describe('kb/KbService — ingestQa', () => {
  it('creates one document per Q&A pair and publishes events', async () => {
    const { service, repo, nats } = buildService('/tmp');

    const result = await service.ingestQa(
      't1',
      [
        { question: 'Q1', answer: 'A1' },
        { question: 'Q2', answer: 'A2' },
        { question: 'Q3', answer: 'A3' },
      ],
      'FAQ',
    );

    expect(result.status).toBe('pending');
    expect(result.document_ids).toHaveLength(3);
    expect(repo.documents.every((d) => d.source_type === 'qa')).toBe(true);
    expect(nats.published).toHaveLength(3);
    expect(nats.published.every((p) => p.subject === 'kb.ingest.qa')).toBe(true);
  });

  it('rejects empty qa array', async () => {
    const { service } = buildService('/tmp');
    await expect(service.ingestQa('t1', [], 'FAQ')).rejects.toThrow();
  });
});

describe('kb/KbService — error handling', () => {
  it('wraps NATS publish failure in DomainError', async () => {
    const { service, nats } = buildService('/tmp');
    nats.publish = async () => {
      throw new Error('boom');
    };

    await expect(
      service.ingestQa('t1', [{ question: 'Q', answer: 'A' }], 'FAQ'),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});
