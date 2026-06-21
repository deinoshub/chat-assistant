import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filter/all-exceptions.filter.js';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });

  // Logger (Pino) — registered globally, used by `app.useLogger`.
  const logger = app.get(Logger);
  app.useLogger(logger);

  // Global filter (must be registered first so it catches everything).
  app.useGlobalFilters(new AllExceptionsFilter(logger));

  // Generate / propagate X-Request-Id on every request.
  app.useGlobalInterceptors(new RequestIdInterceptor());

  // Body validation (defense-in-depth alongside ZodPipe).
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: false,
    }),
  );

  // CORS — narrow allowlist in production via env (chunk 13 runbook).
  app.enableCors({
    origin: true, // TODO: replace with per-tenant allowed_origins in Chunk 13
    credentials: true,
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('CHAT_API_PORT', 3000);

  await app.listen(port, '0.0.0.0');
  logger.log(`chat-api listening on :${port} (${config.get<string>('NODE_ENV')})`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Fatal error during bootstrap:', err);
  process.exit(1);
});
