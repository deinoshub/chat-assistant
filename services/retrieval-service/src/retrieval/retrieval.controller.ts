import { Body, Controller, Post } from '@nestjs/common';
import { RetrieveRequestSchema, type RetrieveResponse } from '@chat-assistant/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { RetrievalService } from './retrieval.service.js';
import { UnauthorizedError } from '../common/filter/all-exceptions.filter.js';

/**
 * Internal HTTP endpoint for KB retrieval.
 *
 * Called only by chat-api (with INTERNAL_TOKEN). Not exposed publicly.
 *
 * Body: RetrieveRequest (validated via Zod)
 * Response: RetrieveResponse (chunks + timings_ms)
 */
@Controller('v1')
export class RetrievalController {
  constructor(private readonly retrieval: RetrievalService) {}

  @Post('retrieve')
  async retrieve(
    @Body(new ZodPipe(RetrieveRequestSchema))
    body: import('zod').infer<typeof RetrieveRequestSchema>,
  ): Promise<RetrieveResponse> {
    if (!body.tenant_id) {
      // Defensive — Zod already requires tenant_id, but TypeScript needs the check.
      throw new UnauthorizedError('tenant_id is required');
    }
    const result = await this.retrieval.retrieve({
      tenantId: body.tenant_id,
      query: body.query,
      topK: body.top_k ?? 5,
      rerank: body.rerank ?? true,
      documentIds: body.document_ids ?? [],
    });
    return {
      chunks: result.chunks,
      timings_ms: result.timings,
    };
  }
}
