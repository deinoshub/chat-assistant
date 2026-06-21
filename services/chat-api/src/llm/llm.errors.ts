import { ErrorCode } from '@chat-assistant/contracts';
import { DomainError } from '../common/filter/all-exceptions.filter.js';

/**
 * Thrown when the upstream LLM provider returns a non-retryable error (4xx auth, bad request, etc.)
 * or when all retries are exhausted.
 */
export class LlmUpstreamError extends DomainError {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly statusCode?: number,
    public readonly retryable: boolean = false,
    details?: Record<string, unknown>,
  ) {
    super(ErrorCode.LLM_UPSTREAM_ERROR, message, { provider, statusCode, retryable, ...details });
    this.name = 'LlmUpstreamError';
  }
}

/**
 * Thrown when the requested provider has no API key configured.
 * Fail-fast at module init — should never reach the request handler.
 */
export class LlmMissingApiKeyError extends DomainError {
  constructor(public readonly provider: string) {
    super(ErrorCode.LLM_UPSTREAM_ERROR, `LLM provider '${provider}' has no API key configured`, {
      provider,
      retryable: false,
    });
    this.name = 'LlmMissingApiKeyError';
  }
}

/**
 * Categorize a Vercel AI SDK error (or any thrown error) for retry decision.
 *
 * Retry on:
 *   - Network errors (ETIMEDOUT, ECONNRESET, ECONNREFUSED, EAI_AGAIN, fetch failed)
 *   - HTTP 429 (rate limit)
 *   - HTTP 5xx (server error)
 *   - Provider-reported "transient" errors
 *
 * Do NOT retry on:
 *   - HTTP 400 (bad request — our bug)
 *   - HTTP 401/403 (auth — won't fix itself)
 *   - HTTP 422 (validation)
 *   - Schema errors thrown by our own code
 */
export function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as {
    name?: string;
    statusCode?: number;
    code?: string;
    cause?: { code?: string };
  };

  // Vercel AI SDK APICallError — check statusCode.
  if (typeof e.statusCode === 'number') {
    if (e.statusCode === 429) return true;
    if (e.statusCode >= 500 && e.statusCode < 600) return true;
    return false; // 4xx other than 429 — not retryable
  }

  // Network errors via Node's fetch / undici.
  const code = e.code ?? e.cause?.code;
  if (typeof code === 'string') {
    const retryableCodes = new Set([
      'ETIMEDOUT',
      'ECONNRESET',
      'ECONNREFUSED',
      'EAI_AGAIN',
      'EPIPE',
      'ENOTFOUND',
      'UND_ERR_SOCKET',
      'UND_ERR_CONNECT_TIMEOUT',
    ]);
    if (retryableCodes.has(code)) return true;
  }

  return false;
}
