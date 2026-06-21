# ADR 0002: NestJS + TypeScript as primary stack

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

Need a backend framework for three microservices that supports:

- Dependency injection
- Modular structure
- Strong typing
- HTTP + WebSocket (SSE) + queue consumer in one framework
- Mature ecosystem for AI/ML integrations

## Decision

Use **NestJS 10** on **Node.js ≥20.19** with **TypeScript 5** as primary backend stack, monorepo via **pnpm 9 workspaces**.

## Consequences

### Positive

- NestJS provides batteries-included DI, guards, interceptors, exception filters, test harness.
- TypeScript enforces types end-to-end, critical for shared `contracts` package.
- pnpm workspaces enable clean monorepo with shared types and lockfile.

### Negative

- Larger learning curve than Express + plain TS.
- Reflector / decorator overhead (negligible at our scale).
- Some Node libs have weaker types than Python equivalents.

## Alternatives Considered

- **Python + FastAPI**. Has more mature LLM/RAG ecosystem (LangChain, LlamaIndex, sentence-transformers). Rejected because user chose TypeScript ecosystem.
- **Go**. Excellent concurrency, but LLM/embedding SDKs are thinner; would require hand-rolled HTTP clients to providers.
- **Express + plain TypeScript**. Less ceremony but loses DI and module structure; harder to keep clean across 3 services.

## References

- Spec: §3 Constraints
