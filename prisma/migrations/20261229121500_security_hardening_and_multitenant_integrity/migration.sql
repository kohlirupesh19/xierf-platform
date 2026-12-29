-- ============================================================================
-- Security Hardening, Multi-Tenant Integrity, RBAC Reconciliation & Schema Drift Fix
-- ============================================================================

-- 1. Enforce NOT NULL on array columns that Prisma models as non-nullable String[]
UPDATE "auth_security_settings" SET "mfa_required_roles" = ARRAY['SUPER_ADMIN','PUBLISHER_ADMIN','JOURNAL_ADMIN']::TEXT[] WHERE "mfa_required_roles" IS NULL;
ALTER TABLE "auth_security_settings" ALTER COLUMN "mfa_required_roles" SET NOT NULL;

UPDATE "admin_users" SET "research_interests" = '{}'::TEXT[] WHERE "research_interests" IS NULL;
ALTER TABLE "admin_users" ALTER COLUMN "research_interests" SET NOT NULL;

UPDATE "admin_users" SET "subject_areas" = '{}'::TEXT[] WHERE "subject_areas" IS NULL;
ALTER TABLE "admin_users" ALTER COLUMN "subject_areas" SET NOT NULL;

UPDATE "manuscripts" SET "keywords" = '{}'::TEXT[] WHERE "keywords" IS NULL;
ALTER TABLE "manuscripts" ALTER COLUMN "keywords" SET NOT NULL;

UPDATE "manuscript_versions" SET "supplementary_ids" = '{}'::TEXT[] WHERE "supplementary_ids" IS NULL;
ALTER TABLE "manuscript_versions" ALTER COLUMN "supplementary_ids" SET NOT NULL;

UPDATE "user_journal_assignments" SET "expertise" = '{}'::TEXT[] WHERE "expertise" IS NULL;
ALTER TABLE "user_journal_assignments" ALTER COLUMN "expertise" SET NOT NULL;

UPDATE "user_invitations" SET "expertise" = '{}'::TEXT[] WHERE "expertise" IS NULL;
ALTER TABLE "user_invitations" ALTER COLUMN "expertise" SET NOT NULL;

-- 2. Multi-round peer review support on reviewer_assignments (unblocks RE_REVIEW lifecycle)
ALTER TABLE "reviewer_assignments" ADD COLUMN IF NOT EXISTS "round_number" INTEGER NOT NULL DEFAULT 1;
DROP INDEX IF EXISTS "reviewer_assignments_manuscript_id_reviewer_id_key";
ALTER TABLE "reviewer_assignments" DROP CONSTRAINT IF EXISTS "reviewer_assignments_manuscript_id_reviewer_id_key";
CREATE UNIQUE INDEX IF NOT EXISTS "reviewer_assignments_manuscript_id_reviewer_id_round_number_key"
  ON "reviewer_assignments"("manuscript_id", "reviewer_id", "round_number");

-- 3. Referential integrity for manuscript & review media attachments + invitation manuscripts
UPDATE "manuscript_versions"
SET "media_file_id" = NULL
WHERE "media_file_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "media_files" mf WHERE mf."id" = "manuscript_versions"."media_file_id");

UPDATE "review_reports"
SET "attachment_media_id" = NULL
WHERE "attachment_media_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "media_files" mf WHERE mf."id" = "review_reports"."attachment_media_id");

UPDATE "user_invitations"
SET "manuscript_id" = NULL
WHERE "manuscript_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "manuscripts" m WHERE m."id" = "user_invitations"."manuscript_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'manuscript_versions_media_file_id_fkey') THEN
    ALTER TABLE "manuscript_versions"
      ADD CONSTRAINT "manuscript_versions_media_file_id_fkey"
      FOREIGN KEY ("media_file_id") REFERENCES "media_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_reports_attachment_media_id_fkey') THEN
    ALTER TABLE "review_reports"
      ADD CONSTRAINT "review_reports_attachment_media_id_fkey"
      FOREIGN KEY ("attachment_media_id") REFERENCES "media_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_invitations_manuscript_id_fkey') THEN
    ALTER TABLE "user_invitations"
      ADD CONSTRAINT "user_invitations_manuscript_id_fkey"
      FOREIGN KEY ("manuscript_id") REFERENCES "manuscripts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "manuscript_versions_media_file_id_idx" ON "manuscript_versions"("media_file_id");
