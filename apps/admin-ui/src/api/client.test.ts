import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiFetch } from './client';
import { ApiError } from './errors';

describe('apiFetch', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    localStorage.clear();
  });

  it('attaches Authorization header', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    );

    await apiFetch('GET', '/v1/tenants/me/keys', { baseUrl: 'http://x', apiKey: 'ca_test_abc' });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl).toBe('http://x/v1/tenants/me/keys');
    const headers = calledInit!.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer ca_test_abc');
    expect(headers.get('Content-Type')).toBeNull();
  });

  it('throws ApiError with code NO_API_KEY when apiKey is empty', async () => {
    await expect(apiFetch('GET', '/test', { baseUrl: 'http://x', apiKey: '' })).rejects.toThrow(ApiError);
    await expect(apiFetch('GET', '/test', { baseUrl: 'http://x', apiKey: '' })).rejects.toSatisfy(
      (err: unknown) => err instanceof ApiError && err.code === 'NO_API_KEY' && err.status === 0
    );
  });

  it('throws ApiError with code NO_BASE_URL when baseUrl is empty', async () => {
    await expect(apiFetch('GET', '/test', { baseUrl: '', apiKey: 'ca_test_abc' })).rejects.toThrow(ApiError);
    await expect(apiFetch('GET', '/test', { baseUrl: '', apiKey: 'ca_test_abc' })).rejects.toSatisfy(
      (err: unknown) => err instanceof ApiError && err.code === 'NO_BASE_URL' && err.status === 0
    );
  });

  it('throws ApiError(401, UNAUTHORIZED) on 401 response', async () => {
    const mockFetch = vi.mocked(fetch);
    const body = { message: 'Invalid key', code: 'INVALID_KEY' };
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status: 401, statusText: 'Unauthorized', headers: { 'content-type': 'application/json' } })
    );

    await expect(apiFetch('GET', '/test', { baseUrl: 'http://x', apiKey: 'ca_test_abc' })).rejects.toSatisfy(
      (err: unknown) => err instanceof ApiError && err.status === 401 && err.code === 'UNAUTHORIZED' && err.message === 'Unauthorized — check your API key.'
    );
  });

  it('parses JSON body on 2xx', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ foo: 1 }), { status: 200, headers: { 'content-type': 'application/json' } })
    );

    const result = await apiFetch<Record<string, unknown>>('GET', '/test', { baseUrl: 'http://x', apiKey: 'k' });
    expect(result).toEqual({ foo: 1 });
  });

  it('POST serializes JSON body', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    );

    await apiFetch('POST', '/test', { baseUrl: 'http://x', apiKey: 'k', body: { a: 1 } });

    const [, init] = mockFetch.mock.calls[0];
    expect(init!.body).toBe('{"a":1}');
    const headers = init!.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('POST FormData does NOT set Content-Type', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    );

    const formData = new FormData();
    formData.append('file', 'test');

    await apiFetch('POST', '/upload', { baseUrl: 'http://x', apiKey: 'k', body: formData });

    const [, init] = mockFetch.mock.calls[0];
    expect(init!.body).toBeInstanceOf(FormData);
    const headers = init!.headers as Headers;
    expect(headers.get('Content-Type')).toBeNull();
  });
});
