import { z } from 'zod';
import { PlanSchema, LlmProviderSchema, TenantSettingsSchema } from '../common/tenant.js';

// ---------------------------------------------------------------------------
// API key shape
// ---------------------------------------------------------------------------

/**
 * Public API key metadata — never includes the hashed_key or plaintext.
 */
export const ApiKeySchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  label: z.string().nullable(),
  scopes: z.array(z.string()),
  expires_at: z.string().datetime().nullable(),
  last_used_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
});
export type ApiKey = z.infer<typeof ApiKeySchema>;

/**
 * Response when a new API key is created — includes the plaintext key,
 * shown to the user exactly once. After this response the plaintext is gone.
 */
export const CreateApiKeyResponseSchema = ApiKeySchema.extend({
  /** Plaintext key — show to user, never store, never log. */
  plaintext_key: z.string().regex(/^ca_(live|test)_[A-Za-z0-9]{32,}$/),
});
export type CreateApiKeyResponse = z.infer<typeof CreateApiKeyResponseSchema>;

export const CreateApiKeyRequestSchema = z.object({
  label: z.string().max(256).optional(),
  scopes: z.array(z.string()).default(['chat']),
  expires_at: z.string().datetime().optional(),
});
export type CreateApiKeyRequest = z.infer<typeof CreateApiKeyRequestSchema>;

// ---------------------------------------------------------------------------
// Tenant create / update
// ---------------------------------------------------------------------------

export const CreateTenantRequestSchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().min(1).max(256),
  plan: PlanSchema.default('free'),
  llm_provider: LlmProviderSchema,
  llm_model: z.string().min(1).max(128),
  embedding_model: z.string().min(1).max(128),
  system_prompt: z.string().max(8000).optional(),
  settings: TenantSettingsSchema.default({}),
});
export type CreateTenantRequest = z.infer<typeof CreateTenantRequestSchema>;

export const UpdateTenantRequestSchema = z.object({
  name: z.string().min(1).max(256).optional(),
  plan: PlanSchema.optional(),
  llm_provider: LlmProviderSchema.optional(),
  llm_model: z.string().min(1).max(128).optional(),
  embedding_model: z.string().min(1).max(128).optional(),
  system_prompt: z.string().max(8000).nullable().optional(),
  settings: TenantSettingsSchema.optional(),
});
export type UpdateTenantRequest = z.infer<typeof UpdateTenantRequestSchema>;
