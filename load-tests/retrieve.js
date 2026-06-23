/**
 * k6 load test for the internal retrieval endpoint.
 *
 * Calls retrieval-service directly with INTERNAL_TOKEN.
 *
 * Run with:
 *   INTERNAL_TOKEN=xxx RETRIEVAL_SERVICE_URL=http://localhost:3001 TENANT_ID=uuid k6 run load-tests/retrieve.js
 */

import http from 'k6/http';
import { check } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('errors');
const retrieveLatency = new Trend('retrieve_duration');

export const options = {
  stages: [
    { duration: '30s', target: 200 }, // ramp up to 200 RPS (retrieval is cheaper than chat)
    { duration: '60s', target: 200 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    retrieve_duration: ['p(95)<500'],
  },
};

const INTERNAL_TOKEN = __ENV.INTERNAL_TOKEN;
const RETRIEVAL_SERVICE_URL = __ENV.RETRIEVAL_SERVICE_URL || 'http://retrieval-service:3001';
const TENANT_ID = __ENV.TENANT_ID;

if (!INTERNAL_TOKEN || !TENANT_ID) {
  throw new Error('INTERNAL_TOKEN and TENANT_ID env vars are required');
}

const headers = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${INTERNAL_TOKEN}`,
};

const queries = [
  'refund policy',
  'reset password',
  'pro plan features',
  'pricing',
  'how to contact support',
];

function pickQuery() {
  return queries[Math.floor(Math.random() * queries.length)];
}

export default function () {
  const body = JSON.stringify({
    tenant_id: TENANT_ID,
    query: pickQuery(),
    top_k: 5,
    rerank: true,
    document_ids: [],
  });

  const res = http.post(`${RETRIEVAL_SERVICE_URL}/v1/retrieve`, body, { headers });

  const ok = check(res, {
    'status is 2xx': (r) => r.status >= 200 && r.status < 300,
    'has chunks': (r) => {
      try {
        return Array.isArray(r.json('chunks'));
      } catch {
        return false;
      }
    },
  });

  errorRate.add(!ok);
  retrieveLatency.add(res.timings.duration);
}
