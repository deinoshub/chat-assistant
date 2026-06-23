import type { ChunkRow } from './types.js';

/**
 * Reciprocal Rank Fusion (RRF) — merges two ranked lists into a single ranking.
 *
 * For each item, compute:
 *   rrf_score = 1 / (k + rank_vector) + 1 / (k + rank_bm25)
 *
 * `k` controls how much weight lower-ranked items get. k=60 is the standard
 * value from the original RRF paper (Cormack et al., 2009) — it works well
 * across many datasets.
 *
 * Items present in only one list still get a score from that list's rank.
 * Items in neither list are absent.
 *
 * Output is sorted by rrf_score descending.
 */
export interface RrfInput {
  vectorResults: ChunkRow[]; // already sorted by vector distance ascending
  bm25Results: ChunkRow[]; // already sorted by bm25 rank descending
  k: number;
}

export interface RrfOutput {
  /** Map of chunk_id → fused score. */
  scores: Map<string, number>;
  /** All unique chunk rows, in no particular order. */
  rows: Map<string, ChunkRow>;
}

export function reciprocalRankFusion({ vectorResults, bm25Results, k }: RrfInput): RrfOutput {
  const scores = new Map<string, number>();
  const rows = new Map<string, ChunkRow>();

  for (let i = 0; i < vectorResults.length; i++) {
    const row = vectorResults[i];
    const rank = i + 1;
    scores.set(row.chunk_id, (scores.get(row.chunk_id) ?? 0) + 1 / (k + rank));
    rows.set(row.chunk_id, row);
  }

  for (let i = 0; i < bm25Results.length; i++) {
    const row = bm25Results[i];
    const rank = i + 1;
    scores.set(row.chunk_id, (scores.get(row.chunk_id) ?? 0) + 1 / (k + rank));
    rows.set(row.chunk_id, row);
  }

  return { scores, rows };
}

/**
 * Convert vector cosine distance (0..2) into a similarity-like score (0..1).
 * Cosine distance d = 1 - cos(θ), so similarity = 1 - d.
 *
 * NOTE: This is NOT used in the fused RRF score (RRF uses ranks, not values).
 * It's exposed for diagnostics + the rerank step's input.
 */
export function distanceToSimilarity(distance: number): number {
  return Math.max(0, Math.min(1, 1 - distance));
}

/**
 * Simple keyword-overlap rerank.
 *
 * For each candidate chunk, compute the fraction of query tokens that appear
 * (case-insensitive) in the chunk content. Multiply the RRF score by
 * (1 + overlap_fraction) — so chunks with more overlap float up, but pure
 * semantic matches without exact overlap are not punished too harshly.
 *
 * This is a lightweight stand-in for cross-encoder reranking. A real
 * cross-encoder (e.g., `cross-encoder/ms-marco-MiniLM-L-6-v2`) can replace
 * this in a future chunk without changing the surrounding code.
 */
export interface RerankInput {
  query: string;
  scores: Map<string, number>;
  rows: Map<string, ChunkRow>;
}

export function keywordOverlapRerank({ query, scores, rows }: RerankInput): Map<string, number> {
  const queryTokens = new Set(
    query
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.replace(/[^\p{L}\p{N}]/gu, ''))
      .filter((t) => t.length >= 2),
  );

  if (queryTokens.size === 0) {
    return scores;
  }

  const reranked = new Map<string, number>();
  for (const [chunkId, baseScore] of scores.entries()) {
    const row = rows.get(chunkId);
    if (!row) {
      reranked.set(chunkId, baseScore);
      continue;
    }
    const contentLower = row.content.toLowerCase();
    let hits = 0;
    for (const t of queryTokens) {
      if (contentLower.includes(t)) hits++;
    }
    const overlap = hits / queryTokens.size;
    reranked.set(chunkId, baseScore * (1 + overlap));
  }
  return reranked;
}
