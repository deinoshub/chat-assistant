import { fromEnv, randomToken } from '../src/env.js';

describe('test-utils/env.randomToken', () => {
  it('returns unique tokens', () => {
    const a = randomToken();
    const b = randomToken();
    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThan(20);
  });
});

describe('test-utils/env.fromEnv', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  it('throws when required env vars are missing', () => {
    delete process.env.TEST_DATABASE_URL;
    delete process.env.TEST_REDIS_URL;
    delete process.env.NATS_URL;
    expect(() => fromEnv()).toThrow(/TEST_DATABASE_URL/);
  });

  it('returns a populated env when all required vars are set', () => {
    process.env = {
      ...originalEnv,
      TEST_DATABASE_URL: 'postgres://x:y@h:5432/d',
      TEST_REDIS_URL: 'redis://h:6379',
      NATS_URL: 'nats://h:4222',
    };
    const env = fromEnv();
    expect(env.DATABASE_URL).toBe('postgres://x:y@h:5432/d');
    expect(env.REDIS_URL).toBe('redis://h:6379');
    expect(env.NATS_URL).toBe('nats://h:4222');
    expect(env.INTERNAL_TOKEN).toBeDefined();
  });
});
