import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { apiFetch } from './client';
import { clearApiKey, clearBaseUrl, loadAuth, saveApiKey, saveBaseUrl } from './storage';

export interface RequestContextValue {
  apiFetch: <T>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    init?: { body?: unknown; signal?: AbortSignal }
  ) => Promise<T>;
  baseUrl: string;
  apiKey: string;
  setAuth: (baseUrl: string, apiKey: string) => void;
  clearAuth: () => void;
  ready: boolean;
}

export const RequestContext = createContext<RequestContextValue | null>(null);

export const RequestProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [{ baseUrl, apiKey }, setAuthState] = useState(() => loadAuth());
  const ready = Boolean(baseUrl && apiKey);

  const setAuth = useCallback((newBaseUrl: string, newApiKey: string) => {
    saveBaseUrl(newBaseUrl);
    saveApiKey(newApiKey);
    setAuthState({ baseUrl: newBaseUrl, apiKey: newApiKey });
  }, []);

  const clearAuth = useCallback(() => {
    clearBaseUrl();
    clearApiKey();
    setAuthState({ baseUrl: '', apiKey: '' });
  }, []);

  const boundApiFetch = useCallback(
    <T,>(
      method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
      path: string,
      init?: { body?: unknown; signal?: AbortSignal }
    ): Promise<T> => {
      return apiFetch<T>(method, path, { ...init, baseUrl, apiKey });
    },
    [baseUrl, apiKey]
  );

  const value = useMemo(
    () => ({
      apiFetch: boundApiFetch,
      baseUrl,
      apiKey,
      setAuth,
      clearAuth,
      ready,
    }),
    [boundApiFetch, baseUrl, apiKey, setAuth, clearAuth, ready]
  );

  return <RequestContext.Provider value={value}>{children}</RequestContext.Provider>;
};

export function useRequest(): RequestContextValue {
  const ctx = useContext(RequestContext);
  if (!ctx) {
    throw new Error('useRequest must be used within a <RequestProvider>');
  }
  return ctx;
}

export function useApiFetch<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  init?: { body?: unknown; signal?: AbortSignal }
): Promise<T> {
  const { apiFetch } = useRequest();
  return apiFetch<T>(method, path, init);
}
