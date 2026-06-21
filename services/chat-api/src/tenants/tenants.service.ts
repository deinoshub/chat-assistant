import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { customAlphabet } from 'nanoid';
import {
  CreateTenantRequestSchema,
  type CreateTenantRequest,
  type CreateApiKeyRequest,
  type Tenant,
  type ApiKey,
  type CreateApiKeyResponse,
  ApiKeySchema,
  TenantSchema,
} from '@chat-assistant/contracts';
import { DatabaseService } from '../database/database.service.js';

// nanoid without ambiguous chars (0/O, 1/l/I)
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const generateKeyPart = customAlphabet(alphabet, 40);

/**
 * Generates a new API key in the form `ca_live_<40-char base57>`.
 * The `live`/`test` prefix is decided by `mode`.
 */
function generatePlaintextKey(mode: 'live' | 'test' = 'live'): string {
  return `ca_${mode}_${generateKeyPart()}`;
}

interface TenantRow {
  id: string;
  slug: string;
  name: string;
  plan: string;
  llm_provider: string;
  llm_model: string;
  embedding_model: string;
  system_prompt: string | null;
  settings: Record<string, unknown>;
  created_at: Date;
}

interface ApiKeyRow {
  id: string;
  tenant_id: string;
  label: string | null;
  scopes: string[];
  expires_at: Date | null;
  last_used_at: Date | null;
  created_at: Date;
}

/**
 * Tenant + API key management. Encapsulates bcrypt hashing and key generation.
 *
 * The plaintext API key is returned to the caller exactly once. Only the
 * bcrypt hash + sha256 lookup key are stored.
 */
@Injectable()
export class TenantsService {
  constructor(private readonly db: DatabaseService) {}

  async createTenant(input: CreateTenantRequest): Promise<{
    tenant: Tenant;
    apiKey: CreateApiKeyResponse;
  }> {
    const parsed = CreateTenantRequestSchema.parse(input);

    // Reject duplicate slug.
    const existing = await this.db.query('SELECT 1 FROM tenants WHERE slug = $1', [parsed.slug]);
    if ((existing.rowCount ?? 0) > 0) {
      throw new ConflictException(`Tenant slug '${parsed.slug}' already exists`);
    }

    const result = await this.db.withTransaction(async (client) => {
      const tenantInsert = await client.query<TenantRow>(
        `INSERT INTO tenants (slug, name, plan, llm_provider, llm_model, embedding_model, system_prompt, settings)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, slug, name, plan, llm_provider, llm_model, embedding_model, system_prompt, settings, created_at`,
        [
          parsed.slug,
          parsed.name,
          parsed.plan,
          parsed.llm_provider,
          parsed.llm_model,
          parsed.embedding_model,
          parsed.system_prompt ?? null,
          parsed.settings,
        ],
      );
      const tenant = TenantSchema.parse(this.mapTenantRow(tenantInsert.rows[0]));

      // Create initial API key with full chat scope.
      const apiKey = await this.createApiKeyInTx(client, tenant.id, {
        label: 'initial',
        scopes: ['chat'],
      });

      return { tenant, apiKey };
    });

    return result;
  }

  async createApiKey(tenantId: string, input: CreateApiKeyRequest): Promise<CreateApiKeyResponse> {
    return this.db.withTransaction((client) => this.createApiKeyInTx(client, tenantId, input));
  }

  private async createApiKeyInTx(
    client: import('pg').PoolClient,
    tenantId: string,
    input: CreateApiKeyRequest,
  ): Promise<CreateApiKeyResponse> {
    const plaintext = generatePlaintextKey('live');
    const hashedKey = await bcrypt.hash(plaintext, 12);
    const lookupKey = createHash('sha256').update(plaintext).digest('hex');

    const result = await client.query<ApiKeyRow>(
      `INSERT INTO api_keys (tenant_id, hashed_key, lookup_key, label, scopes, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, tenant_id, label, scopes, expires_at, last_used_at, created_at`,
      [tenantId, hashedKey, lookupKey, input.label ?? null, input.scopes, input.expires_at ?? null],
    );
    const row = this.mapApiKeyRow(result.rows[0]);

    return {
      ...ApiKeySchema.parse(row),
      plaintext_key: plaintext,
    };
  }

  async listApiKeys(tenantId: string): Promise<ApiKey[]> {
    const r = await this.db.query<ApiKeyRow>(
      `SELECT id, tenant_id, label, scopes, expires_at, last_used_at, created_at
       FROM api_keys
       WHERE tenant_id = $1
       ORDER BY created_at DESC`,
      [tenantId],
    );
    return r.rows.map((row) => ApiKeySchema.parse(this.mapApiKeyRow(row)));
  }

  async revokeApiKey(tenantId: string, keyId: string): Promise<void> {
    const r = await this.db.query(`DELETE FROM api_keys WHERE tenant_id = $1 AND id = $2`, [
      tenantId,
      keyId,
    ]);
    if ((r.rowCount ?? 0) === 0) {
      throw new NotFoundException(`API key ${keyId} not found for this tenant`);
    }
  }

  private mapTenantRow(row: TenantRow): Tenant {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      plan: row.plan as Tenant['plan'],
      llm_provider: row.llm_provider as Tenant['llm_provider'],
      llm_model: row.llm_model,
      embedding_model: row.embedding_model,
      system_prompt: row.system_prompt,
      settings: row.settings,
      created_at: row.created_at.toISOString(),
    };
  }

  private mapApiKeyRow(row: ApiKeyRow): Omit<ApiKey, 'plaintext_key'> {
    return {
      id: row.id,
      tenant_id: row.tenant_id,
      label: row.label,
      scopes: row.scopes,
      expires_at: row.expires_at?.toISOString() ?? null,
      last_used_at: row.last_used_at?.toISOString() ?? null,
      created_at: row.created_at.toISOString(),
    };
  }
}
