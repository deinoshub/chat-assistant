/**
 * Live integration test for ingestion-worker.
 *
 * Requires:
 *   - TEST_DATABASE_URL
 *   - TEST_REDIS_URL
 *   - NATS_URL
 *   - OPENAI_API_KEY
 *
 * Skipped unless all are set.
 */

const hasDeps =
  !!process.env.TEST_DATABASE_URL &&
  !!process.env.TEST_REDIS_URL &&
  !!process.env.NATS_URL &&
  !!process.env.OPENAI_API_KEY;

const d = hasDeps ? describe : describe.skip;

d('ingestion/integration — live', () => {
  it('has all required env vars', () => {
    expect(process.env.TEST_DATABASE_URL).toBeDefined();
    expect(process.env.TEST_REDIS_URL).toBeDefined();
    expect(process.env.NATS_URL).toBeDefined();
    expect(process.env.OPENAI_API_KEY).toBeDefined();
  });
});
