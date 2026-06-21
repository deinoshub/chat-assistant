import { Module } from '@nestjs/common';
import { TenantsService } from './tenants.service.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [DatabaseModule],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
