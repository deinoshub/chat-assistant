# ADR 0008: Defense-in-depth multi-tenancy (app filter + Postgres RLS)

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

Multi-tenant SaaS means a single bug can leak data across tenants — a critical security incident. Need two layers:

1. **Application-level filter**: every query must include `WHERE tenant_id = $current`.
2. **Defense-in-depth**: a DB-enforced isolation so a forgotten filter still blocks cross-tenant reads.

## Decision

Implement **both**:

- **App-level**: `TenantScopedRepository` base class. Methods that build queries MUST include `tenant_id`; static lint rule via custom ESLint plugin (deferred to Chunk 11).
- **DB-level**: enable Postgres Row-Level Security on tenant-scoped tables. Set `SET LOCAL app.current_tenant_id = '<uuid>'` at start of each transaction.

## Consequences

### Positive

- App-level is explicit, debuggable, and the primary defense.
- RLS catches forgotten filters — a single missed `WHERE` cannot leak data.
- Two layers = belt-and-suspenders.

### Negative

- RLS adds slight query planning overhead (~5%).
- Must remember to `SET LOCAL` per transaction — mitigate via shared connection wrapper.
- Migration complexity — policies must be added with tables.

## Alternatives Considered

- **App-level only**. Rejected: too risky; one bug = full data leak.
- **DB-level only**. Rejected: hides intent, harder to debug, breaks ORM conveniences.

## References

- Spec: §5.3, §7.2
