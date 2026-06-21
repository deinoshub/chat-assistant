import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { AppLoggerModule } from './common/logger/logger.module.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthModule } from './common/health/health.module.js';
import { MetricsModule } from './common/metrics/metrics.module.js';
import { LlmModule } from './llm/llm.module.js';

/**
 * Root application module. Order of imports:
 *   1. Config (env validation, global)
 *   2. Logger (global, depends on config)
 *   3. Database (global, provides pg pool)
 *   4. Domain modules: Auth (guards), LLM, Health, Metrics
 *
 * Importing LlmModule here ensures LlmProviderFactory is constructed at boot
 * — a missing API key will fail the entire app startup (fail-fast).
 *
 * Future modules to add (Chunk 6+): ChatModule, ConversationsModule, KbModule
 */
@Module({
  imports: [
    AppConfigModule,
    AppLoggerModule,
    DatabaseModule,
    AuthModule,
    LlmModule,
    HealthModule,
    MetricsModule,
  ],
})
export class AppModule {}
