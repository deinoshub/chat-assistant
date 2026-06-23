import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { AppLoggerModule } from './common/logger/logger.module.js';
import { DatabaseModule } from './database/database.module.js';
import { RedisModule } from './redis/redis.module.js';
import { AuthModule } from './auth/auth.module.js';
import { RateLimitModule } from './rate-limit/rate-limit.module.js';
import { HealthModule } from './common/health/health.module.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { LlmModule } from './llm/llm.module.js';
import { RetrievalClientModule } from './retrieval/retrieval-client.module.js';
import { ConversationsModule } from './conversations/conversations.module.js';
import { ChatModule } from './chat/chat.module.js';
import { NatsPublisherModule } from './nats/nats-publisher.module.js';
import { KbModule } from './kb/kb.module.js';

/**
 * Root application module. Order of imports:
 *   1. Config (env validation, global)
 *   2. Logger (global, depends on config)
 *   3. Database + Redis (global infra)
 *   4. Auth (API key guard, tenant context)
 *   5. Rate limit (depends on tenant context + Redis)
 *   6. Domain modules: LLM, Retrieval client, Conversations, Chat, Health, Metrics
 *
 * Importing LlmModule here ensures LlmProviderFactory is constructed at boot
 * — a missing API key will fail the entire app startup (fail-fast).
 */
@Module({
  imports: [
    AppConfigModule,
    AppLoggerModule,
    DatabaseModule,
    RedisModule,
    AuthModule,
    RateLimitModule,
    LlmModule,
    RetrievalClientModule,
    NatsPublisherModule,
    ConversationsModule,
    ChatModule,
    KbModule,
    HealthModule,
    ObservabilityModule,
  ],
})
export class AppModule {}
