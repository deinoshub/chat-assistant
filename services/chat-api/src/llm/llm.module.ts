import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LlmService } from './llm.service.js';
import { LlmProviderFactory } from './providers/provider.factory.js';
import { AuthModule } from '../auth/auth.module.js';

/**
 * LLM module — provides LlmService and LlmProviderFactory.
 *
 * The factory is instantiated eagerly (not lazy) so missing API keys fail
 * at module init, not on first request.
 */
@Module({
  imports: [ConfigModule, AuthModule],
  providers: [
    {
      provide: LlmProviderFactory,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new LlmProviderFactory(
          config.get<string>('OPENAI_API_KEY'),
          config.get<string>('ANTHROPIC_API_KEY'),
          config.get<string>('GOOGLE_API_KEY'),
        ),
    },
    LlmService,
  ],
  exports: [LlmService, LlmProviderFactory],
})
export class LlmModule {}
