import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filter/all-exceptions.filter.js';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor.js';
import { HttpMetricsInterceptor } from './observability/metrics.interceptor.js';
import { MetricsService } from './observability/metrics.service.js';
import { startTracing } from './observability/tracing.js';

startTracing();

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  const logger = app.get(Logger);
  app.useLogger(logger);

  const metrics = app.get(MetricsService);

  app.useGlobalFilters(new AllExceptionsFilter(logger));
  app.useGlobalInterceptors(
    new RequestIdInterceptor(),
    new HttpMetricsInterceptor(metrics, logger),
  );

  const config = app.get(ConfigService);
  const port = config.get<number>('RETRIEVAL_SERVICE_PORT', 3001);

  await app.listen(port, '0.0.0.0');
  logger.log(`retrieval-service listening on :${port} (${config.get<string>('NODE_ENV')})`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Fatal error during bootstrap:', err);
  process.exit(1);
});
