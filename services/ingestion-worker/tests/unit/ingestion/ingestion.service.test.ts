import { IngestionService } from '../../../src/ingestion/ingestion.service.js';
import { Logger } from 'nestjs-pino';
import type { IngestionJobEvent } from '@chat-assistant/contracts';
import { ErrorCode } from '@chat-assistant/contracts';

class MockDb {
  documents = new Map<
    string,
    { id: string; tenant_id: string; source_type: string; title: string; status: string }
  >();
  jobs: Array<{ id: string; document_id: string; attempts: number; status: string }> = [];
  chunks: Array<{
    tenant_id: string;
    document_id: string;
    chunk_index: number;
    content: string;
    embedding: string;
  }> = [];

  async query<T>(
    sql: string,
    params: unknown[] = [],
  ): Promise<{ rows: T[]; rowCount: number | null }> {
    if (sql.includes('SELECT id, tenant_id, source_type, title, status FROM kb_documents')) {
      const id = params[0] as string;
      const doc = this.documents.get(id);
      return {
        rows: doc ? ([doc] as unknown as T[]) : [],
        rowCount: doc ? 1 : 0,
      };
    }

    if (sql.includes("UPDATE kb_documents SET status = 'processing'")) {
      const id = params[0] as string;
      const doc = this.documents.get(id);
      if (doc) doc.status = 'processing';
      return { rows: [], rowCount: doc ? 1 : 0 };
    }

    if (sql.includes('SELECT id, document_id, attempts, status FROM ingestion_jobs')) {
      const documentId = params[0] as string;
      const job = this.jobs.find((j) => j.document_id === documentId);
      return {
        rows: job ? ([job] as unknown as T[]) : [],
        rowCount: job ? 1 : 0,
      };
    }

    if (sql.includes("UPDATE ingestion_jobs SET status = 'processing'")) {
      const id = params[0] as string;
      const job = this.jobs.find((j) => j.id === id);
      if (job) {
        job.status = 'processing';
        job.attempts += 1;
      }
      return { rows: [], rowCount: job ? 1 : 0 };
    }

    if (sql.includes('INSERT INTO ingestion_jobs')) {
      const inserted = {
        id: `job-${this.jobs.length + 1}`,
        document_id: params[1] as string,
        attempts: 1,
        status: 'processing',
      };
      this.jobs.push(inserted);
      return { rows: [inserted] as unknown as T[], rowCount: 1 };
    }

    return { rows: [], rowCount: 0 };
  }

  async withTransaction<T>(fn: (client: MockClient) => Promise<T>): Promise<T> {
    const client = new MockClient(this);
    return fn(client);
  }
}

class MockClient {
  constructor(private readonly db: MockDb) {}

  async query<T>(
    sql: string,
    params: unknown[] = [],
  ): Promise<{ rows: T[]; rowCount: number | null }> {
    if (sql.includes('DELETE FROM kb_chunks')) {
      this.db.chunks = this.db.chunks.filter(
        (c) => !(c.tenant_id === params[0] && c.document_id === params[1]),
      );
      return { rows: [], rowCount: 1 };
    }

    if (sql.includes('INSERT INTO kb_chunks')) {
      this.db.chunks.push({
        tenant_id: params[0] as string,
        document_id: params[1] as string,
        chunk_index: params[2] as number,
        content: params[3] as string,
        embedding: params[5] as string,
      });
      return { rows: [], rowCount: 1 };
    }

    if (sql.includes("SET status = 'ready'") && sql.includes('UPDATE kb_documents')) {
      const doc = this.db.documents.get(params[1] as string);
      if (doc) doc.status = 'ready';
      return { rows: [], rowCount: doc ? 1 : 0 };
    }

    if (sql.includes("SET status = 'ready'") && sql.includes('UPDATE ingestion_jobs')) {
      const job = this.db.jobs.find((j) => j.id === params[0]);
      if (job) job.status = 'ready';
      return { rows: [], rowCount: job ? 1 : 0 };
    }

    if (sql.includes('SET status = $3')) {
      const doc = this.db.documents.get(params[0] as string);
      if (doc) {
        doc.status = params[2] as string;
      }
      return { rows: [], rowCount: 1 };
    }

    return { rows: [], rowCount: 0 };
  }
}

