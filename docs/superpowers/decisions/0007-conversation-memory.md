# ADR 0007: Conversation memory — sliding window 20 + summary on overflow

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

LLM context windows are finite (8k–200k tokens). We must decide:

- How much history to include per request.
- When to summarize.
- Where to store state.

## Decision

**Sliding window** of last 20 messages + **rolling summary** when overflow:

- `conversations.summary TEXT NULL` — rolling summary of older messages.
- On each request: load last 20 messages; if `summary IS NOT NULL`, prepend to system context.
- When last 20 messages + summary + new user msg would exceed `max_tokens * 0.6`, summarize messages [0..N] (older than the window) using the LLM, replace `summary`.

## Consequences

### Positive

- Simple to implement and reason about.
- Bounded token usage per request.
- Summary preserves long-term context.
- Per-conversation, not global — each tenant's conversations isolated.

### Negative

- Summary calls cost extra LLM tokens (amortized over many messages).
- Summary quality depends on LLM (mitigated by eval suite).
- Rolling summary loses fine-grained older details (acceptable for chatbot UX).

## Alternatives Considered

- **Full history** up to model limit. Rejected: token cost explodes for long chats; first-message context can starve.
- **Only system prompt + current message**. Rejected: loses conversational coherence.

## References

- Spec: §6.1
