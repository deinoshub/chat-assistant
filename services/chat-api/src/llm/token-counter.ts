import { encode } from 'gpt-tokenizer';

/**
 * Offline token estimation using `gpt-tokenizer` (cl100k_base encoding).
 *
 * Per ADR 0011, this is the SECONDARY counter — used for:
 *   - KB chunking (we need to count tokens BEFORE sending to the provider)
 *   - Pre-send budget checks (will this fit in the context window?)
 *   - Tests / CI (no API round-trip)
 *
 * The PRIMARY counter is provider-reported (post-stream), exposed via
 * LlmService.streamChat(...).final.usage.
 *
 * Accuracy:
 *   - OpenAI GPT-4/3.5: ~100% (cl100k_base is correct)
 *   - OpenAI GPT-4o: ~95% (o200k_base is newer; cl100k is close)
 *   - Anthropic Claude: ~90% (different tokenizer)
 *   - Google Gemini: ~85% (SentencePiece-based)
 *
 * Drift is logged alongside provider-reported counts in Chunk 6 to track
 * calibration over time.
 */

export interface TokenEstimate {
  tokens: number;
  /** Which tokenizer was used (here always 'cl100k_base'). */
  encoding: string;
}

/**
 * Estimate token count for a single string.
 */
export function estimateTokens(text: string): TokenEstimate {
  return {
    tokens: encode(text).length,
    encoding: 'cl100k_base',
  };
}

/**
 * Estimate token count for a list of chat messages.
 *
 * Per OpenAI's guidance, format is roughly:
 *   tokens_per_message + tokens_per_role + sum(content_tokens)
 *
 * For pre-send budgeting we use a simpler approximation:
 *   4 + ceil(content_chars / 4)
 *
 * Slight over-estimate is OK for budget checks (false positives are safe).
 */
export function estimateMessagesTokens(
  messages: ReadonlyArray<{ role: string; content: string }>,
): number {
  let total = 0;
  for (const m of messages) {
    total += 4; // per-message overhead
    total += estimateTokens(`${m.role}: ${m.content}`).tokens;
  }
  return total;
}

/**
 * Common context-window limits per model family. Used as a safety net —
 * final decision is the provider's.
 */
export const CONTEXT_WINDOWS: Record<string, number> = {
  // OpenAI
  'gpt-4o': 128_000,
  'gpt-4o-mini': 128_000,
  'gpt-4.1': 1_000_000,
  'gpt-4.1-mini': 1_000_000,
  'gpt-4.1-nano': 1_000_000,
  // Anthropic
  'claude-3-5-sonnet-latest': 200_000,
  'claude-3-5-haiku-latest': 200_000,
  'claude-3-opus-latest': 200_000,
  // Google
  'gemini-2.0-flash': 1_000_000,
  'gemini-2.0-pro': 2_000_000,
  'gemini-1.5-pro': 2_000_000,
};

export function getContextWindow(model: string): number {
  // Exact match first.
  if (CONTEXT_WINDOWS[model]) return CONTEXT_WINDOWS[model];

  // Prefix match for families (e.g. 'gpt-4o-2024-08-06').
  for (const [key, value] of Object.entries(CONTEXT_WINDOWS)) {
    if (model.startsWith(key)) return value;
  }
  // Conservative default.
  return 8_000;
}
