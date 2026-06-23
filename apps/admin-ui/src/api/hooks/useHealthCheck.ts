import { useQuery } from '@tanstack/react-query';
import { pollHealth, type HealthCheckResult } from '../health';

export interface UseHealthCheckOptions {
  enabled?: boolean;
  refetchInterval?: number;
}

export function useHealthCheck(
  baseUrl: string | undefined,
  serviceName: string,
  endpoint: 'health' | 'ready',
  opts?: UseHealthCheckOptions
) {
  const { data, isLoading, error, refetch } = useQuery<HealthCheckResult>({
    queryKey: ['health', serviceName, endpoint],
    queryFn: ({ signal }) => pollHealth(baseUrl!, serviceName, endpoint, signal),
    enabled: !!baseUrl && (opts?.enabled ?? true),
    refetchInterval: opts?.refetchInterval ?? 10_000,
  });

  return { data, isLoading, error, refetch };
}
