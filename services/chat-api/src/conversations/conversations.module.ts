import { Module } from '@nestjs/common';
import { ConversationsRepository } from './conversations.repository.js';
import { ConversationsService } from './conversations.service.js';
import { ConversationsController } from './conversations.controller.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [DatabaseModule],
  providers: [ConversationsRepository, ConversationsService],
  controllers: [ConversationsController],
  exports: [ConversationsService, ConversationsRepository],
})
export class ConversationsModule {}
