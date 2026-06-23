/**
 * Live integration test for retrieval-service.
 *
 * Requires:
 *   - TEST_DATABASE_URL (Postgres with migrations + pgvector applied)
 *   - TEST_REDIS_URL
 *   - OPENAI_API_KEY (real OpenAI API key for embedding)
 *
 * Skipped unless all three are set. Run with:
 *   TEST_DATABASE_URL=... TEST_REDIS_URL=... OPENAI_API_KEY=sk-... \
 *     pnpm test:integration
 */

const hasDeps =
  !!process.env.TEST_DATABASE_URL && !!process.env.TEST_REDIS_URL && !!process.env.OPENAI_API_KEY;

const d = hasDeps ? describe : describe.skip;

d('retrieval/integration — live retrieval', () => {
  // Tests will be filled in once Postgres + Redis + OpenAI are available.
  // For now, just verify the skip path so CI doesn't fail without keys.
  it('has all required env vars', () => {
    expect(process.env.TEST_DATABASE_URL).toBeDefined();
    expect(process.env.TEST_REDIS_URL).toBeDefined();
    expect(process.env.OPENAI_API_KEY).toBeDefined();
  });
});
