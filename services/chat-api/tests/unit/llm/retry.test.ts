import { withRetry } from '../../../src/llm/retry.js';
import { LlmUpstreamError, isRetryableError } from '../../../src/llm/llm.errors.js';

describe('llm/retry — withRetry', () => {
  it('returns the result on first success', async () => {
    let calls = 0;
    const fn = jest.fn(async () => {
      calls++;
      return 'ok';
    });

    const result = await withRetry(fn, { maxAttempts: 3, baseMs: 1 });
    expect(result).toBe('ok');
    expect(calls).toBe(1);
  });

  it('retries up to maxAttempts on retryable errors', async () => {
    let calls = 0;
    const fn = jest.fn(async () => {
      calls++;
      if (calls < 3) {
        const err = new Error('network blip') as Error & { code: string };
        err.code = 'ECONNRESET';
        throw err;
      }
      return 'ok';
    });

    const result = await withRetry(fn, { maxAttempts: 5, baseMs: 1 });
    expect(result).toBe('ok');
    expect(calls).toBe(3);
  });

  it('does NOT retry on non-retryable errors', async () => {
    let calls = 0;
    const fn = jest.fn(async () => {
      calls++;
      const err = new Error('bad request') as Error & { statusCode: number };
      err.statusCode = 400;
      throw err;
    });

    await expect(withRetry(fn, { maxAttempts: 3, baseMs: 1 })).rejects.toThrow('bad request');
    expect(calls).toBe(1);
  });

  it('throws the last error after exhausting attempts', async () => {
    let calls = 0;
    const fn = jest.fn(async () => {
      calls++;
      const err = new Error('persistent failure') as Error & { code: string };
      err.code = 'ETIMEDOUT';
      throw err;
    });

    await expect(withRetry(fn, { maxAttempts: 3, baseMs: 1 })).rejects.toThrow(
      'persistent failure',
    );
    expect(calls).toBe(3);
  });

  it('invokes onRetry callback with attempt info', async () => {
    let calls = 0;
    const onRetry = jest.fn();
    const fn = jest.fn(async () => {
      calls++;
      if (calls < 2) {
        const err = new Error('blip') as Error & { code: string };
        err.code = 'ECONNRESET';
        throw err;
      }
      return 'ok';
    });

    await withRetry(fn, { maxAttempts: 3, baseMs: 1, onRetry });
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 1, delayMs: expect.any(Number) }),
    );
  });

  it('aborts when signal is aborted', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 10);

    let calls = 0;
    const fn = jest.fn(async () => {
      calls++;
      const err = new Error('flaky') as Error & { code: string };
      err.code = 'ETIMEDOUT';
      throw err;
    });

    await expect(
      withRetry(fn, { maxAttempts: 10, baseMs: 50, signal: controller.signal }),
    ).rejects.toThrow();
    // First call happens, then we sleep; abort cuts the sleep short. We expect
    // at most 1 successful call (the first) before abort takes effect.
    expect(calls).toBeLessThanOrEqual(2);
  });
});

describe('llm/retry — isRetryableError', () => {
  it('retries on HTTP 429', () => {
    const e = new Error('rate limit') as Error & { statusCode: number };
    e.statusCode = 429;
    expect(isRetryableError(e)).toBe(true);
  });

  it('retries on HTTP 5xx', () => {
    for (const code of [500, 502, 503, 504]) {
      const e = new Error('upstream') as Error & { statusCode: number };
      e.statusCode = code;
      expect(isRetryableError(e)).toBe(true);
    }
  });

  it('does NOT retry on HTTP 400/401/403/422', () => {
    for (const code of [400, 401, 403, 422]) {
      const e = new Error('client') as Error & { statusCode: number };
      e.statusCode = code;
      expect(isRetryableError(e)).toBe(false);
    }
  });

  it('retries on network error codes', () => {
    for (const code of ['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'UND_ERR_SOCKET']) {
      const e = new Error('net') as Error & { code: string };
      e.code = code;
      expect(isRetryableError(e)).toBe(true);
    }
  });

  it('does NOT retry on unknown error codes', () => {
    const e = new Error('weird') as Error & { code: string };
    e.code = 'ENOSUCHERROR';
    expect(isRetryableError(e)).toBe(false);
  });

  it('does NOT retry on null/undefined', () => {
    expect(isRetryableError(null)).toBe(false);
    expect(isRetryableError(undefined)).toBe(false);
    expect(isRetryableError('string error')).toBe(false);
  });

  it('handles nested cause.code (e.g., fetch errors)', () => {
    const e = new Error('fetch failed') as Error & { cause: { code: string } };
    e.cause = { code: 'ECONNRESET' };
    expect(isRetryableError(e)).toBe(true);
  });
});
