import { isRetryableError } from './llm.errors.js';

export interface RetryOptions {
  /** Maximum number of attempts (including the first). */
  maxAttempts: number;
  /** Base delay in ms — actual delay is `baseMs * 2^(attempt-1) + jitter`. */
  baseMs: number;
  /** Maximum delay cap in ms (default 10s). */
  maxDelayMs?: number;
  /** Abort signal — throw AbortError when aborted. */
  signal?: AbortSignal;
  /** Logger callback for observability. */
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
}

/**
 * Sleep with abort support.
 */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Exponential backoff with full jitter.
 *
 * Delay for attempt N (1-indexed): random(0, min(maxDelayMs, baseMs * 2^(N-1)))
 *
 * Retry only when `isRetryableError(err)` returns true.
 *
 * Throws the last error if max attempts exhausted.
 */
/**
 * Simple full-jitter sleep helper used outside the full withRetry flow.
 */
export async function sleepWithJitter(baseMs: number): Promise<void> {
  const delayMs = Math.floor(Math.random() * baseMs);
  await sleep(delayMs);
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  const { maxAttempts, baseMs, maxDelayMs = 10_000, signal, onRetry } = opts;

  if (maxAttempts < 1) throw new Error('maxAttempts must be >= 1');

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;

      if (attempt >= maxAttempts) break;
      if (!isRetryableError(err)) break;
      if (signal?.aborted) break;

      const exponential = Math.min(maxDelayMs, baseMs * Math.pow(2, attempt - 1));
      // Full jitter: pick random in [0, exponential].
      const delayMs = Math.floor(Math.random() * exponential);

      onRetry?.({ attempt, delayMs, error: err });
      await sleep(delayMs, signal);
    }
  }

  throw lastErr;
}
