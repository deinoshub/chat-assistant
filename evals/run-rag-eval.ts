/**
 * RAG retrieval eval runner.
 *
 * For each entry in rag-eval.json:
 *   1. Calls POST /v1/retrieve with the query
 *   2. Checks that returned chunks contain at least N of the expected_keywords
 *   3. Checks that at least one returned chunk's title is in expected_document_titles
 *
 * Computes hit-rate @5 (% of queries with at least one expected document in top 5)
 * and mean keyword coverage.
 *
 * Usage:
 *   INTERNAL_TOKEN=xxx RETRIEVAL_SERVICE_URL=... TENANT_ID=uuid \
 *     ts-node --transpile-only evals/run-rag-eval.ts
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

interface EvalEntry {
  id: string;
  query: string;
  expected_keywords: string[];
  expected_document_titles: string[];
}

interface RetrieveResponse {
  chunks: Array<{
    chunk_id: string;
    document_id: string;
    document_title: string;
    content: string;
    score: number;
  }>;
}

async function main(): Promise<void> {
  const token = process.env.INTERNAL_TOKEN;
  const url = process.env.RETRIEVAL_SERVICE_URL;
  const tenantId = process.env.TENANT_ID;
  if (!token || !url || !tenantId) {
    throw new Error('INTERNAL_TOKEN, RETRIEVAL_SERVICE_URL, TENANT_ID must be set');
  }

  const entries: EvalEntry[] = JSON.parse(
    readFileSync(path.join(__dirname, 'rag-eval.json'), 'utf-8'),
  );

  let hitsAt5 = 0;
  let totalKeywordCoverage = 0;

  for (const entry of entries) {
    const res = await fetch(`${url}/v1/retrieve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tenant_id: tenantId,
        query: entry.query,
        top_k: 5,
        rerank: true,
        document_ids: [],
      }),
    });

    if (!res.ok) {
      console.error(`[${entry.id}] HTTP ${res.status}: ${await res.text()}`);
      continue;
    }

    const body = (await res.json()) as RetrieveResponse;
    const chunks = body.chunks;

    const docHit = chunks.some((c) =>
      entry.expected_document_titles.some((title) =>
        c.document_title.toLowerCase().includes(title.toLowerCase()),
      ),
    );
    if (docHit) hitsAt5 += 1;

    const allContent = chunks.map((c) => c.content.toLowerCase()).join(' ');
    const matchedKeywords = entry.expected_keywords.filter((kw) =>
      allContent.includes(kw.toLowerCase()),
    );
    const keywordCoverage = matchedKeywords.length / entry.expected_keywords.length;
    totalKeywordCoverage += keywordCoverage;

    console.log(
      `[${entry.id}] doc_hit=${docHit} kw_coverage=${(keywordCoverage * 100).toFixed(0)}% titles=[${chunks
        .slice(0, 3)
        .map((c) => c.document_title)
        .join(', ')}]`,
    );
  }

  const n = entries.length;
  const hitRate = (hitsAt5 / n) * 100;
  const meanCoverage = (totalKeywordCoverage / n) * 100;

  console.log('\n=== RAG Eval Summary ===');
  console.log(`Queries: ${n}`);
  console.log(`Hit-rate @5: ${hitRate.toFixed(1)}%`);
  console.log(`Mean keyword coverage: ${meanCoverage.toFixed(1)}%`);
  console.log('========================\n');

  if (hitRate < 60 || meanCoverage < 50) {
    console.error('FAIL: hit-rate or keyword coverage below threshold');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
