import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { RetrievalClientService } from './retrieval-client.service.js';

@Module({
  imports: [HttpModule],
  providers: [RetrievalClientService],
  exports: [RetrievalClientService],
})
export class RetrievalClientModule {}
