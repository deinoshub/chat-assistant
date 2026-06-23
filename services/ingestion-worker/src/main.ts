import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filter/all-exceptions.filter.js';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor.js';
import { startTracing } from './observability/tracing.js';

startTracing();

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  const logger = app.get(Logger);
  app.useLogger(logger);

  app.useGlobalFilters(new AllExceptionsFilter(logger));
  app.useGlobalInterceptors(new RequestIdInterceptor(logger));

  const config = app.get(ConfigService);
  const port = config.get<number>('HTTP_PORT', 3002);

  await app.listen(port, '0.0.0.0');
  logger.log(`ingestion-worker listening on :${port} (${config.get<string>('NODE_ENV')})`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Fatal error during bootstrap:', err);
  process.exit(1);
});
