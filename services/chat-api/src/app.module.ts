import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { AppLoggerModule } from './common/logger/logger.module.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthModule } from './common/health/health.module.js';
import { MetricsModule } from './common/metrics/metrics.module.js';

/**
 * Root application module. Order of imports:
 *   1. Config (env validation, global)
 *   2. Logger (global, depends on config)
 *   3. Database (global, provides pg pool)
 *   4. Domain modules: Auth (guards), Health, Metrics
 *
 * Future modules to add (Chunk 4+): ChatModule, ConversationsModule, KbModule
 */
@Module({
  imports: [
    AppConfigModule,
    AppLoggerModule,
    DatabaseModule,
    AuthModule,
    HealthModule,
    MetricsModule,
  ],
})
export class AppModule {}
