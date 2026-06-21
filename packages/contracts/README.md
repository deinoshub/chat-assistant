# @chat-assistant/contracts

Shared TypeScript types, Zod schemas, and NATS event definitions used by `chat-api`, `retrieval-service`, and `ingestion-worker`.

## Layout

```
src/
├── common/          # IDs, enums, error codes, message/citation, document, tenant
├── api/             # HTTP DTOs (chat, conversations, retrieval, kb, tenants)
├── events/          # NATS event payloads (ingestion, document result)
└── index.ts         # barrel export
```

## Conventions

- **Schema + type in one file.** Each Zod schema (`FooSchema`) co-exports the inferred type (`type Foo`).
- **Branded UUIDs.** `TenantId`, `ConversationId`, etc. are brands over `z.string().uuid()` so you can't accidentally pass one where another is expected.
- **Validation at trust boundaries.** Validate with `FooSchema.parse(input)` at HTTP handlers and NATS consumers. Internal code can pass typed objects freely.

## Usage

```ts
import { ChatRequestSchema, type ChatRequest, NATS_SUBJECTS } from '@chat-assistant/contracts';

const body = ChatRequestSchema.parse(req.body); // throws ZodError on bad input
await natsClient.publish(NATS_SUBJECTS.ingestionFile, event);
```

## Build

```bash
pnpm --filter @chat-assistant/contracts build
```

Output: `dist/` (compiled JS + `.d.ts` declarations).

## Test

```bash
pnpm --filter @chat-assistant/contracts test
```

Coverage threshold: 70% statements / 60% branches.

## Versioning

This package follows the repo's version. Internal breaking changes should be coordinated across all 3 services in the same release.
