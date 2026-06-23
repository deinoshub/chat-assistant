import { MetricsService } from '../../../src/observability/metrics.service.js';
import { Logger } from 'nestjs-pino';
import type { ConfigService } from '@nestjs/config';

function buildService(): MetricsService {
  const config = {
    get: (key: string, fallback?: string) => {
      if (key === 'METRICS_ENABLED') return fallback ?? 'true';
      return fallback;
    },
  } as unknown as ConfigService;
  const logger = {
    log: () => undefined,
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    trace: () => undefined,
    fatal: () => undefined,
  } as unknown as Logger;
  return new MetricsService(config, logger);
}

describe('observability/MetricsService', () => {
  it('exposes prometheus format with default + custom metrics', async () => {
    const service = buildService();
    // Trigger a sample counter increment.
    service.httpRequestsTotal.inc({ method: 'GET', route: '/test', status: '200' });
    service.chatMessagesTotal.inc({ tenant_plan: 'free', stream: 'true' });

    const output = await service.scrape();
    expect(output).toContain('# HELP');
    expect(output).toContain('# TYPE');
    expect(output).toContain('chat_api_http_requests_total');
    expect(output).toContain('chat_api_chat_messages_total');
    expect(output).toContain('process_cpu_user_seconds_total');
  });

  it('records histogram observations', async () => {
    const service = buildService();
    service.httpRequestDuration.observe(
      { method: 'POST', route: '/v1/chat', status: '200' },
      0.123,
    );
    const output = await service.scrape();
    expect(output).toContain('chat_api_http_request_duration_seconds_bucket');
    expect(output).toContain('chat_api_http_request_duration_seconds_count');
    expect(output).toContain('chat_api_http_request_duration_seconds_sum');
  });
});
