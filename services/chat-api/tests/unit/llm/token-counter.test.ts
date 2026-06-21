import {
  estimateTokens,
  estimateMessagesTokens,
  getContextWindow,
  CONTEXT_WINDOWS,
} from '../../../src/llm/token-counter.js';

describe('llm/token-counter', () => {
  describe('estimateTokens', () => {
    it('returns positive tokens for non-empty text', () => {
      const r = estimateTokens('hello world');
      expect(r.tokens).toBeGreaterThan(0);
      expect(r.encoding).toBe('cl100k_base');
    });

    it('returns 0 tokens for empty string', () => {
      expect(estimateTokens('').tokens).toBe(0);
    });

    it('returns more tokens for longer text', () => {
      const short = estimateTokens('hi').tokens;
      const long = estimateTokens(
        'The quick brown fox jumps over the lazy dog. '.repeat(50),
      ).tokens;
      expect(long).toBeGreaterThan(short);
    });
  });

  describe('estimateMessagesTokens', () => {
    it('includes per-message overhead', () => {
      const messages = [{ role: 'user', content: 'hi' }];
      const total = estimateMessagesTokens(messages);
      // 4 (overhead) + tokens("user: hi") — at least 5.
      expect(total).toBeGreaterThanOrEqual(5);
    });

    it('sums across messages', () => {
      const a = estimateMessagesTokens([{ role: 'user', content: 'hi' }]);
      const b = estimateMessagesTokens([
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
      ]);
      expect(b).toBeGreaterThan(a);
    });
  });

  describe('getContextWindow', () => {
    it('returns known windows for exact model names', () => {
      expect(getContextWindow('gpt-4o')).toBe(128_000);
      expect(getContextWindow('gpt-4.1')).toBe(1_000_000);
      expect(getContextWindow('claude-3-5-sonnet-latest')).toBe(200_000);
    });

    it('returns known windows for prefix matches', () => {
      expect(getContextWindow('gpt-4o-2024-08-06')).toBe(128_000);
      expect(getContextWindow('gpt-4.1-mini-2025-04-14')).toBe(1_000_000);
    });

    it('returns a conservative default for unknown models', () => {
      expect(getContextWindow('unknown-model-xyz')).toBe(8_000);
    });

    it('exposes a non-empty context-window map', () => {
      expect(Object.keys(CONTEXT_WINDOWS).length).toBeGreaterThan(0);
    });
  });
});
