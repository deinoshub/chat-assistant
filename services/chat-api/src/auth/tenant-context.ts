import { AsyncLocalStorage } from 'node:async_hooks';
import { PlanType, LlmProviderType } from '@chat-assistant/contracts';

/**
 * Resolved tenant context for the current request.
 *
 * Lifecycle:
 *   1. TenantContextMiddleware (in auth.module) wraps each request in
 *      `tenantContext.run({current: undefined}, next)` to establish an ALS scope.
 *   2. ApiKeyGuard, after successful auth, mutates `store.current`.
 *   3. Downstream code reads via `requireTenantContext()` or `getTenantContext()`.
 *
 * Why this pattern:
 *   - AsyncLocalStorage survives across await points and event-loop boundaries
 *     (queue microtasks, setImmediate, etc.) within the same logical request.
 *   - The mutable wrapper avoids re-running the ALS scope from inside the guard.
 *   - Same accessor functions work in services, controllers, and logs.
 */
export interface RequestTenantContext {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  apiKeyId: string;
  scopes: ReadonlyArray<string>;
  plan: PlanType;
  llmProvider: LlmProviderType;
  llmModel: string;
  embeddingModel: string;
  systemPrompt: string | null;
  settings: Record<string, unknown>;
}

interface TenantContextStore {
  current?: RequestTenantContext;
}

export const tenantContext = new AsyncLocalStorage<TenantContextStore>();

/**
 * Read-only accessor — returns `undefined` if not in an auth context.
 */
export function getTenantContext(): RequestTenantContext | undefined {
  return tenantContext.getStore()?.current;
}

/**
 * Strict accessor — throws if called outside an authenticated request.
 * Use this in services that REQUIRE auth (post-guard).
 */
export function requireTenantContext(): RequestTenantContext {
  const ctx = getTenantContext();
  if (!ctx) {
    throw new Error(
      'tenantContext accessed outside an authenticated request — guard missing on this route?',
    );
  }
  return ctx;
}

/**
 * Internal — used by ApiKeyGuard to populate the context.
 */
export function setTenantContext(ctx: RequestTenantContext): void {
  const store = tenantContext.getStore();
  if (!store) {
    throw new Error('setTenantContext called outside an ALS scope — middleware missing?');
  }
  store.current = ctx;
}
