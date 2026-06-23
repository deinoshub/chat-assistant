import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { AppLoggerModule } from './common/logger/logger.module.js';
import { DatabaseModule } from './database/database.module.js';
import { RedisModule } from './redis/redis.module.js';
import { AuthModule } from './auth/auth.module.js';
import { EmbeddingsModule } from './embeddings/embeddings.module.js';
import { RetrievalModule } from './retrieval/retrieval.module.js';
import { HealthModule } from './common/health/health.module.js';
import { ObservabilityModule } from './observability/observability.module.js';

/**
 * Root application module.
 */
@Module({
  imports: [
    AppConfigModule,
    AppLoggerModule,
    DatabaseModule,
    RedisModule,
    AuthModule,
    EmbeddingsModule,
    RetrievalModule,
    HealthModule,
    ObservabilityModule,
  ],
})
export class AppModule {}
