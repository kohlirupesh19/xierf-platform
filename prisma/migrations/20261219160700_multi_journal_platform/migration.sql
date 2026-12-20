-- CreateEnum
CREATE TYPE "JournalStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SpecialIssueStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CallStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PublicationEventStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED');

-- DropIndex
DROP INDEX "volumes_volume_number_publication_year_key";

-- AlterTable
ALTER TABLE "announcements" ADD COLUMN     "journal_id" UUID,
ADD COLUMN     "slug" TEXT;

-- AlterTable
ALTER TABLE "articles" ADD COLUMN     "canonical_url" TEXT,
ADD COLUMN     "correction_notice" TEXT,
ADD COLUMN     "deleted_at" TIMESTAMP(3),
ADD COLUMN     "is_corrected" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "journal_id" UUID,
ADD COLUMN     "subtitle" TEXT;

-- AlterTable
ALTER TABLE "editorial_board_members" ADD COLUMN     "appointment_end" TIMESTAMP(3),
ADD COLUMN     "appointment_start" TIMESTAMP(3),
ADD COLUMN     "deleted_at" TIMESTAMP(3),
ADD COLUMN     "is_published" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "issues" ADD COLUMN     "journal_id" UUID,
ADD COLUMN     "special_issue_id" UUID;

-- AlterTable
ALTER TABLE "journal_pages" ADD COLUMN     "journal_id" UUID;

-- AlterTable
ALTER TABLE "media_files" ADD COLUMN     "journal_id" UUID;

-- AlterTable
ALTER TABLE "volumes" ADD COLUMN     "display_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "journal_id" UUID;

