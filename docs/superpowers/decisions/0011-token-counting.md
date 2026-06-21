# ADR 0011: Token counting strategy (provider-reported, not estimated)

- **Status**: Accepted
- **Date**: 2026-06-22

## Context

We need accurate token counts for:

1. **Conversation memory**: decide when to summarize history (ADR 0007).
2. **Cost tracking / rate limit**: per-tenant usage telemetry.
3. **KB chunking**: split documents into ~500-token chunks for embedding.
4. **Eval harness**: hit-rate@K + answer quality metrics.

Each provider has its own tokenizer:

| Provider | Native tokenizer | Library |
|---|---|---|
| OpenAI | `o200k_base` (GPT-4o), `cl100k_base` (legacy) | `@dqbd/tiktoken`, `gpt-tokenizer` |
| Anthropic | proprietary | no OSS tokenizer; SDK reports in response |
| Google Gemini | SentencePiece | `gpt-tokenizer` is ~85% accurate |

Options:

- **A. Use each provider's reported count** (from streaming response `usage` field).
  Most accurate, zero tokenizer dep, free.
- **B. Estimate locally with `gpt-tokenizer` cl100k_base for all providers.**
  ~85–95% accurate, deterministic, can count offline (e.g., before sending).
- **C. Bundle vendor-specific tokenizers** (tiktoken WASM for OpenAI, custom Claude tokenizer, etc.).
  Most accurate offline, big dep footprint, maintenance burden.

## Decision

**Primary**: Option A — use provider-reported token counts from streaming response `usage` field (Vercel AI SDK exposes `result.usage` after stream completes).

**Secondary**: Option B as a fallback for **chunking** (where we need to count tokens BEFORE sending to the provider) and for tests / CI where we don't want to hit a real API.

**Rejected**: Option C — too much dep weight for limited additional value.

## Consequences

### Positive

- Accurate counts in production (provider-reported = billable tokens).
- No tokenizer dep bloat — only `gpt-tokenizer` (~1MB) for chunking.
- Tests deterministic (use `gpt-tokenizer` for offline estimates).

### Negative

- Offline estimates can drift ~10–15% from provider counts.
  Mitigation: log both `estimated` (pre-send) and `reported` (post-send) so we can calibrate.
- New providers must expose `usage` in their SDK response.
  Mitigation: factory pattern in `provider.factory.ts` — adding a new provider requires implementing the standard interface.

## Alternatives Considered

- **Always use gpt-tokenizer (option B only)**. Rejected: inaccurate for Claude/Gemini, drifts up to 20% on multilingual content.
- **Always use tiktoken via WASM (option C partial)**. Considered, deferred. We can add later if estimates become a problem.

## References

- ADR 0007 (conversation memory uses these counts)
- `services/chat-api/src/llm/token-counter.ts` — fallback implementation
- Vercel AI SDK: `streamText(...).usage` (consumed in `llm.service.ts`)
