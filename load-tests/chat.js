/**
 * k6 load test for the chat endpoint.
 *
 * Run with:
 *   API_KEY=ca_live_xxx CHAT_API_URL=http://localhost:3000 k6 run load-tests/chat.js
 *
 * Default profile ramps 0 -> 50 RPS over 30s, holds for 60s, ramps down.
 */

import http from 'k6/http';
import { check } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('errors');
const chatLatency = new Trend('chat_duration');

export const options = {
  stages: [
    { duration: '30s', target: 50 }, // ramp up to 50 RPS
    { duration: '60s', target: 50 }, // hold
    { duration: '30s', target: 0 }, // ramp down
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    chat_duration: ['p(95)<3000'],
  },
};

const API_KEY = __ENV.API_KEY;
const CHAT_API_URL = __ENV.CHAT_API_URL || 'http://localhost:3000';

if (!API_KEY) {
  throw new Error('API_KEY env var is required');
}

const headers = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${API_KEY}`,
};

const messages = [
  'What is your refund policy?',
  'How do I reset my password?',
  'Tell me about the Pro plan features.',
  'What are your business hours?',
  'How can I contact support?',
];

function pickMessage() {
  return messages[Math.floor(Math.random() * messages.length)];
}

export default function () {
  const body = JSON.stringify({
    external_user_id: `load-test-${__VU}`,
    message: pickMessage(),
    stream: false,
  });

  const res = http.post(`${CHAT_API_URL}/v1/chat`, body, { headers });

  const ok = check(res, {
    'status is 2xx': (r) => r.status >= 200 && r.status < 300,
    'has conversation_id': (r) => {
      try {
        return !!r.json('conversation_id');
      } catch {
        return false;
      }
    },
  });

  errorRate.add(!ok);
  chatLatency.add(res.timings.duration);
}
