# Backup and Recovery Guide

## PostgreSQL Backups
Run daily automated logical backups (or enable managed PITR snapshots on your cloud DB host):
```bash
pg_dump "$DATABASE_URL" --format=custom --file="ijfma_backup_$(date +%Y%m%d_%H%M%S).dump"
```
Store backups encrypted off-host with restricted IAM access and a minimum 30-day retention policy.

## Object Storage Backups
- **Local storage:** Back up `LOCAL_STORAGE_DIR` alongside database dumps.
- **S3-compatible storage:** Enable bucket versioning and cross-region/lifecycle backup rules.

## Restore Procedure (Test Quarterly in Staging)
```bash
# 1. Restore database into a clean target PostgreSQL database
pg_restore --clean --if-exists --no-owner --dbname="$RESTORE_DATABASE_URL" ijfma_backup_YYYYMMDD.dump

# 2. Verify schema migrations
DATABASE_URL="$RESTORE_DATABASE_URL" npm run prisma:deploy

# 3. Verify record counts & sample PDF accessibility
# 4. Run smoke test against /api/health, /api/public/issues/current, and PDF download endpoints
```

## Recovery Objectives (Recommended Targets)
- **RPO (Data Loss Tolerance):** ≤ 24 hours (or ≤ 5 minutes with managed PITR).
- **RTO (Restoration Time):** ≤ 2 hours.
