import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EnvSchema, validateEnv } from './env.schema.js';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
      envFilePath: ['.env.local', '.env'],
      // Schema is used by validateEnv; this is required by ConfigModule.
      validationSchema: EnvSchema,
      validationOptions: { abortEarly: false },
    }),
  ],
})
export class AppConfigModule {}
