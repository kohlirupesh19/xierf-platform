-- Additive migration: Universal Publisher Supervisory Review, Approval, Communication & Activity System

DO $$ BEGIN
  CREATE TYPE "ReviewMode" AS ENUM ('NOTIFICATION_ONLY', 'REVIEW_AFTER_PUBLICATION', 'APPROVAL_REQUIRED', 'RESTRICTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ReviewResourceType" AS ENUM (
    'VOLUME', 'ISSUE', 'ARTICLE', 'SPECIAL_ISSUE', 'CALL_FOR_PAPERS',
    'JOURNAL_PAGE', 'JOURNAL_POLICY', 'JOURNAL_NAVIGATION', 'JOURNAL_ANNOUNCEMENT',
    'JOURNAL_PROFILE', 'EDITORIAL_BOARD'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ReviewRequestStatus" AS ENUM (
    'DRAFT', 'SUBMITTED', 'PENDING_REVIEW', 'UNDER_REVIEW', 'CHANGES_REQUESTED',
    'RESUBMITTED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ReviewPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "MessageVisibility" AS ENUM ('INTERNAL_SUPER_ADMIN', 'EDITOR_VISIBLE', 'GENERAL_JOURNAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "supervisory_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "journal_id" UUID,
  "resource_type" "ReviewResourceType" NOT NULL,
  "review_mode" "ReviewMode" NOT NULL DEFAULT 'APPROVAL_REQUIRED',
  "require_reason_on_reject" BOOLEAN NOT NULL DEFAULT true,
  "default_deadline_days" INTEGER NOT NULL DEFAULT 5,
  "updated_by_id" UUID,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "supervisory_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supervisory_policies_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "supervisory_policies_journal_id_resource_type_idx" ON "supervisory_policies"("journal_id", "resource_type");
CREATE UNIQUE INDEX IF NOT EXISTS "supervisory_policies_global_resource_unique" ON "supervisory_policies"("resource_type") WHERE "journal_id" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "supervisory_policies_journal_resource_unique" ON "supervisory_policies"("journal_id", "resource_type") WHERE "journal_id" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "review_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reference_code" TEXT NOT NULL,
  "journal_id" UUID NOT NULL,
  "resource_type" "ReviewResourceType" NOT NULL,
  "resource_id" TEXT NOT NULL,
  "resource_title" TEXT NOT NULL,
  "current_version" INTEGER NOT NULL DEFAULT 1,
  "submitted_by_id" UUID,
  "assigned_supervisor_id" UUID,
  "review_mode" "ReviewMode" NOT NULL DEFAULT 'APPROVAL_REQUIRED',
  "status" "ReviewRequestStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "priority" "ReviewPriority" NOT NULL DEFAULT 'NORMAL',
  "deadline" TIMESTAMP(3),
  "current_decision" TEXT,
  "decision_reason" TEXT,
  "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  "decided_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "review_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "review_requests_reference_code_key" UNIQUE ("reference_code"),
  CONSTRAINT "review_requests_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_requests_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "review_requests_assigned_supervisor_id_fkey" FOREIGN KEY ("assigned_supervisor_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "review_requests_journal_id_status_idx" ON "review_requests"("journal_id", "status");
CREATE INDEX IF NOT EXISTS "review_requests_resource_type_resource_id_idx" ON "review_requests"("resource_type", "resource_id");
CREATE INDEX IF NOT EXISTS "review_requests_status_priority_deadline_idx" ON "review_requests"("status", "priority", "deadline");

CREATE TABLE IF NOT EXISTS "review_request_versions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "review_request_id" UUID NOT NULL,
  "version_number" INTEGER NOT NULL,
  "snapshot_json" JSONB NOT NULL,
  "previous_snapshot_json" JSONB,
  "changed_fields" TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  "change_summary" TEXT,
  "submitted_by_id" UUID,
  "is_approved_snapshot" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "review_request_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "review_request_versions_review_request_id_version_number_key" UNIQUE ("review_request_id", "version_number"),
  CONSTRAINT "review_request_versions_review_request_id_fkey" FOREIGN KEY ("review_request_id") REFERENCES "review_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_request_versions_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "review_request_versions_review_request_id_created_at_idx" ON "review_request_versions"("review_request_id", "created_at");

CREATE TABLE IF NOT EXISTS "review_comments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "review_request_id" UUID,
  "journal_id" UUID NOT NULL,
  "author_id" UUID,
  "author_role" TEXT NOT NULL,
  "parent_id" UUID,
  "visibility" "MessageVisibility" NOT NULL DEFAULT 'EDITOR_VISIBLE',
  "field_path" TEXT,
  "body" TEXT NOT NULL,
  "is_resolved" BOOLEAN NOT NULL DEFAULT false,
  "resolved_by_id" UUID,
  "resolved_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "review_comments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "review_comments_review_request_id_fkey" FOREIGN KEY ("review_request_id") REFERENCES "review_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_comments_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "review_comments_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "review_comments_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "review_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "review_comments_review_request_id_visibility_created_at_idx" ON "review_comments"("review_request_id", "visibility", "created_at");
CREATE INDEX IF NOT EXISTS "review_comments_journal_id_visibility_created_at_idx" ON "review_comments"("journal_id", "visibility", "created_at");

CREATE TABLE IF NOT EXISTS "review_decisions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "review_request_id" UUID NOT NULL,
  "version_number" INTEGER NOT NULL,
  "decided_by_id" UUID,
  "decision" TEXT NOT NULL,
  "summary" TEXT,
  "reason" TEXT,
  "deadline" TIMESTAMP(3),
  "resubmission_required" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "review_decisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "review_decisions_review_request_id_fkey" FOREIGN KEY ("review_request_id") REFERENCES "review_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_decisions_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "review_decisions_review_request_id_created_at_idx" ON "review_decisions"("review_request_id", "created_at");

CREATE TABLE IF NOT EXISTS "resource_activity_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "journal_id" UUID,
  "actor_id" UUID,
  "actor_email" TEXT,
  "actor_role" TEXT,
  "resource_type" "ReviewResourceType" NOT NULL,
  "resource_id" TEXT,
  "resource_title" TEXT,
  "review_request_id" UUID,
  "action" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "resource_activity_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "resource_activity_events_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "resource_activity_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "resource_activity_events_journal_id_created_at_idx" ON "resource_activity_events"("journal_id", "created_at");
CREATE INDEX IF NOT EXISTS "resource_activity_events_resource_type_created_at_idx" ON "resource_activity_events"("resource_type", "created_at");
CREATE INDEX IF NOT EXISTS "resource_activity_events_created_at_idx" ON "resource_activity_events"("created_at");

-- Seed sensible global default supervisory policies (idempotent)
INSERT INTO "supervisory_policies" ("resource_type", "review_mode", "default_deadline_days") VALUES
  ('VOLUME', 'APPROVAL_REQUIRED', 5),
  ('ISSUE', 'APPROVAL_REQUIRED', 5),
  ('ARTICLE', 'APPROVAL_REQUIRED', 5),
  ('SPECIAL_ISSUE', 'APPROVAL_REQUIRED', 7),
  ('JOURNAL_POLICY', 'APPROVAL_REQUIRED', 7),
  ('CALL_FOR_PAPERS', 'REVIEW_AFTER_PUBLICATION', 5),
  ('JOURNAL_PAGE', 'REVIEW_AFTER_PUBLICATION', 5),
  ('JOURNAL_ANNOUNCEMENT', 'REVIEW_AFTER_PUBLICATION', 3),
  ('JOURNAL_NAVIGATION', 'NOTIFICATION_ONLY', 5),
  ('JOURNAL_PROFILE', 'REVIEW_AFTER_PUBLICATION', 5),
  ('EDITORIAL_BOARD', 'NOTIFICATION_ONLY', 5)
ON CONFLICT DO NOTHING;
