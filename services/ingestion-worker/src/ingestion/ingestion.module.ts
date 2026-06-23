import { Module } from '@nestjs/common';
import { IngestionService } from './ingestion.service.js';
import { IngestionController } from './ingestion.controller.js';
import { DatabaseModule } from '../database/database.module.js';
import { EmbeddingsModule } from '../embeddings/embeddings.module.js';
import { NatsModule } from '../nats/nats.module.js';

@Module({
  imports: [DatabaseModule, EmbeddingsModule, NatsModule],
  providers: [IngestionService, IngestionController],
})
export class IngestionModule {}
