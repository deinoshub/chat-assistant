import { z } from 'zod';

export const Plan = {
  FREE: 'free',
  PRO: 'pro',
  ENTERPRISE: 'enterprise',
} as const;

export const PlanSchema = z.nativeEnum(Plan);
export type PlanType = z.infer<typeof PlanSchema>;

export const LlmProvider = {
  OPENAI: 'openai',
  ANTHROPIC: 'anthropic',
  GOOGLE: 'google',
} as const;

export const LlmProviderSchema = z.nativeEnum(LlmProvider);
export type LlmProviderType = z.infer<typeof LlmProviderSchema>;

/**
 * Per-tenant chat settings — fields that can be changed without code deploy.
 */
export const TenantSettingsSchema = z.object({
  temperature: z.number().min(0).max(2).optional(),
  top_k: z.number().int().min(1).max(50).optional(),
  max_tokens: z.number().int().min(1).max(32000).optional(),
  citation_enabled: z.boolean().optional(),
  redact_pii: z.boolean().optional(),
  system_prompt_override: z.string().max(8000).optional(),
});
export type TenantSettings = z.infer<typeof TenantSettingsSchema>;

/**
 * Persisted tenant record (subset — no internal fields exposed externally).
 */
export const TenantSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1).max(64),
  name: z.string().min(1).max(256),
  plan: PlanSchema,
  llm_provider: LlmProviderSchema,
  llm_model: z.string().min(1).max(128),
  embedding_model: z.string().min(1).max(128),
  system_prompt: z.string().nullable(),
  settings: TenantSettingsSchema,
  created_at: z.string().datetime(),
});
export type Tenant = z.infer<typeof TenantSchema>;

/**
 * Resolved authentication context attached to every authenticated request.
 * Populated by the ApiKeyGuard from `api_keys` + `tenants` tables.
 */
export interface TenantContext {
  tenantId: string;
  tenantSlug: string;
  plan: PlanType;
  llmProvider: LlmProviderType;
  llmModel: string;
  embeddingModel: string;
  apiKeyId: string;
  scopes: string[];
}
