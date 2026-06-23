# Backup & restore

## Quick start

```bash
# Local-only backup (no S3).
./backup-postgres.sh

# Backup + upload to S3.
S3_BUCKET=s3://my-bucket/chat-assistant \
  ./backup-postgres.sh

# Restore from a local file.
./restore-postgres.sh /var/backups/chat-assistant/chat-assistant-20260624T030000Z.sql.gz

# Restore from S3.
S3_BUCKET=s3://my-bucket/chat-assistant \
  ./restore-postgres.sh --from-s3 chat-assistant-20260624T030000Z.sql.gz
```

## Cron

```cron
# /etc/cron.d/chat-assistant-backup
0 3 * * * deploy /home/deploy/chat-assistant/scripts/backup/backup-postgres.sh >> /var/log/chat-assistant-backup.log 2>&1
```

## Retention

Default retention (configurable via env):

| Tier    | Default | Rule                                 |
| ------- | ------- | ------------------------------------ |
| Daily   | 7       | keep last 7 days                     |
| Weekly  | 4       | keep last 4 weeks (1/week backup)    |
| Monthly | 12      | keep last 12 months (1/month backup) |

Tweak via `KEEP_DAILY=14`, `KEEP_WEEKLY=8`, etc.

## S3-compatible storage

The scripts use `aws s3` and work with any S3-compatible endpoint:

```bash
S3_BUCKET=s3://my-bucket/chat-assistant \
S3_ENDPOINT=https://s3.eu-central-1.amazonaws.com \
  ./backup-postgres.sh
```

For MinIO or Backblaze B2, set `S3_ENDPOINT` accordingly.

## Disaster recovery

The `restore-postgres.sh` script is destructive (drops + recreates the database).
Always verify the backup's integrity on a staging environment before restoring
to production.

To verify a backup:

```bash
# Decompress and inspect.
gunzip -c backup.sql.gz | head -50

# Restore to a separate database.
RESTORE_DB=chat_assistant_verify ./restore-postgres.sh backup.sql.gz
```

## What gets backed up

The `pg_dump --format=custom` output includes:

- All schemas (tenants, kb\_\*, conversations, messages, ingestion_jobs)
- All data
- Indexes and constraints

It does NOT include:

- WAL (point-in-time recovery) — for that, set up streaming replication
- Configuration (postgres.conf) — back that up separately
- `pg_stat_*` and `pg_catalog` data — not needed for restore

## Encryption

For S3 uploads, enable server-side encryption via bucket policy or use SSE-KMS.
The script itself doesn't add encryption to avoid extra dependencies.

For local backups, consider encrypting with age or gpg before copying off-host:

```bash
age -r age1... < backup.sql.gz > backup.sql.gz.age
```
