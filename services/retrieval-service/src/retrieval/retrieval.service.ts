import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { DatabaseService } from '../database/database.service.js';
import { EmbeddingsService } from '../embeddings/embeddings.service.js';
import {
  reciprocalRankFusion,
  keywordOverlapRerank,
  distanceToSimilarity,
} from './hybrid-search.js';
import type { ChunkRow, RetrievedChunk, RetrievalTimings } from './types.js';
import { RetrievedChunkSchema, ErrorCode } from '@chat-assistant/contracts';
import { DomainError } from '../common/filter/all-exceptions.filter.js';

/**
 * Hybrid retrieval orchestrator.
 *
 * Pipeline:
 *   1. Embed query (Redis cache via EmbeddingsService)
 *   2. Parallel: vector search (pgvector cosine) + BM25 search (tsvector ts_rank_cd)
 *   3. Reciprocal Rank Fusion (RRF, k=60)
 *   4. Optional rerank (keyword overlap boost)
 *   5. Return top-K chunks with citations + diagnostic timings
 *
 * All queries are tenant-scoped via WHERE tenant_id = $1.
 * Row-Level Security (migration 0002) is the defense-in-depth.
 */
@Injectable()
export class RetrievalService {
  private readonly vectorTopK: number;
  private readonly bm25TopK: number;
  private readonly fusionK: number;

  constructor(
    private readonly db: DatabaseService,
    private readonly embeddings: EmbeddingsService,
    @Inject(Logger) private readonly logger: Logger,
    config: ConfigService,
  ) {
    this.vectorTopK = config.get<number>('HYBRID_VECTOR_TOP_K', 50);
    this.bm25TopK = config.get<number>('HYBRID_BM25_TOP_K', 50);
    this.fusionK = config.get<number>('HYBRID_FUSION_K', 60);
  }

  async retrieve(params: {
    tenantId: string;
    query: string;
    topK: number;
    rerank: boolean;
    documentIds: string[];
  }): Promise<{ chunks: RetrievedChunk[]; timings: RetrievalTimings }> {
    const startTotal = performance.now();

    // Step 1: embed query
    const t0 = performance.now();
    const embedding = await this.embeddings.embedQuery(params.tenantId, params.query);
    const tEmbed = performance.now() - t0;

    // Format embedding for pgvector — '[v1,v2,v3]' literal.
    const embeddingLiteral = `[${embedding.join(',')}]`;

    // Step 2a + 2b: parallel vector + BM25 search
    const [vectorResults, bm25Results] = await Promise.all([
      this.vectorSearch(params.tenantId, embeddingLiteral, params.documentIds),
      this.bm25Search(params.tenantId, params.query, params.documentIds),
    ]);
    const tVec = vectorResults.timingsMs;
    const tBm = bm25Results.timingsMs;

    // Step 3: RRF fusion
    const tFuse0 = performance.now();
    const fused = reciprocalRankFusion({
      vectorResults: vectorResults.rows,
      bm25Results: bm25Results.rows,
      k: this.fusionK,
    });
    const tFuse = performance.now() - tFuse0;

    // Step 4: optional rerank
    let tRerank: number | undefined;
    let finalScores: Map<string, number>;
    if (params.rerank) {
      const tR0 = performance.now();
      finalScores = keywordOverlapRerank({
        query: params.query,
        scores: fused.scores,
        rows: fused.rows,
      });
      tRerank = performance.now() - tR0;
    } else {
      finalScores = fused.scores;
    }

    // Step 5: sort + truncate to topK
    const sorted = [...finalScores.entries()].sort((a, b) => b[1] - a[1]).slice(0, params.topK);

    const chunks: RetrievedChunk[] = sorted.map(([chunkId, fusedScore]) => {
      const row = fused.rows.get(chunkId);
      if (!row) {
        throw new DomainError(ErrorCode.RETRIEVAL_FAILED, `Missing chunk row for ${chunkId}`);
      }
      const vectorSim =
        row.vector_distance != null ? distanceToSimilarity(row.vector_distance) : null;
      const bm25Score = row.bm25_rank ?? null;
      // Normalize fused RRF score to 0..1 via soft-cap. RRF scores for top items
      // typically land in [0.01, 0.05] — we map with / 0.05 and clamp.
      const fusedNormalized = Math.min(1, fusedScore / 0.05);
      const finalScore = Math.min(1, fusedNormalized);

      return RetrievedChunkSchema.parse({
        chunk_id: row.chunk_id,
        document_id: row.document_id,
        document_title: row.document_title,
        content: row.content,
        snippet: row.content.length > 500 ? row.content.slice(0, 500) + '…' : row.content,
        score: finalScore,
        metadata: {
          ...row.metadata,
          _retrieval: { rrf: fusedScore, vector_sim: vectorSim, bm25: bm25Score },
        },
      });
    });

    const totalMs = performance.now() - startTotal;
    const timings: RetrievalTimings = {
      embed: tEmbed,
      vector_search: tVec,
      bm25_search: tBm,
      fusion: tFuse,
      rerank: tRerank,
      total: totalMs,
    };

    this.logger.debug(
      {
        tenantId: params.tenantId,
        queryLength: params.query.length,
        vectorHits: vectorResults.rows.length,
        bm25Hits: bm25Results.rows.length,
        finalChunks: chunks.length,
        timings,
      },
      'retrieval.done',
    );

    return { chunks, timings };
  }

