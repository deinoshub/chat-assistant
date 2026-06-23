import { Module } from '@nestjs/common';
import { ChatService } from './chat.service.js';
import { ChatController } from './chat.controller.js';
import { LlmModule } from '../llm/llm.module.js';
import { RetrievalClientModule } from '../retrieval/retrieval-client.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';

@Module({
  imports: [LlmModule, RetrievalClientModule, ConversationsModule],
  controllers: [ChatController],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
