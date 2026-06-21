import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { Public } from './public.decorator.js';
import {
  CreateTenantRequestSchema,
  CreateApiKeyRequestSchema,
  type Tenant,
  type ApiKey,
  type CreateApiKeyResponse,
} from '@chat-assistant/contracts';
import { TenantsService } from '../tenants/tenants.service.js';
import { CurrentTenant } from './current-tenant.decorator.js';
import { RequestTenantContext } from './tenant-context.js';
import { UnauthorizedError } from '../common/filter/all-exceptions.filter.js';
import { ZodPipe } from '../common/zod.pipe.js';

/**
 * Bootstrap + tenant admin endpoints.
 *
 * In Chunk 3 these are intentionally minimal — just enough to seed a dev tenant
 * and create API keys. Richer admin UI is a future sub-project.
 */
@Controller('v1')
export class AuthController {
  constructor(private readonly tenants: TenantsService) {}

  /**
   * Create a new tenant + initial API key. Returns the plaintext key ONCE.
   *
   * Public endpoint for the bootstrap flow. In production this would be
   * gated by an admin token or moved behind a separate auth flow.
   */
  @Public()
  @Post('tenants')
  async createTenant(
    @Body(new ZodPipe(CreateTenantRequestSchema)) body: z.infer<typeof CreateTenantRequestSchema>,
  ): Promise<{ tenant: Tenant; api_key: CreateApiKeyResponse }> {
    const { tenant, apiKey } = await this.tenants.createTenant(body);
    return { tenant, api_key: apiKey };
  }

  /**
   * Create a new API key for the current tenant.
   */
  @Post('tenants/me/keys')
  @HttpCode(HttpStatus.CREATED)
  async createKey(
    @CurrentTenant() ctx: RequestTenantContext,
    @Body(new ZodPipe(CreateApiKeyRequestSchema)) body: z.infer<typeof CreateApiKeyRequestSchema>,
  ): Promise<CreateApiKeyResponse> {
    if (!ctx) throw new UnauthorizedError('Not authenticated');
    return this.tenants.createApiKey(ctx.tenantId, body);
  }

  /**
   * List API keys for the current tenant. Hashed key + plaintext are NOT returned.
   */
  @Get('tenants/me/keys')
  async listKeys(@CurrentTenant() ctx: RequestTenantContext): Promise<{ keys: ApiKey[] }> {
    if (!ctx) throw new UnauthorizedError('Not authenticated');
    return { keys: await this.tenants.listApiKeys(ctx.tenantId) };
  }

  /**
   * Revoke an API key. Hard delete (revoked keys can't be re-activated).
   */
  @Delete('tenants/me/keys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeKey(
    @CurrentTenant() ctx: RequestTenantContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    if (!ctx) throw new UnauthorizedError('Not authenticated');
    await this.tenants.revokeApiKey(ctx.tenantId, id);
  }
}
