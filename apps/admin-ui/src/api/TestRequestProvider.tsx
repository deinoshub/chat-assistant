import React, { useMemo } from 'react';
import { RequestContext } from './RequestContext';
import type { RequestContextValue } from './RequestContext';

interface TestRequestProviderProps {
  children: React.ReactNode;
  value?: Partial<RequestContextValue>;
}

export function TestRequestProvider({
  children,
  value = {},
}: TestRequestProviderProps): JSX.Element {
  const merged = useMemo<RequestContextValue>(
    () => ({
      apiFetch: async () => ({} as never),
      baseUrl: '',
      apiKey: '',
      setAuth: () => {},
      clearAuth: () => {},
      ready: false,
      ...value,
    }),
    [value]
  );

  return (
    <RequestContext.Provider value={merged}>{children}</RequestContext.Provider>
  );
}