CREATE INDEX IF NOT EXISTS "review_reports_attachment_media_id_idx" ON "review_reports"("attachment_media_id");
CREATE INDEX IF NOT EXISTS "user_invitations_manuscript_id_idx" ON "user_invitations"("manuscript_id");

-- 4. Protect scholarly peer-review & supervisory records from silent cascade destruction
ALTER TABLE "manuscripts" DROP CONSTRAINT IF EXISTS "manuscripts_journal_id_fkey";
ALTER TABLE "manuscripts"
  ADD CONSTRAINT "manuscripts_journal_id_fkey"
  FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "review_requests" DROP CONSTRAINT IF EXISTS "review_requests_journal_id_fkey";
ALTER TABLE "review_requests"
  ADD CONSTRAINT "review_requests_journal_id_fkey"
  FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reviewer_assignments" DROP CONSTRAINT IF EXISTS "reviewer_assignments_reviewer_id_fkey";
ALTER TABLE "reviewer_assignments"
  ADD CONSTRAINT "reviewer_assignments_reviewer_id_fkey"
  FOREIGN KEY ("reviewer_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "review_reports" DROP CONSTRAINT IF EXISTS "review_reports_reviewer_id_fkey";
ALTER TABLE "review_reports"
  ADD CONSTRAINT "review_reports_reviewer_id_fkey"
  FOREIGN KEY ("reviewer_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "editorial_recommendations" DROP CONSTRAINT IF EXISTS "editorial_recommendations_author_id_fkey";
ALTER TABLE "editorial_recommendations"
  ADD CONSTRAINT "editorial_recommendations_author_id_fkey"
  FOREIGN KEY ("author_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Reconcile seeded global policy page scopes (MAIN_WEBSITE vs JOURNAL_TEMPLATE)
UPDATE "journal_pages"
SET "scope" = 'MAIN_WEBSITE'
WHERE "journal_id" IS NULL
  AND "slug" IN (
    'privacy-policy',
    'disclaimer',
    'terms-and-conditions',
    'website-terms',
    'accessibility',
    'accessibility-policy',
    'institutional-transparency',
    'website-usage-policy'
  );

UPDATE "journal_pages"
SET "scope" = 'JOURNAL_TEMPLATE'
WHERE "journal_id" IS NULL
  AND "scope" = 'JOURNAL';

-- 6. Remove global journals.manage permission from single-journal JOURNAL_ADMIN role
DELETE FROM "role_permissions"
WHERE "role_id" IN (SELECT "id" FROM "roles" WHERE "name" = 'JOURNAL_ADMIN')
  AND "permission_id" IN (SELECT "id" FROM "permissions" WHERE "code" = 'journals.manage');

-- 7. Backfill missing role_id on user_journal_assignments from user_roles precedence
UPDATE "user_journal_assignments" uja
SET "role_id" = sub."role_id"
FROM (
  SELECT DISTINCT ON (ur."user_id")
    ur."user_id",
    ur."role_id"
  FROM "user_roles" ur
  JOIN "roles" r ON r."id" = ur."role_id"
  WHERE r."name" IN ('CHIEF_EDITOR', 'JOURNAL_ADMIN', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD', 'CONTENT_ADMIN', 'CONTENT_EDITOR', 'REVIEWER')
  ORDER BY ur."user_id",
    CASE r."name"
      WHEN 'CHIEF_EDITOR' THEN 90
      WHEN 'JOURNAL_ADMIN' THEN 85
      WHEN 'MANAGING_EDITOR' THEN 80
      WHEN 'EDITOR' THEN 70
      WHEN 'EDITORIAL_BOARD' THEN 60
      WHEN 'CONTENT_ADMIN' THEN 50
      WHEN 'CONTENT_EDITOR' THEN 40
      WHEN 'REVIEWER' THEN 20
      ELSE 0
    END DESC
) sub
WHERE uja."role_id" IS NULL
  AND uja."user_id" = sub."user_id";
