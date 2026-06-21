# ADR 0003: Vercel AI SDK for multi-provider LLM abstraction

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

System must support OpenAI, Anthropic, and Google Gemini as LLM providers with per-tenant selection. Need:

- Unified interface (one `streamChat()` call regardless of provider)
- Native streaming
- Function/tool calling
- TypeScript-first

## Decision

Use **Vercel AI SDK** (`ai` package, v4+) as the abstraction layer. Provider-specific packages (`@ai-sdk/openai`, `@ai-sdk/anthropic`, `@ai-sdk/google`) are loaded only for providers in use.

A thin internal `LlmProviderFactory` resolves the right provider from `tenants.llm_provider` + `tenants.llm_model`.

## Consequences

### Positive

- Multi-provider out of the box — no custom wrapper code.
- Native SSE streaming via `streamText()` → `toDataStreamResponse()`.
- Type-safe with provider-specific options.
- Tool/function calling supported uniformly.
- Provider failover via simply swapping the factory output.

### Negative

- Vercel AI SDK is actively evolving — pin major versions, watch CHANGELOG.
- Some provider-specific features may not be exposed (fallback: use provider SDK directly with care).
- One more abstraction layer to debug.

## Alternatives Considered

- **LangChain.js**. Rejected: too heavy, opinionated, slow to update to provider SDK changes, weak TS types, hard to debug due to deep wrapper chains.
- **Custom thin wrapper over provider HTTP APIs**. Rejected: re-implements streaming, retries, token counting — significant effort for marginal benefit at this stage.
- **Provider SDKs directly** (`openai`, `@anthropic-ai/sdk`). Rejected: each has different API shape, no abstraction.

## References

- https://sdk.vercel.ai/docs
- Spec: §4.2.1, §7.4
