export type HealthCheckResult = {
  service: string;
  endpoint: 'health' | 'ready';
  status: 'green' | 'yellow' | 'red';
  message?: string;
  latencyMs?: number;
};

export async function pollHealth(
  baseUrl: string,
  serviceName: string,
  endpoint: 'health' | 'ready',
  signal?: AbortSignal
): Promise<HealthCheckResult> {
  const url = `${baseUrl.replace(/\/$/, '')}/${endpoint}`;
  const start = performance.now();

  try {
    const response = await fetch(url, { signal });
    const latencyMs = Math.round(performance.now() - start);

    let body: { status?: string; message?: string } = {};
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        body = (await response.json()) as typeof body;
      } catch {
        // ignore malformed JSON
      }
    }

    if (!response.ok) {
      return {
        service: serviceName,
        endpoint,
        status: 'red',
        message: body.message || response.statusText || `HTTP ${response.status}`,
        latencyMs,
      };
    }

    if (body.status === 'degraded' || body.status === 'warning') {
      return {
        service: serviceName,
        endpoint,
        status: 'yellow',
        message: body.message,
        latencyMs,
      };
    }

    return {
      service: serviceName,
      endpoint,
      status: 'green',
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const message = err instanceof Error ? err.message : String(err);
    return {
      service: serviceName,
      endpoint,
      status: 'red',
      message,
      latencyMs,
    };
  }
}
