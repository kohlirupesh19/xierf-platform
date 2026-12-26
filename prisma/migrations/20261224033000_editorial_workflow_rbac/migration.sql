-- Extend AccountStatus enum safely (additive)
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'INVITED';
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'EMAIL_VERIFIED';
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL';
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'DEACTIVATED';
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'RECOVERY_PENDING';

-- Create new enums
CREATE TYPE "ApprovalStatus" AS ENUM ('APPROVED', 'PENDING', 'REJECTED');
CREATE TYPE "ReviewModel" AS ENUM ('DOUBLE_ANONYMOUS', 'SINGLE_ANONYMOUS', 'OPEN');
CREATE TYPE "ManuscriptStatus" AS ENUM (
  'DRAFT', 'SUBMITTED', 'VALIDATION', 'INITIAL_SCREENING', 'AWAITING_EDITOR',
  'EDITOR_ASSIGNED', 'REVIEWER_SELECTION', 'REVIEWER_INVITED', 'UNDER_REVIEW',
  'REVIEWS_RECEIVED', 'EDITORIAL_ASSESSMENT', 'DECISION_PENDING',
  'REVISION_REQUESTED', 'REVISED_SUBMITTED', 'RE_REVIEW',
  'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'PRODUCTION'
);
CREATE TYPE "ReviewerAssignmentStatus" AS ENUM (
  'INVITED', 'ACCEPTED', 'DECLINED', 'IN_PROGRESS', 'SUBMITTED', 'OVERDUE', 'CANCELLED', 'RECUSED'
);
CREATE TYPE "ReviewRecommendation" AS ENUM ('ACCEPT', 'MINOR_REVISION', 'MAJOR_REVISION', 'REJECT');

-- Extend admin_users with academic profile & reviewer eligibility fields
ALTER TABLE "admin_users"
  ADD COLUMN IF NOT EXISTS "institution" TEXT,
  ADD COLUMN IF NOT EXISTS "department" TEXT,
  ADD COLUMN IF NOT EXISTS "country" TEXT,
  ADD COLUMN IF NOT EXISTS "biography" TEXT,
  ADD COLUMN IF NOT EXISTS "research_interests" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "subject_areas" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "orcid" TEXT,
  ADD COLUMN IF NOT EXISTS "avatar_url" TEXT,
  ADD COLUMN IF NOT EXISTS "is_reviewer_eligible" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "reviewer_available" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "max_active_reviews" INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "approval_status" "ApprovalStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN IF NOT EXISTS "terms_accepted_at" TIMESTAMP(3);

-- Extend user_journal_assignments
ALTER TABLE "user_journal_assignments"
  ADD COLUMN IF NOT EXISTS "permissions_override" JSONB,
  ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "assigned_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "user_journal_assignments_user_id_is_active_idx" ON "user_journal_assignments"("user_id", "is_active");

-- user_invitations
CREATE TABLE IF NOT EXISTS "user_invitations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "email" TEXT NOT NULL,
  "full_name" TEXT NOT NULL,
  "role_name" TEXT NOT NULL,
  "journal_id" UUID,
  "permissions_override" JSONB,
  "token_hash" TEXT NOT NULL,
  "invited_by_id" UUID,
  "message" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "accepted_at" TIMESTAMP(3),
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_invitations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_invitations_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "user_invitations_token_hash_key" ON "user_invitations"("token_hash");
CREATE INDEX IF NOT EXISTS "user_invitations_email_idx" ON "user_invitations"("email");
CREATE INDEX IF NOT EXISTS "user_invitations_journal_id_idx" ON "user_invitations"("journal_id");
CREATE INDEX IF NOT EXISTS "user_invitations_expires_at_idx" ON "user_invitations"("expires_at");

