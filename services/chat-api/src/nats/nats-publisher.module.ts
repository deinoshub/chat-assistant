import { Global, Module } from '@nestjs/common';
import { NatsPublisherService } from './nats-publisher.service.js';

@Global()
@Module({
  providers: [NatsPublisherService],
  exports: [NatsPublisherService],
})
export class NatsPublisherModule {}
