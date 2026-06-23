import {
  reciprocalRankFusion,
  keywordOverlapRerank,
  distanceToSimilarity,
} from '../../../src/retrieval/hybrid-search.js';
import type { ChunkRow } from '../../../src/retrieval/types.js';

function row(id: string, content: string, opts: Partial<ChunkRow> = {}): ChunkRow {
  return {
    chunk_id: id,
    document_id: `doc-${id}`,
    document_title: `Doc ${id}`,
    content,
    metadata: {},
    vector_distance: null,
    bm25_rank: null,
    ...opts,
  };
}

describe('retrieval/hybrid-search — reciprocalRankFusion', () => {
  it('returns empty when both lists are empty', () => {
    const out = reciprocalRankFusion({ vectorResults: [], bm25Results: [], k: 60 });
    expect(out.scores.size).toBe(0);
    expect(out.rows.size).toBe(0);
  });

  it('scores items present in only one list', () => {
    const out = reciprocalRankFusion({
      vectorResults: [row('a', 'A'), row('b', 'B')],
      bm25Results: [row('c', 'C')],
      k: 60,
    });
    expect(out.scores.size).toBe(3);
    expect(out.scores.get('a')).toBeCloseTo(1 / 61, 5);
    expect(out.scores.get('b')).toBeCloseTo(1 / 62, 5);
    expect(out.scores.get('c')).toBeCloseTo(1 / 61, 5);
  });

  it('boosts items present in both lists', () => {
    const out = reciprocalRankFusion({
      vectorResults: [row('a', 'A'), row('b', 'B'), row('c', 'C')],
      bm25Results: [row('a', 'A'), row('x', 'X')],
      k: 60,
    });
    // 'a' is rank 1 in both → highest score.
    expect(out.scores.get('a')).toBeCloseTo(2 / 61, 5);
    // 'b' is rank 2 in vector only.
    expect(out.scores.get('b')).toBeCloseTo(1 / 62, 5);
  });

  it('respects k parameter', () => {
    const k10 = reciprocalRankFusion({
      vectorResults: [row('a', 'A')],
      bm25Results: [],
      k: 10,
    });
    expect(k10.scores.get('a')).toBeCloseTo(1 / 11, 5);

    const k60 = reciprocalRankFusion({
      vectorResults: [row('a', 'A')],
      bm25Results: [],
      k: 60,
    });
    expect(k60.scores.get('a')).toBeCloseTo(1 / 61, 5);
    // Larger k gives smaller scores (less weight to rank 1).
    expect(k10.scores.get('a')).toBeGreaterThan(k60.scores.get('a')!);
  });

  it('preserves row data alongside scores', () => {
    const a = row('a', 'hello world', { vector_distance: 0.1 });
    const out = reciprocalRankFusion({
      vectorResults: [a],
      bm25Results: [],
      k: 60,
    });
    expect(out.rows.get('a')).toEqual(a);
  });
});

describe('retrieval/hybrid-search — keywordOverlapRerank', () => {
  it('leaves scores unchanged when query has no tokens', () => {
    const scores = new Map([['a', 0.05]]);
    const rows = new Map([['a', row('a', 'hello world')]]);
    const out = keywordOverlapRerank({ query: '', scores, rows });
    expect(out.get('a')).toBe(0.05);
  });

  it('boosts chunks with exact keyword overlap', () => {
    const scores = new Map([
      ['a', 0.04],
      ['b', 0.04],
    ]);
    const rows = new Map([
      ['a', row('a', 'the cat sat on the mat')],
      ['b', row('b', 'completely unrelated content here')],
    ]);
    const out = keywordOverlapRerank({ query: 'cat mat', scores, rows });
    expect(out.get('a')!).toBeGreaterThan(out.get('b')!);
    // 'cat' and 'mat' both appear → overlap = 2/2 = 1.0 → × 2.0
    expect(out.get('a')).toBeCloseTo(0.08, 5);
  });

  it('partially boosts chunks with partial overlap', () => {
    const scores = new Map([
      ['a', 0.04],
      ['b', 0.04],
    ]);
    const rows = new Map([
      ['a', row('a', 'one two three four')],
      ['b', row('b', 'five six seven eight')],
    ]);
    // query "two eight" — 'a' has 1/2, 'b' has 1/2.
    const out = keywordOverlapRerank({ query: 'two eight', scores, rows });
    expect(out.get('a')).toBeCloseTo(0.04 * 1.5, 5);
    expect(out.get('b')).toBeCloseTo(0.04 * 1.5, 5);
  });

  it('is case-insensitive', () => {
    const scores = new Map([['a', 0.04]]);
    const rows = new Map([['a', row('a', 'HELLO World')]]);
    const out = keywordOverlapRerank({ query: 'hello world', scores, rows });
    expect(out.get('a')).toBeCloseTo(0.08, 5);
  });

  it('strips punctuation from query tokens', () => {
    const scores = new Map([['a', 0.04]]);
    const rows = new Map([['a', row('a', 'the quick fox jumps')]]);
    const out = keywordOverlapRerank({ query: 'quick, fox!', scores, rows });
    expect(out.get('a')).toBeCloseTo(0.08, 5);
  });
});

describe('retrieval/hybrid-search — distanceToSimilarity', () => {
  it('converts distance 0 to similarity 1', () => {
    expect(distanceToSimilarity(0)).toBe(1);
  });

  it('converts distance 1 to similarity 0', () => {
    expect(distanceToSimilarity(1)).toBe(0);
  });

  it('clamps to [0, 1] for out-of-range inputs', () => {
    expect(distanceToSimilarity(-0.5)).toBe(1);
    expect(distanceToSimilarity(1.5)).toBe(0);
  });
});
