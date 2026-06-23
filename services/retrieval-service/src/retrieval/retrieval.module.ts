import { Module } from '@nestjs/common';
import { RetrievalService } from './retrieval.service.js';
import { RetrievalController } from './retrieval.controller.js';
import { EmbeddingsModule } from '../embeddings/embeddings.module.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [EmbeddingsModule, DatabaseModule],
  controllers: [RetrievalController],
  providers: [RetrievalService],
  exports: [RetrievalService],
})
export class RetrievalModule {}
