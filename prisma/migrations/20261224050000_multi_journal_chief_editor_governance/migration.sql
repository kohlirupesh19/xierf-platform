-- Additive, non-destructive migration for multi-journal Chief Editor appointments and handover history.

ALTER TABLE "user_invitations"
  ADD COLUMN IF NOT EXISTS "journal_ids" UUID[] NOT NULL DEFAULT '{}'::UUID[],
  ADD COLUMN IF NOT EXISTS "notes" TEXT,
  ADD COLUMN IF NOT EXISTS "revoked_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "resent_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "last_sent_at" TIMESTAMP(3);

-- Backfill existing single-journal invitations into journal_ids
UPDATE "user_invitations"
SET "journal_ids" = ARRAY["journal_id"]::UUID[]
WHERE "journal_id" IS NOT NULL AND cardinality("journal_ids") = 0;

ALTER TABLE "user_journal_assignments"
  ADD COLUMN IF NOT EXISTS "replaced_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "replaced_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "revoked_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "notes" TEXT;
