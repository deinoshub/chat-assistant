import { Global, Module } from '@nestjs/common';
import { MetricsService } from './metrics.service.js';
import { HttpMetricsInterceptor } from './metrics.interceptor.js';
import { MetricsController } from './metrics.controller.js';

@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsService, HttpMetricsInterceptor],
  exports: [MetricsService, HttpMetricsInterceptor],
})
export class ObservabilityModule {}
