import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useApiKeys } from './useApiKeys';
import { TestRequestProvider } from '../TestRequestProvider';
import { apiFetch } from '../client';
import type { ApiKey } from '@chat-assistant/contracts';

const BASE_URL = 'http://localhost:3000';
const API_KEY = 'ca_test_abc';

function wrapper({ children }: { children: React.ReactNode }) {
  const boundApiFetch = async <T,>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    init?: { body?: unknown; signal?: AbortSignal }
  ): Promise<T> => {
    return apiFetch<T>(method, path, { ...init, baseUrl: BASE_URL, apiKey: API_KEY });
  };

  return (
    <TestRequestProvider
      value={{
        apiFetch: boundApiFetch as never,
        baseUrl: BASE_URL,
        apiKey: API_KEY,
        ready: true,
      }}
    >
      {children}
    </TestRequestProvider>
  );
}

describe('useApiKeys', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('fetches keys on mount', async () => {
    const key: ApiKey = {
      id: '550e8400-e29b-41d4-a716-446655440001',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      label: 'Test',
      scopes: ['read'],
      expires_at: null,
      last_used_at: null,
      created_at: '2024-01-01T00:00:00Z',
    };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ keys: [key] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const { result } = renderHook(() => useApiKeys(), { wrapper });

    expect(result.current.isLoading).toBe(true);

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.keys).toHaveLength(1);
    expect(result.current.keys[0].id).toBe(key.id);
    expect(result.current.error).toBeNull();
  });

  it('returns error when fetch fails', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Unauthorized' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      })
    );

    const { result } = renderHook(() => useApiKeys(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.error).toMatch(/unauthorized/i);
    expect(result.current.keys).toHaveLength(0);
  });

  it('createKey calls POST and returns key with plaintext', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ keys: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const { result } = renderHook(() => useApiKeys(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const created = {
      id: '550e8400-e29b-41d4-a716-446655440003',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      label: 'New',
      scopes: ['read'],
      expires_at: null,
      last_used_at: null,
      created_at: '2024-01-03T00:00:00Z',
      plaintext_key: 'ca_test_secret123',
    };

    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify(created), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      })
    );

    let response: { key: ApiKey; plaintextKey: string } | undefined;
    await act(async () => {
      response = await result.current.createKey('New', ['read']);
    });

    expect(response!.key.id).toBe(created.id);
    expect(response!.plaintextKey).toBe('ca_test_secret123');

    const [, init] = mockFetch.mock.calls[1];
    expect(init!.method).toBe('POST');
    expect(JSON.parse(init!.body as string)).toEqual({ label: 'New', scopes: ['read'] });
  });

  it('revokeKey calls DELETE and optimistically removes key', async () => {
    const key1: ApiKey = {
      id: '550e8400-e29b-41d4-a716-446655440001',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      label: 'One',
      scopes: ['read'],
      expires_at: null,
      last_used_at: null,
      created_at: '2024-01-01T00:00:00Z',
    };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ keys: [key1] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const { result } = renderHook(() => useApiKeys(), { wrapper });

    await waitFor(() => {
      expect(result.current.keys).toHaveLength(1);
    });

    mockFetch.mockResolvedValueOnce(
      new Response(null, { status: 204 })
    );

    await act(async () => {
      await result.current.revokeKey(key1.id);
    });

    expect(result.current.keys).toHaveLength(0);

    const [url] = mockFetch.mock.calls[1];
    expect(url).toContain(`/v1/tenants/me/keys/${key1.id}`);
  });

  it('refresh refreshes the key list', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ keys: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const { result } = renderHook(() => useApiKeys(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const key: ApiKey = {
      id: '550e8400-e29b-41d4-a716-446655440001',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      label: 'Test',
      scopes: ['read'],
      expires_at: null,
      last_used_at: null,
      created_at: '2024-01-01T00:00:00Z',
    };

    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ keys: [key] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.keys).toHaveLength(1);
  });
});
