## Summary

<!-- 1-3 sentences: what does this PR change and why? -->

## Linked issues

<!-- Link any related GitHub issues or ADRs. -->

## Checklist

- [ ] Typecheck passes (`pnpm -r typecheck`)
- [ ] Unit tests pass (`pnpm -r --filter '!@chat-assistant/ingestion-worker' test && pnpm --filter @chat-assistant/ingestion-worker test`)
- [ ] E2E tests pass if applicable (`USE_TESTCONTAINERS=true pnpm --filter @chat-assistant/chat-api test:e2e`)
- [ ] CHANGELOG.md updated (if user-facing change)
- [ ] No secrets / API keys committed
- [ ] DB migrations added (if schema change)

## Testing notes

<!-- What did you run locally? Any flaky tests? Anything reviewers should re-run? -->

## Screenshots / output

<!-- Optional. Paste curl output, screenshots, or links to logs. -->