  // ---------------------------------------------------------------------------
  // Internal: vector search
  // ---------------------------------------------------------------------------

  private async vectorSearch(
    tenantId: string,
    embeddingLiteral: string,
    documentIds: string[],
  ): Promise<{ rows: ChunkRow[]; timingsMs: number }> {
    const start = performance.now();
    const docFilter = documentIds.length > 0 ? `AND document_id = ANY($3::uuid[])` : '';
    const params: unknown[] = [tenantId, embeddingLiteral];
    if (documentIds.length > 0) params.push(documentIds);

    const sql = `
      SELECT
        c.id          AS chunk_id,
        c.document_id AS document_id,
        d.title       AS document_title,
        c.content     AS content,
        c.metadata    AS metadata,
        (c.embedding <=> $2::vector) AS vector_distance,
        NULL::float4  AS bm25_rank
      FROM kb_chunks c
      JOIN kb_documents d ON d.id = c.document_id
      WHERE c.tenant_id = $1
        ${docFilter}
      ORDER BY c.embedding <=> $2::vector
      LIMIT ${this.vectorTopK}
    `;

    try {
      const result = await this.db.query<ChunkRow>(sql, params);
      return { rows: result.rows, timingsMs: performance.now() - start };
    } catch (err) {
      throw new DomainError(
        ErrorCode.RETRIEVAL_FAILED,
        `vector search failed: ${(err as Error).message}`,
        { tenantId },
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Internal: BM25 search
  // ---------------------------------------------------------------------------

  private async bm25Search(
    tenantId: string,
    query: string,
    documentIds: string[],
  ): Promise<{ rows: ChunkRow[]; timingsMs: number }> {
    const start = performance.now();
    const docFilter = documentIds.length > 0 ? `AND c.document_id = ANY($3::uuid[])` : '';
    const params: unknown[] = [tenantId, query];
    if (documentIds.length > 0) params.push(documentIds);

    const sql = `
      SELECT
        c.id              AS chunk_id,
        c.document_id     AS document_id,
        d.title           AS document_title,
        c.content         AS content,
        c.metadata        AS metadata,
        NULL::float4      AS vector_distance,
        ts_rank_cd(c.tsv, plainto_tsquery('english', $2)) AS bm25_rank
      FROM kb_chunks c
      JOIN kb_documents d ON d.id = c.document_id
      WHERE c.tenant_id = $1
        AND c.tsv @@ plainto_tsquery('english', $2)
        ${docFilter}
      ORDER BY bm25_rank DESC
      LIMIT ${this.bm25TopK}
    `;

    try {
      const result = await this.db.query<ChunkRow>(sql, params);
      return { rows: result.rows, timingsMs: performance.now() - start };
    } catch (err) {
      throw new DomainError(
        ErrorCode.RETRIEVAL_FAILED,
        `BM25 search failed: ${(err as Error).message}`,
        { tenantId },
      );
    }
  }
}
