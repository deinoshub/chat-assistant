# ADR 0010: Scope boundaries — out-of-scope for this spec

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

The original user request mentioned: "chat assistant with knowledge base and training, connecting to Telegram, Discord, Messenger...". This is a multi-subsystem product that must be decomposed to ship incrementally without scope creep.

## Decision

**In scope for THIS spec (chat assistant core)**:

- LLM orchestration (multi-provider, streaming)
- RAG pipeline (retrieval + ingestion)
- Conversation management
- Multi-tenancy, auth, rate limiting, observability
- Deployment foundation (Docker Compose, VPS)

**OUT of scope** (each becomes its own sub-project with own spec → plan → implementation):

- **Channel adapters** (Telegram, Discord, Messenger, Slack, WhatsApp, webchat). User chose this scope during brainstorming.
- **Admin web dashboard / management UI**.
- **Billing / subscription management / plan upgrades**.
- **Notion / Google Docs KB integration** — user explicitly chose to defer.
- **Fine-tuning / model training** (despite the word "training" in the original request — we interpret as RAG over user-supplied data, not model fine-tuning).

## Consequences

### Positive

- Clear focus for implementation chunks.
- Each out-of-scope item is well-defined enough to become its own spec when prioritized.
- Avoids the trap of trying to deliver everything in one release.

### Negative

- The product is not "shippable to end users" until at least one channel adapter exists.
- Future specs must respect these boundaries and not silently expand scope.

## Alternatives Considered

- Including channel adapters in this spec. Rejected: spec becomes too large to review and ship; cross-cuts many subsystems (webhooks, auth per channel, message routing).
- Skipping RAG and only doing channel + rules. Rejected: knowledge base was a primary user requirement.

## References

- Spec: §2 Non-Goals
- Brainstorming notes: conversation on 2026-06-21
