-- Additive migration: hierarchical editorial designations, appointment windows, and reviewer email-invite binding
ALTER TABLE "user_journal_assignments"
  ADD COLUMN IF NOT EXISTS "designation" TEXT,
  ADD COLUMN IF NOT EXISTS "expertise" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "appointment_start" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "appointment_end" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE "user_invitations"
  ADD COLUMN IF NOT EXISTS "designation" TEXT,
  ADD COLUMN IF NOT EXISTS "expertise" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "manuscript_id" UUID,
  ADD COLUMN IF NOT EXISTS "deadline_days" INTEGER,
  ADD COLUMN IF NOT EXISTS "appointment_start" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "appointment_end" TIMESTAMP(3);
