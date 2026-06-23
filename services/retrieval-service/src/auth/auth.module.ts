import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { InternalTokenGuard } from './internal-token.guard.js';

/**
 * Auth module: registers the global InternalTokenGuard.
 * Mark routes `@Public()` to skip.
 */
@Module({
  providers: [
    InternalTokenGuard,
    {
      provide: APP_GUARD,
      useClass: InternalTokenGuard,
    },
  ],
  exports: [InternalTokenGuard],
})
export class AuthModule {}
