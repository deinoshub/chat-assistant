import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { AppLoggerModule } from './common/logger/logger.module.js';
import { DatabaseModule } from './database/database.module.js';
import { RedisModule } from './redis/redis.module.js';
import { NatsModule } from './nats/nats.module.js';
import { EmbeddingsModule } from './embeddings/embeddings.module.js';
import { IngestionModule } from './ingestion/ingestion.module.js';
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
    NatsModule,
    EmbeddingsModule,
    IngestionModule,
    HealthModule,
    ObservabilityModule,
  ],
})
export class AppModule {}
