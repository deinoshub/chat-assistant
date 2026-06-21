/**
 * @chat-assistant/contracts — shared types, DTOs, Zod schemas, and NATS event
 * definitions used by chat-api, retrieval-service, and ingestion-worker.
 *
 * Conventions:
 * - Zod schema and inferred TypeScript type live in the same file.
 * - Use `import { FooSchema, type Foo } from '@chat-assistant/contracts'`.
 * - All DTOs validate at trust boundaries (HTTP, NATS); internal services
 *   may pass plain typed objects within a single process.
 * - UUIDs are validated as branded types — see common/ids.ts.
 */

export * from './common/index.js';
export * from './api/index.js';
export * from './events/index.js';
