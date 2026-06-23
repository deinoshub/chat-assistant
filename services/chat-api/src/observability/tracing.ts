import { NodeSDK } from '@opentelemetry/sdk-node';
import { Resource } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { IORedisInstrumentation } from '@opentelemetry/instrumentation-ioredis';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';

if (process.env.OTEL_DEBUG === 'true') {
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.INFO);
}

const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
const serviceName = process.env.OTEL_SERVICE_NAME ?? 'chat-api';
const serviceVersion = process.env.npm_package_version ?? '0.0.0';
const nodeEnv = process.env.NODE_ENV ?? 'development';

const resource = new Resource({
  [ATTR_SERVICE_NAME]: serviceName,
  [ATTR_SERVICE_VERSION]: serviceVersion,
  'deployment.environment': nodeEnv,
});

/**
 * Set up OpenTelemetry SDK with auto-instrumentations for HTTP, pg, and ioredis.
 *
 * - If OTEL_EXPORTER_OTLP_ENDPOINT is set, exports via OTLP/HTTP.
 * - Otherwise, falls back to a console exporter so spans are visible in dev logs.
 * - The SDK is started lazily via `startTracing()` so importing this module
 *   is side-effect free.
 */
let started = false;

export function startTracing(): void {
  if (started) return;
  started = true;

  const traceExporter = otlpEndpoint
    ? new OTLPTraceExporter({ url: `${otlpEndpoint.replace(/\/$/, '')}/v1/traces` })
    : undefined;

  const sdk = new NodeSDK({
    resource,
    traceExporter,
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) => {
          const url = req.url ?? '';
          // Don't trace metrics scrapes or health checks.
          return url === '/metrics' || url === '/health' || url === '/ready';
        },
      }),
      new PgInstrumentation(),
      new IORedisInstrumentation(),
    ],
  });

  try {
    sdk.start();
    // eslint-disable-next-line no-console
    console.log(
      `[otel] tracing started: service=${serviceName} endpoint=${otlpEndpoint ?? 'console'}`,
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[otel] failed to start tracing:', err);
  }

  const shutdown = async (): Promise<void> => {
    try {
      await sdk.shutdown();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[otel] shutdown error:', err);
    }
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
