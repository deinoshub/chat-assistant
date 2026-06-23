import { Module } from '@nestjs/common';
import { KbController } from './kb.controller.js';
import { KbService } from './kb.service.js';
import { KbRepository } from './kb.repository.js';
import { DatabaseModule } from '../database/database.module.js';
import { NatsPublisherModule } from '../nats/nats-publisher.module.js';

@Module({
  imports: [DatabaseModule, NatsPublisherModule],
  controllers: [KbController],
  providers: [KbService, KbRepository],
  exports: [KbService],
})
export class KbModule {}