-- CreateTable
CREATE TABLE "publishers" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "name" TEXT NOT NULL,
    "short_name" TEXT,
    "tagline" TEXT,
    "description" TEXT,
    "logo_file_id" UUID,
    "address" TEXT,
    "general_email" TEXT,
    "technical_email" TEXT,
    "phone" TEXT,
    "website_url" TEXT,
    "social_links" JSONB NOT NULL DEFAULT '{}',
    "footer_description" TEXT,
    "default_language" TEXT NOT NULL DEFAULT 'English',
    "default_timezone" TEXT NOT NULL DEFAULT 'UTC',
    "seo_default_title" TEXT,
    "seo_default_description" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "publishers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journals" (
    "id" UUID NOT NULL,
    "publisher_id" TEXT NOT NULL DEFAULT 'default',
    "name" TEXT NOT NULL,
    "acronym" TEXT NOT NULL,
    "standard_abbreviation" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "short_description" TEXT,
    "full_description" TEXT,
    "aims" TEXT,
    "scope" TEXT,
    "subject_categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "logo_file_id" UUID,
    "cover_image_id" UUID,
    "issn_print" TEXT,
    "issn_online" TEXT,
    "coden" TEXT,
    "doi_prefix" TEXT,
    "publication_language" TEXT,
    "publication_frequency" TEXT,
    "publishing_model" TEXT,
    "peer_review_model" TEXT,
    "copyright_policy" TEXT,
    "license_name" TEXT,
    "license_url" TEXT,
    "archiving_policy" TEXT,
    "indexing_info" TEXT,
    "accepted_article_types" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "editor_in_chief_name" TEXT,
    "managing_editor_name" TEXT,
    "editorial_email" TEXT,
    "contact_info" TEXT,
    "website_url" TEXT,
    "google_form_url" TEXT,
    "submissions_enabled" BOOLEAN NOT NULL DEFAULT true,
    "submission_instructions" TEXT,
    "submission_notice" TEXT,
    "apc_finalized" BOOLEAN NOT NULL DEFAULT false,
    "apc_submission_fee" TEXT,
    "apc_amount" TEXT,
    "apc_currency" TEXT,
    "apc_waiver_policy" TEXT,
    "apc_discount_policy" TEXT,
    "apc_refund_policy" TEXT,
    "apc_payment_instructions" TEXT,
    "special_issues_enabled" BOOLEAN NOT NULL DEFAULT true,
    "status" "JournalStatus" NOT NULL DEFAULT 'DRAFT',
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "seo_title" TEXT,
    "seo_description" TEXT,
    "published_at" TIMESTAMP(3),
    "unpublished_at" TIMESTAMP(3),
    "archived_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_editorial_assignments" (
    "id" UUID NOT NULL,
    "journal_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "role" "EditorialRole" NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "appointment_start" TIMESTAMP(3),
    "appointment_end" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_editorial_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "special_issues" (
    "id" UUID NOT NULL,
    "journal_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "guest_editors" TEXT,
    "description" TEXT,
    "aims_and_scope" TEXT,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "submission_deadline" TIMESTAMP(3),
    "submission_instructions" TEXT,
    "submission_url" TEXT,
    "banner_file_id" UUID,
    "status" "SpecialIssueStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "special_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calls_for_papers" (
    "id" UUID NOT NULL,
    "journal_id" UUID,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "research_topics" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "guest_editors" TEXT,
    "submission_deadline" TIMESTAMP(3),
    "submission_url" TEXT,
    "status" "CallStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calls_for_papers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_journal_assignments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "journal_id" UUID NOT NULL,
    "role_id" UUID,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_journal_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_events" (
    "id" UUID NOT NULL,
    "event_type" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "journal_id" UUID,
    "paths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "PublicationEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "last_error" TEXT,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "publication_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "journals_acronym_key" ON "journals"("acronym");

-- CreateIndex
CREATE UNIQUE INDEX "journals_slug_key" ON "journals"("slug");

-- CreateIndex
CREATE INDEX "journals_status_is_public_display_order_idx" ON "journals"("status", "is_public", "display_order");

-- CreateIndex
CREATE INDEX "journals_publisher_id_idx" ON "journals"("publisher_id");

-- CreateIndex
CREATE INDEX "journals_deleted_at_idx" ON "journals"("deleted_at");

-- CreateIndex
CREATE INDEX "journal_editorial_assignments_journal_id_role_display_order_idx" ON "journal_editorial_assignments"("journal_id", "role", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "journal_editorial_assignments_journal_id_member_id_key" ON "journal_editorial_assignments"("journal_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "special_issues_slug_key" ON "special_issues"("slug");

-- CreateIndex
CREATE INDEX "special_issues_journal_id_status_idx" ON "special_issues"("journal_id", "status");

-- CreateIndex
CREATE INDEX "special_issues_deleted_at_idx" ON "special_issues"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "calls_for_papers_slug_key" ON "calls_for_papers"("slug");

-- CreateIndex
CREATE INDEX "calls_for_papers_journal_id_status_idx" ON "calls_for_papers"("journal_id", "status");

-- CreateIndex
CREATE INDEX "calls_for_papers_submission_deadline_idx" ON "calls_for_papers"("submission_deadline");

-- CreateIndex
CREATE INDEX "calls_for_papers_deleted_at_idx" ON "calls_for_papers"("deleted_at");

-- CreateIndex
CREATE INDEX "user_journal_assignments_journal_id_idx" ON "user_journal_assignments"("journal_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_journal_assignments_user_id_journal_id_key" ON "user_journal_assignments"("user_id", "journal_id");

-- CreateIndex
CREATE INDEX "publication_events_status_created_at_idx" ON "publication_events"("status", "created_at");

-- CreateIndex
CREATE INDEX "publication_events_journal_id_idx" ON "publication_events"("journal_id");

-- CreateIndex
CREATE UNIQUE INDEX "announcements_slug_key" ON "announcements"("slug");

-- CreateIndex
CREATE INDEX "announcements_journal_id_idx" ON "announcements"("journal_id");

-- CreateIndex
CREATE INDEX "articles_journal_id_idx" ON "articles"("journal_id");

-- CreateIndex
CREATE INDEX "articles_deleted_at_idx" ON "articles"("deleted_at");

-- CreateIndex
CREATE INDEX "editorial_board_members_deleted_at_idx" ON "editorial_board_members"("deleted_at");

-- CreateIndex
CREATE INDEX "issues_journal_id_idx" ON "issues"("journal_id");

-- CreateIndex
CREATE INDEX "journal_pages_journal_id_idx" ON "journal_pages"("journal_id");

-- CreateIndex
CREATE INDEX "media_files_journal_id_idx" ON "media_files"("journal_id");

-- CreateIndex
CREATE INDEX "volumes_journal_id_idx" ON "volumes"("journal_id");

-- CreateIndex
CREATE UNIQUE INDEX "volumes_journal_id_volume_number_publication_year_key" ON "volumes"("journal_id", "volume_number", "publication_year");

-- AddForeignKey
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishers" ADD CONSTRAINT "publishers_logo_file_id_fkey" FOREIGN KEY ("logo_file_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journals" ADD CONSTRAINT "journals_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journals" ADD CONSTRAINT "journals_logo_file_id_fkey" FOREIGN KEY ("logo_file_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journals" ADD CONSTRAINT "journals_cover_image_id_fkey" FOREIGN KEY ("cover_image_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_editorial_assignments" ADD CONSTRAINT "journal_editorial_assignments_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_editorial_assignments" ADD CONSTRAINT "journal_editorial_assignments_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "editorial_board_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_issues" ADD CONSTRAINT "special_issues_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_issues" ADD CONSTRAINT "special_issues_banner_file_id_fkey" FOREIGN KEY ("banner_file_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calls_for_papers" ADD CONSTRAINT "calls_for_papers_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_journal_assignments" ADD CONSTRAINT "user_journal_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_journal_assignments" ADD CONSTRAINT "user_journal_assignments_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_journal_assignments" ADD CONSTRAINT "user_journal_assignments_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_events" ADD CONSTRAINT "publication_events_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "volumes" ADD CONSTRAINT "volumes_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_special_issue_id_fkey" FOREIGN KEY ("special_issue_id") REFERENCES "special_issues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_pages" ADD CONSTRAINT "journal_pages_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

