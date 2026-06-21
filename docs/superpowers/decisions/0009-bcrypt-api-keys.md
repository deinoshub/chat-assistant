# ADR 0009: Bcrypt cost 12 for API key hashing

- **Status**: Accepted
- **Date**: 2026-06-21

## Context

API keys are the primary credential for tenant access. Need:

- One-way hash (cannot recover plaintext from DB).
- Resistant to brute force if DB is compromised.
- Fast enough to verify per request (~1000 RPS means <1ms per verify).

## Decision

Hash API keys with **bcrypt cost 12** (`bcrypt` npm package). Plaintext shown to user exactly once at creation; only the hash is stored.

## Consequences

### Positive

- bcrypt cost 12 ≈ 250ms hash time on modern hardware — slow enough to deter brute force, fast enough for online verify.
- Industry standard; well-understood.
- Future-proof (can increase cost without breaking compatibility — re-hash on next successful auth).

### Negative

- ~250ms latency on every API key verification. Mitigation: cache last-N verified keys in Redis (LRU, 60s TTL).
- Cannot use bcrypt for arbitrary high-volume contexts (e.g., per-message). Mitigation: derive a separate, fast-hashed session token from API key on first use.

## Alternatives Considered

- **SHA-256 (single round)**. Rejected: too fast; GPU brute force trivial.
- **Argon2id**. Better than bcrypt but adds native dependency complexity (Rust build) — defer until measurable need.
- **HMAC with server-side secret**. Rejected: requires secret in process memory; wider blast radius if compromised.

## References

- Spec: §7.1
