# Backup

Daily Postgres backups with optional S3 off-host upload.

See [`scripts/backup/README.md`](../../scripts/backup/README.md) for the full
procedure (script usage, cron setup, retention, restore).

## Quick reference

```bash
# Run a backup.
./scripts/backup/backup-postgres.sh

# Restore from a backup file.
./scripts/backup/restore-postgres.sh /var/backups/chat-assistant/chat-assistant-20260624T030000Z.sql.gz

# Restore from S3.
S3_BUCKET=s3://my-bucket ./scripts/backup/restore-postgres.sh --from-s3 chat-assistant-20260624T030000Z.sql.gz
```

## Verification checklist

Run these weekly:

- [ ] Last backup < 25 hours old.
- [ ] Backup file size > 1 MB (sanity check).
- [ ] At least one backup exists in S3 (if using).
- [ ] Restore drill on staging at least monthly.

## Recovery time objectives

| Tier              | RPO (data loss) | RTO (downtime) |
| ----------------- | --------------- | -------------- |
| Last backup       | < 24 hours      | < 30 min       |
| Streaming replica | < 1 minute      | < 5 min        |

For RPO < 1 minute, set up streaming replication (out of scope for this repo;
see [PostgreSQL docs](https://www.postgresql.org/docs/current/warm-standby.html)).

## What's NOT backed up

- LLM provider state (model availability, quota)
- NATS stream data (events are transient; on restart, in-flight ingestion jobs
  are lost — design for this by being idempotent)
- Redis cache (intentionally ephemeral)
- User-uploaded files in `uploads_data` volume (back this up separately if
  needed)
