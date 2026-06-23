import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { Pool, PoolClient } from 'pg';
import { HealthIndicatorResult } from '@nestjs/terminus';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(
    private readonly config: ConfigService,
    @Inject(Logger) private readonly logger: Logger,
  ) {
    this.pool = new Pool({
      connectionString: config.getOrThrow<string>('DATABASE_URL'),
      min: config.get<number>('DATABASE_POOL_MIN', 2),
      max: config.get<number>('DATABASE_POOL_MAX', 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    this.pool.on('error', (err) => {
      this.logger.error({ err: err.message }, 'db.pool.error');
    });
  }

  async query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<{ rows: T[]; rowCount: number | null }> {
    const result = await this.pool.query<T>(sql, params);
    return { rows: result.rows, rowCount: result.rowCount };
  }

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  getPool(): Pool {
    return this.pool;
  }

  async ping(): Promise<HealthIndicatorResult> {
    const { rows } = await this.pool.query('SELECT 1 AS ok');
    return { db: { status: rows[0]?.ok === 1 ? 'up' : 'down' } };
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
