import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ApiKeyGuard } from './api-key.guard.js';
import { AuthController } from './auth.controller.js';
import { TenantContextMiddleware } from './tenant-context.middleware.js';
import { TenantsModule } from '../tenants/tenants.module.js';
import { DatabaseModule } from '../database/database.module.js';

/**
 * Auth module: registers the global ApiKeyGuard and the bootstrap/admin endpoints.
 *
 * The guard is registered as APP_GUARD so it runs on every route automatically —
 * mark routes `@Public()` to skip.
 *
 * The TenantContextMiddleware establishes an ALS scope for each request.
 */
@Module({
  imports: [DatabaseModule, TenantsModule],
  controllers: [AuthController],
  providers: [
    ApiKeyGuard,
    {
      provide: APP_GUARD,
      useClass: ApiKeyGuard,
    },
  ],
  exports: [ApiKeyGuard],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TenantContextMiddleware).forRoutes('*');
  }
}
