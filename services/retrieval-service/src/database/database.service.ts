import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { HealthIndicatorResult } from '@nestjs/terminus';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private pool!: Pool;

  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  onModuleInit(): void {
    const connectionString = this.config.getOrThrow<string>('DATABASE_URL');
    const min = this.config.get<number>('DATABASE_POOL_MIN', 2);
    const max = this.config.get<number>('DATABASE_POOL_MAX', 10);

    this.pool = new Pool({
      connectionString,
      min,
      max,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30_000,
    });

    this.pool.on('error', (err) => {
      // eslint-disable-next-line no-console
      console.error('Unexpected error on idle pg client', err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) await this.pool.end();
  }

  async query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params: ReadonlyArray<unknown> = [],
  ): Promise<QueryResult<R>> {
    return this.pool.query<R>(text, params as unknown[]);
  }

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  async ping(): Promise<HealthIndicatorResult> {
    try {
      const r = await this.pool.query('SELECT 1 AS ok');
      return { database: { status: r.rows[0]?.ok === 1 ? 'up' : 'down' } };
    } catch (e) {
      return { database: { status: 'down', message: (e as Error).message } };
    }
  }
}
