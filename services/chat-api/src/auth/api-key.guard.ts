import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { Request } from 'express';
import { DatabaseService } from '../database/database.service.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { RequestTenantContext, setTenantContext } from './tenant-context.js';

interface ApiKeyRow {
  id: string;
  tenant_id: string;
  hashed_key: string;
  scopes: string[];
  expires_at: Date | null;
}

interface TenantRow {
  id: string;
  slug: string;
  name: string;
  plan: 'free' | 'pro' | 'enterprise';
  llm_provider: 'openai' | 'anthropic' | 'google';
  llm_model: string;
  embedding_model: string;
  system_prompt: string | null;
  settings: Record<string, unknown>;
}

const BEARER_RE = /^Bearer\s+(ca_(?:live|test)_[A-Za-z0-9]{32,})$/;

/**
 * Authenticates inbound requests via `Authorization: Bearer <api_key>`.
 *
 * Lookup is O(1) via sha256 index, then bcrypt verifies the plaintext against
 * the stored hash. On success, populates the AsyncLocalStorage tenant context.
 *
 * Routes marked `@Public()` bypass auth entirely.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();

    const auth = req.headers['authorization'];
    if (!auth || typeof auth !== 'string') {
      throw new UnauthorizedException('Missing or malformed Authorization header');
    }
    const match = BEARER_RE.exec(auth);
    if (!match) {
      throw new UnauthorizedException('Invalid API key format');
    }
    const plaintext = match[1];

    // Step 1: fast lookup by sha256(plaintext).
    const lookupKey = createHash('sha256').update(plaintext).digest('hex');
    const apiKeyResult = await this.db.query<ApiKeyRow>(
      `SELECT id, tenant_id, hashed_key, scopes, expires_at
       FROM api_keys
       WHERE lookup_key = $1
       LIMIT 1`,
      [lookupKey],
    );

    if (apiKeyResult.rowCount === 0) {
      // Constant-time-ish decoy compare to avoid trivial timing leak
      // (real bcrypt still ~250ms; decoy makes success vs no-row indistinguishable).
      await bcrypt.compare(plaintext, '$2b$12$' + 'A'.repeat(53)).catch(() => undefined);
      throw new UnauthorizedException('Invalid API key');
    }

    const apiKey = apiKeyResult.rows[0];

    if (apiKey.expires_at && apiKey.expires_at.getTime() < Date.now()) {
      throw new UnauthorizedException('API key expired');
    }

    // Step 2: slow verify (bcrypt) against the stored hash.
    const ok = await bcrypt.compare(plaintext, apiKey.hashed_key);
    if (!ok) {
      throw new UnauthorizedException('Invalid API key');
    }

    // Step 3: load tenant.
    const tenantResult = await this.db.query<TenantRow>(
      `SELECT id, slug, name, plan, llm_provider, llm_model, embedding_model, system_prompt, settings
       FROM tenants
       WHERE id = $1
       LIMIT 1`,
      [apiKey.tenant_id],
    );
    if (tenantResult.rowCount === 0) {
      throw new UnauthorizedException('Tenant not found');
    }
    const tenant = tenantResult.rows[0];

    // Step 4: update last_used_at (fire and forget — don't block the request).
    void this.db
      .query('UPDATE api_keys SET last_used_at = NOW() WHERE id = $1', [apiKey.id])
      .catch(() => undefined);

    // Step 5: populate ALS context.
    const ctx: RequestTenantContext = {
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantName: tenant.name,
      apiKeyId: apiKey.id,
      scopes: apiKey.scopes,
      plan: tenant.plan,
      llmProvider: tenant.llm_provider,
      llmModel: tenant.llm_model,
      embeddingModel: tenant.embedding_model,
      systemPrompt: tenant.system_prompt,
      settings: tenant.settings,
    };
    setTenantContext(ctx);
    (req as Request & { tenantContext?: RequestTenantContext }).tenantContext = ctx;

    return true;
  }
}