-- manuscripts
CREATE TABLE IF NOT EXISTS "manuscripts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "manuscript_number" TEXT NOT NULL,
  "journal_id" UUID NOT NULL,
  "author_id" UUID NOT NULL,
  "assigned_editor_id" UUID,
  "title" TEXT NOT NULL,
  "abstract" TEXT NOT NULL,
  "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "article_type" "ArticleType" NOT NULL DEFAULT 'ORIGINAL_RESEARCH',
  "subject_area" TEXT,
  "review_model" "ReviewModel" NOT NULL DEFAULT 'DOUBLE_ANONYMOUS',
  "status" "ManuscriptStatus" NOT NULL DEFAULT 'DRAFT',
  "co_authors" JSONB NOT NULL DEFAULT '[]'::JSONB,
  "cover_letter" TEXT,
  "conflict_declaration" TEXT,
  "current_version" INTEGER NOT NULL DEFAULT 1,
  "decision_summary" TEXT,
  "decision_issued_at" TIMESTAMP(3),
  "revision_deadline" TIMESTAMP(3),
  "submitted_at" TIMESTAMP(3),
  "accepted_at" TIMESTAMP(3),
  "rejected_at" TIMESTAMP(3),
  "withdrawn_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "manuscripts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "manuscripts_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "manuscripts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "manuscripts_assigned_editor_id_fkey" FOREIGN KEY ("assigned_editor_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "manuscripts_manuscript_number_key" ON "manuscripts"("manuscript_number");
CREATE INDEX IF NOT EXISTS "manuscripts_journal_id_status_idx" ON "manuscripts"("journal_id", "status");
CREATE INDEX IF NOT EXISTS "manuscripts_author_id_idx" ON "manuscripts"("author_id");
CREATE INDEX IF NOT EXISTS "manuscripts_assigned_editor_id_idx" ON "manuscripts"("assigned_editor_id");

-- manuscript_versions
CREATE TABLE IF NOT EXISTS "manuscript_versions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "manuscript_id" UUID NOT NULL,
  "version_number" INTEGER NOT NULL,
  "media_file_id" UUID,
  "supplementary_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "author_response" TEXT,
  "uploaded_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "manuscript_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "manuscript_versions_manuscript_id_fkey" FOREIGN KEY ("manuscript_id") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "manuscript_versions_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "manuscript_versions_manuscript_id_version_number_key" ON "manuscript_versions"("manuscript_id", "version_number");

-- manuscript_status_history
CREATE TABLE IF NOT EXISTS "manuscript_status_history" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "manuscript_id" UUID NOT NULL,
  "from_status" "ManuscriptStatus",
  "to_status" "ManuscriptStatus" NOT NULL,
  "changed_by_id" UUID,
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "manuscript_status_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "manuscript_status_history_manuscript_id_fkey" FOREIGN KEY ("manuscript_id") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "manuscript_status_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "manuscript_status_history_manuscript_id_created_at_idx" ON "manuscript_status_history"("manuscript_id", "created_at");

-- reviewer_assignments
CREATE TABLE IF NOT EXISTS "reviewer_assignments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "manuscript_id" UUID NOT NULL,
  "journal_id" UUID NOT NULL,
  "reviewer_id" UUID NOT NULL,
  "invited_by_id" UUID,
  "status" "ReviewerAssignmentStatus" NOT NULL DEFAULT 'INVITED',
  "invitation_token_hash" TEXT,
  "deadline" TIMESTAMP(3) NOT NULL,
  "coi_declared" BOOLEAN NOT NULL DEFAULT false,
  "coi_notes" TEXT,
  "decline_reason" TEXT,
  "extension_requested_days" INTEGER,
  "extension_approved" BOOLEAN,
  "invited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "responded_at" TIMESTAMP(3),
  "submitted_at" TIMESTAMP(3),
  "reminder_sent_at" TIMESTAMP(3),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reviewer_assignments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "reviewer_assignments_manuscript_id_fkey" FOREIGN KEY ("manuscript_id") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "reviewer_assignments_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "reviewer_assignments_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "reviewer_assignments_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "reviewer_assignments_invitation_token_hash_key" ON "reviewer_assignments"("invitation_token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "reviewer_assignments_manuscript_id_reviewer_id_key" ON "reviewer_assignments"("manuscript_id", "reviewer_id");
CREATE INDEX IF NOT EXISTS "reviewer_assignments_reviewer_id_status_idx" ON "reviewer_assignments"("reviewer_id", "status");
CREATE INDEX IF NOT EXISTS "reviewer_assignments_journal_id_status_idx" ON "reviewer_assignments"("journal_id", "status");

-- review_reports
CREATE TABLE IF NOT EXISTS "review_reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "assignment_id" UUID NOT NULL,
  "manuscript_id" UUID NOT NULL,
  "reviewer_id" UUID NOT NULL,
  "recommendation" "ReviewRecommendation" NOT NULL,
  "comments_to_author" TEXT NOT NULL,
  "confidential_comments_to_editor" TEXT,
  "questionnaire" JSONB NOT NULL DEFAULT '{}'::JSONB,
  "attachment_media_id" UUID,
  "is_draft" BOOLEAN NOT NULL DEFAULT true,
  "submitted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "review_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "review_reports_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "reviewer_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_reports_manuscript_id_fkey" FOREIGN KEY ("manuscript_id") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_reports_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "review_reports_assignment_id_key" ON "review_reports"("assignment_id");
CREATE INDEX IF NOT EXISTS "review_reports_manuscript_id_is_draft_idx" ON "review_reports"("manuscript_id", "is_draft");

-- editorial_recommendations
CREATE TABLE IF NOT EXISTS "editorial_recommendations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "manuscript_id" UUID NOT NULL,
  "author_id" UUID NOT NULL,
  "role_name" TEXT NOT NULL,
  "recommendation" "ReviewRecommendation" NOT NULL,
  "notes" TEXT NOT NULL,
  "is_confidential" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "editorial_recommendations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "editorial_recommendations_manuscript_id_fkey" FOREIGN KEY ("manuscript_id") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "editorial_recommendations_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "editorial_recommendations_manuscript_id_created_at_idx" ON "editorial_recommendations"("manuscript_id", "created_at");

-- editorial_decisions
CREATE TABLE IF NOT EXISTS "editorial_decisions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "manuscript_id" UUID NOT NULL,
  "decided_by_id" UUID NOT NULL,
  "decision" "ManuscriptStatus" NOT NULL,
  "decision_letter" TEXT NOT NULL,
  "revision_deadline" TIMESTAMP(3),
  "release_reviews_to_author" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "editorial_decisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "editorial_decisions_manuscript_id_fkey" FOREIGN KEY ("manuscript_id") REFERENCES "manuscripts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "editorial_decisions_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "editorial_decisions_manuscript_id_created_at_idx" ON "editorial_decisions"("manuscript_id", "created_at");

-- email_delivery_logs
CREATE TABLE IF NOT EXISTS "email_delivery_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "to_email" TEXT NOT NULL,
  "template_key" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "journal_id" UUID,
  "status" TEXT NOT NULL,
  "error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_delivery_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "email_delivery_logs_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "email_delivery_logs_created_at_idx" ON "email_delivery_logs"("created_at");
CREATE INDEX IF NOT EXISTS "email_delivery_logs_status_idx" ON "email_delivery_logs"("status");

-- in_app_notifications
CREATE TABLE IF NOT EXISTS "in_app_notifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "journal_id" UUID,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "link_url" TEXT,
  "is_read" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "in_app_notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "in_app_notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "in_app_notifications_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "in_app_notifications_user_id_is_read_created_at_idx" ON "in_app_notifications"("user_id", "is_read", "created_at");

-- Seed new editorial permissions (idempotent)
INSERT INTO "permissions" ("id", "code", "description", "module") VALUES
  (gen_random_uuid(), 'manuscripts.view_journal', 'View manuscripts belonging to assigned journals', 'manuscripts'),
  (gen_random_uuid(), 'manuscripts.screen', 'Perform initial manuscript screening and validation', 'manuscripts'),
  (gen_random_uuid(), 'manuscripts.assign_editor', 'Assign editors to manuscripts within assigned journals', 'manuscripts'),
  (gen_random_uuid(), 'reviews.invite', 'Search reviewer pool and send review invitations', 'reviews'),
  (gen_random_uuid(), 'reviews.view_all', 'View submitted review reports on assigned manuscripts', 'reviews'),
  (gen_random_uuid(), 'reviews.submit', 'Respond to review invitations and submit assigned reviews', 'reviews'),
  (gen_random_uuid(), 'decisions.recommend', 'Submit editorial recommendations on manuscripts', 'decisions'),
  (gen_random_uuid(), 'decisions.issue', 'Issue final editorial decisions on journal manuscripts', 'decisions'),
  (gen_random_uuid(), 'invitations.manage', 'Invite editorial personnel and manage pending invitations', 'invitations'),
  (gen_random_uuid(), 'author.submit', 'Submit and manage own manuscripts and revisions', 'author')
ON CONFLICT ("code") DO NOTHING;

-- Seed 4 new roles (idempotent; preserves all 8 existing roles!)
INSERT INTO "roles" ("id", "name", "display_name", "description", "is_system", "updated_at") VALUES
  (gen_random_uuid(), 'CHIEF_EDITOR', 'Chief Editor', 'Journal-level editorial administrator for assigned journals.', true, NOW()),
  (gen_random_uuid(), 'EDITORIAL_BOARD', 'Editorial Board Member', 'Journal-specific editorial contributor with configurable permissions.', true, NOW()),
  (gen_random_uuid(), 'REVIEWER', 'Reviewer', 'Restricted peer reviewer accessing only assigned manuscripts and reviews.', true, NOW()),
  (gen_random_uuid(), 'AUTHOR', 'Author', 'Submits manuscripts, uploads revisions, and views released decisions.', true, NOW())
ON CONFLICT ("name") DO NOTHING;

-- Grant new permissions to SUPER_ADMIN
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id FROM "roles" r CROSS JOIN "permissions" p
WHERE r.name = 'SUPER_ADMIN'
ON CONFLICT DO NOTHING;

-- Grant editorial permissions to CHIEF_EDITOR
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id FROM "roles" r JOIN "permissions" p ON p.code IN (
  'settings.read', 'manuscripts.view_journal', 'manuscripts.screen', 'manuscripts.assign_editor',
  'reviews.invite', 'reviews.view_all', 'decisions.recommend', 'decisions.issue',
  'invitations.manage', 'editorial.manage', 'volumes.manage', 'issues.manage', 'articles.manage', 'media.manage'
)
WHERE r.name = 'CHIEF_EDITOR'
ON CONFLICT DO NOTHING;

-- Grant editorial permissions to EDITOR & MANAGING_EDITOR
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id FROM "roles" r JOIN "permissions" p ON p.code IN (
  'manuscripts.view_journal', 'manuscripts.screen', 'reviews.invite', 'reviews.view_all', 'decisions.recommend'
)
WHERE r.name IN ('EDITOR', 'MANAGING_EDITOR', 'PUBLISHER_ADMIN', 'JOURNAL_ADMIN')
ON CONFLICT DO NOTHING;

-- Grant board permissions to EDITORIAL_BOARD
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id FROM "roles" r JOIN "permissions" p ON p.code IN (
  'settings.read', 'manuscripts.view_journal', 'decisions.recommend', 'reviews.view_all'
)
WHERE r.name = 'EDITORIAL_BOARD'
ON CONFLICT DO NOTHING;

-- Grant review-only permission to REVIEWER
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id FROM "roles" r JOIN "permissions" p ON p.code = 'reviews.submit'
WHERE r.name = 'REVIEWER'
ON CONFLICT DO NOTHING;

-- Grant submit-only permission to AUTHOR
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id FROM "roles" r JOIN "permissions" p ON p.code = 'author.submit'
WHERE r.name = 'AUTHOR'
ON CONFLICT DO NOTHING;
