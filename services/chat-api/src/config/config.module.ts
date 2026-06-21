import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './env.schema.js';

/**
 * Global config module. Loads .env (if present), validates against Zod schema,
 * and exposes `ConfigService` everywhere.
 */
@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
      envFilePath: ['.env.local', '.env', '../../.env'],
    }),
  ],
  exports: [ConfigModule],
})
export class AppConfigModule {}
