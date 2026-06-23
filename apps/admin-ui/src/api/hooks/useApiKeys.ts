import { useCallback, useEffect, useState } from 'react';
import { useRequest } from '../RequestContext';
import { ApiError } from '../errors';
import type { ApiKey, CreateApiKeyResponse } from '@chat-assistant/contracts';

export interface UseApiKeysResult {
  keys: ApiKey[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createKey: (label: string, scopes: string[]) => Promise<{ key: ApiKey; plaintextKey: string }>;
  revokeKey: (id: string) => Promise<void>;
}

export function useApiKeys(): UseApiKeysResult {
  const { apiFetch } = useRequest();
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ keys: ApiKey[] }>('GET', '/v1/tenants/me/keys');
      setKeys(data.keys);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to load API keys';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch]);

  const createKey = useCallback(
    async (label: string, scopes: string[]): Promise<{ key: ApiKey; plaintextKey: string }> => {
      const data = await apiFetch<CreateApiKeyResponse>('POST', '/v1/tenants/me/keys', {
        body: { label: label || undefined, scopes },
      });
      return { key: data, plaintextKey: data.plaintext_key };
    },
    [apiFetch]
  );

  const revokeKey = useCallback(
    async (id: string): Promise<void> => {
      setKeys((prev) => prev.filter((k) => k.id !== id));
      try {
        await apiFetch<void>('DELETE', `/v1/tenants/me/keys/${id}`);
      } catch {
        // Re-fetch on failure to restore correct state
        await refresh();
      }
    },
    [apiFetch, refresh]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { keys, isLoading, error, refresh, createKey, revokeKey };
}
