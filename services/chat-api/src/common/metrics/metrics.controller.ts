import { Controller, Get, Header } from '@nestjs/common';
import { collectDefaultMetrics, Registry } from 'prom-client';
import { Public } from '../../auth/public.decorator.js';

const registry = new Registry();
collectDefaultMetrics({ register: registry });

/**
 * Prometheus scrape endpoint.
 * No auth — exposed only on internal network (firewalled in production).
 * In chunk 10, this will be replaced by @willsoto/nestjs-prometheus with full metric
 * coverage for chat, llm, retrieval, ingestion. For chunk 3 we expose Node defaults
 * (process_cpu, process_memory, nodejs_eventloop_lag, etc.) so Prometheus has targets.
 */
@Controller()
export class MetricsController {
  @Public()
  @Get('metrics')
  @Header('Content-Type', registry.contentType)
  async metrics(): Promise<string> {
    return registry.metrics();
  }
}