class MockEmbeddings {
  async embedBatch(_tenantId: string, texts: string[]): Promise<number[][]> {
    return texts.map(() => [0.1, 0.2, 0.3]);
  }
}

class MockNats {
  published: Array<{ subject: string; payload: unknown }> = [];

  async publish(subject: string, payload: unknown): Promise<void> {
    this.published.push({ subject, payload });
  }

  isConnected(): boolean {
    return true;
  }

  consume(): Promise<{ stop: () => Promise<void> }> {
    return Promise.resolve({ stop: async () => undefined });
  }
}

function buildService(): {
  service: IngestionService;
  db: MockDb;
  nats: MockNats;
  embeddings: MockEmbeddings;
} {
  const db = new MockDb();
  const nats = new MockNats();
  const embeddings = new MockEmbeddings();
  const config = {
    get: (key: string, fallback?: number) => {
      const values: Record<string, number> = {
        CHUNK_SIZE_CHARS: 1500,
        CHUNK_OVERLAP_CHARS: 200,
        INGESTION_MAX_ATTEMPTS: 3,
      };
      return values[key] ?? fallback;
    },
  };
  const logger: Logger = {
    log: () => undefined,
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    trace: () => undefined,
    fatal: () => undefined,
  } as unknown as Logger;

  const service = new IngestionService(
    db as unknown as import('../../../src/database/database.service.js').DatabaseService,
    embeddings as unknown as import('../../../src/embeddings/embeddings.service.js').EmbeddingsService,
    nats as unknown as import('../../../src/nats/nats.service.js').NatsService,
    config as unknown as import('@nestjs/config').ConfigService,
    logger,
  );

  return { service, db, nats, embeddings };
}

describe('ingestion/IngestionService', () => {
  it('processes a QA event into a single chunk', async () => {
    const { service, db, nats } = buildService();
    db.documents.set('d1', {
      id: 'd1',
      tenant_id: 't1',
      source_type: 'qa',
      title: 'Q1',
      status: 'pending',
    });

    const event: IngestionJobEvent = {
      type: 'qa',
      document_id: 'd1',
      tenant_id: 't1',
      question: 'What is X?',
      answer: 'X is Y.',
    };

    await service.process(event);

    expect(db.chunks).toHaveLength(1);
    expect(db.chunks[0].content).toContain('Question: What is X?');
    expect(db.chunks[0].content).toContain('Answer: X is Y.');
    expect(db.documents.get('d1')?.status).toBe('ready');
    expect(nats.published).toHaveLength(1);
    expect(nats.published[0].subject).toBe('kb.document.ready');
  });

  it('skips unknown document gracefully', async () => {
    const { service, nats } = buildService();
    const event: IngestionJobEvent = {
      type: 'qa',
      document_id: 'd-unknown',
      tenant_id: 't1',
      question: 'Q',
      answer: 'A',
    };

    await service.process(event);
    expect(nats.published).toHaveLength(0);
  });

  it('records failure and rethrows on error', async () => {
    const { service, db } = buildService();
    db.documents.set('d1', {
      id: 'd1',
      tenant_id: 't1',
      source_type: 'file',
      title: 'bad',
      status: 'pending',
    });

    // File event with non-existent path will throw during parse.
    const event: IngestionJobEvent = {
      type: 'file',
      document_id: 'd1',
      tenant_id: 't1',
      path: '/nonexistent/path/to/file.pdf',
      mime_type: 'application/pdf',
    };

    await expect(service.process(event)).rejects.toThrow();
    expect(db.documents.get('d1')?.status).toBe('processing');
  });
});
