-- CreateEnum
CREATE TYPE "VolumeStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "IssueStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ArticleStatus" AS ENUM ('DRAFT', 'UNDER_PREPARATION', 'READY_FOR_PUBLICATION', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED', 'RETRACTED');

-- CreateEnum
CREATE TYPE "ArticleEditorialStatus" AS ENUM ('DRAFT', 'UNDER_PREPARATION', 'READY_FOR_PUBLICATION', 'ACCEPTED', 'TYPESETTING', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ArticleType" AS ENUM ('ORIGINAL_RESEARCH', 'REVIEW_ARTICLE', 'SYSTEMATIC_LITERATURE_REVIEW', 'SURVEY_ARTICLE', 'SHORT_COMMUNICATION', 'TECHNICAL_NOTE', 'PERSPECTIVE_ARTICLE');

-- CreateEnum
CREATE TYPE "EditorialRole" AS ENUM ('EDITOR_IN_CHIEF', 'ASSOCIATE_EDITOR_IN_CHIEF', 'MANAGING_EDITOR', 'ASSOCIATE_EDITOR', 'EDITORIAL_BOARD_MEMBER', 'INTERNATIONAL_ADVISORY_BOARD', 'TECHNICAL_EDITOR');

-- CreateEnum
CREATE TYPE "PageCategory" AS ENUM ('ABOUT', 'ETHICS', 'AUTHOR', 'POLICY', 'GENERAL');

-- CreateEnum
CREATE TYPE "AnnouncementType" AS ENUM ('CALL_FOR_PAPERS', 'NEW_ISSUE_PUBLISHED', 'SPECIAL_ISSUE', 'CONFERENCE_WORKSHOP', 'EDITORIAL_ANNOUNCEMENT', 'SUBMISSION_DEADLINE');

-- CreateEnum
CREATE TYPE "MediaVisibility" AS ENUM ('PUBLIC', 'PRIVATE');

-- CreateEnum
CREATE TYPE "ArticleFileRole" AS ENUM ('MAIN_PDF', 'SUPPLEMENTARY', 'FIGURE', 'THUMBNAIL', 'TEMPLATE');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'FAILURE', 'DENIED');

-- CreateTable
CREATE TABLE "admin_users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),
    "last_login_at" TIMESTAMP(3),
    "password_changed_at" TIMESTAMP(3),
    "two_factor_enabled" BOOLEAN NOT NULL DEFAULT false,
    "two_factor_secret_enc" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "description" TEXT,
    "is_system" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role_id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "csrf_token" TEXT NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_files" (
    "id" UUID NOT NULL,
    "original_name" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256_checksum" TEXT NOT NULL,
    "visibility" "MediaVisibility" NOT NULL DEFAULT 'PUBLIC',
    "storage_provider" TEXT NOT NULL DEFAULT 'local',
    "alt_text" TEXT,
    "uploaded_by_id" UUID,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "media_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "volumes" (
    "id" UUID NOT NULL,
    "volume_number" INTEGER NOT NULL,
    "publication_year" INTEGER NOT NULL,
    "title" TEXT,
    "description" TEXT,
    "cover_image_id" UUID,
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "status" "VolumeStatus" NOT NULL DEFAULT 'DRAFT',
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "volumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issues" (
    "id" UUID NOT NULL,
    "volume_id" UUID NOT NULL,
    "issue_number" INTEGER NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "publication_year" INTEGER NOT NULL,
    "publication_date" TIMESTAMP(3),
    "description" TEXT,
    "editorial_note" TEXT,
    "cover_image_id" UUID,
    "issue_doi" TEXT,
    "is_special_issue" BOOLEAN NOT NULL DEFAULT false,
    "status" "IssueStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMP(3),
    "unpublished_at" TIMESTAMP(3),
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "article_type" "ArticleType" NOT NULL DEFAULT 'ORIGINAL_RESEARCH',
    "abstract" TEXT NOT NULL,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "subject_category" TEXT,
    "editorial_status" "ArticleEditorialStatus" NOT NULL DEFAULT 'DRAFT',
    "status" "ArticleStatus" NOT NULL DEFAULT 'DRAFT',
    "volume_id" UUID,
    "issue_id" UUID,
    "publication_year" INTEGER,
    "publication_date" TIMESTAMP(3),
    "received_date" TIMESTAMP(3),
    "revised_date" TIMESTAMP(3),
    "accepted_date" TIMESTAMP(3),
    "page_range" TEXT,
    "article_number" TEXT,
    "doi" TEXT,
    "license" TEXT,
    "copyright_statement" TEXT,
    "funding_statement" TEXT,
    "conflict_of_interest" TEXT,
    "acknowledgements" TEXT,
    "author_contributions" TEXT,
    "data_availability" TEXT,
    "ethics_statement" TEXT,
    "ai_disclosure" TEXT,
    "published_at" TIMESTAMP(3),
    "unpublished_at" TIMESTAMP(3),
    "retracted_at" TIMESTAMP(3),
    "retraction_notice" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issue_articles" (
    "id" UUID NOT NULL,
    "issue_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "issue_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authors" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "affiliation" TEXT,
    "country" TEXT,
    "email" TEXT,
    "orcid" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "authors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_authors" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "author_order" INTEGER NOT NULL DEFAULT 0,
    "is_corresponding" BOOLEAN NOT NULL DEFAULT false,
    "affiliation_snap" TEXT,
    "country_snap" TEXT,

    CONSTRAINT "article_authors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_files" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "media_file_id" UUID NOT NULL,
    "role" "ArticleFileRole" NOT NULL,
    "label" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_references" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "citation_text" TEXT NOT NULL,
    "doi" TEXT,
    "url" TEXT,

    CONSTRAINT "article_references_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_metadata_history" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "changed_by_id" UUID,
    "change_type" TEXT NOT NULL,
    "change_reason" TEXT,
    "changed_fields" JSONB NOT NULL,
    "previous_values" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_metadata_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editorial_board_members" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "photo_file_id" UUID,
    "academic_designation" TEXT,
    "department" TEXT,
    "institution" TEXT,
    "country" TEXT,
    "biography" TEXT,
    "research_interests" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "orcid_url" TEXT,
    "institutional_profile_url" TEXT,
    "public_email" TEXT,
    "role" "EditorialRole" NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "editorial_board_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_pages" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "PageCategory" NOT NULL DEFAULT 'POLICY',
    "summary" TEXT,
    "content_html" TEXT NOT NULL,
    "seo_title" TEXT,
    "seo_description" TEXT,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "type" "AnnouncementType" NOT NULL DEFAULT 'EDITORIAL_ANNOUNCEMENT',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "image_file_id" UUID,
    "link_url" TEXT,
    "starts_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "priority" INTEGER NOT NULL DEFAULT 0,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "journal_name" TEXT NOT NULL,
    "journal_abbreviation" TEXT NOT NULL,
    "tagline" TEXT NOT NULL,
    "logo_file_id" UUID,
    "favicon_file_id" UUID,
    "journal_email" TEXT,
    "editorial_email" TEXT,
    "technical_email" TEXT,
    "institutional_address" TEXT,
    "website_url" TEXT,
    "google_form_url" TEXT,
    "issn_print" TEXT,
    "issn_online" TEXT,
    "publisher_name" TEXT,
    "indexing_info" TEXT,
    "publication_frequency" TEXT NOT NULL DEFAULT 'Quarterly (four issues annually)',
    "language" TEXT NOT NULL DEFAULT 'English',
    "peer_review_model" TEXT NOT NULL DEFAULT 'Double-anonymous peer review',
    "open_access_statement" TEXT NOT NULL,
    "copyright_statement" TEXT NOT NULL,
    "license_name" TEXT NOT NULL DEFAULT 'Creative Commons Attribution 4.0 International (CC BY 4.0)',
    "license_url" TEXT DEFAULT 'https://creativecommons.org/licenses/by/4.0/',
    "apc_finalized" BOOLEAN NOT NULL DEFAULT false,
    "apc_submission_fee" TEXT,
    "apc_amount" TEXT,
    "apc_currency" TEXT,
    "apc_waiver_policy" TEXT,
    "apc_discount_policy" TEXT,
    "apc_refund_policy" TEXT,
    "apc_payment_instructions" TEXT,
    "special_issues_enabled" BOOLEAN NOT NULL DEFAULT false,
    "social_links" JSONB NOT NULL DEFAULT '{}',
    "footer_description" TEXT,
    "seo_default_title" TEXT,
    "seo_default_description" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "actor_email" TEXT,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "outcome" "AuditOutcome" NOT NULL DEFAULT 'SUCCESS',
    "ip_address" TEXT,
    "user_agent" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_users_email_key" ON "admin_users"("email");

-- CreateIndex
CREATE INDEX "admin_users_email_idx" ON "admin_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_files_storage_key_key" ON "media_files"("storage_key");

-- CreateIndex
CREATE INDEX "media_files_visibility_deleted_at_idx" ON "media_files"("visibility", "deleted_at");

-- CreateIndex
CREATE INDEX "media_files_mime_type_idx" ON "media_files"("mime_type");

-- CreateIndex
CREATE INDEX "volumes_publication_year_idx" ON "volumes"("publication_year");

-- CreateIndex
CREATE INDEX "volumes_status_idx" ON "volumes"("status");

-- CreateIndex
CREATE UNIQUE INDEX "volumes_volume_number_publication_year_key" ON "volumes"("volume_number", "publication_year");

-- CreateIndex
CREATE UNIQUE INDEX "issues_slug_key" ON "issues"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "issues_issue_doi_key" ON "issues"("issue_doi");

-- CreateIndex
CREATE INDEX "issues_status_publication_date_idx" ON "issues"("status", "publication_date");

-- CreateIndex
CREATE INDEX "issues_publication_year_idx" ON "issues"("publication_year");

-- CreateIndex
CREATE UNIQUE INDEX "issues_volume_id_issue_number_key" ON "issues"("volume_id", "issue_number");

-- CreateIndex
CREATE UNIQUE INDEX "articles_slug_key" ON "articles"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "articles_doi_key" ON "articles"("doi");

-- CreateIndex
CREATE INDEX "articles_status_publication_date_idx" ON "articles"("status", "publication_date");

-- CreateIndex
CREATE INDEX "articles_publication_year_idx" ON "articles"("publication_year");

-- CreateIndex
CREATE INDEX "articles_subject_category_idx" ON "articles"("subject_category");

-- CreateIndex
CREATE INDEX "issue_articles_issue_id_display_order_idx" ON "issue_articles"("issue_id", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "issue_articles_issue_id_article_id_key" ON "issue_articles"("issue_id", "article_id");

-- CreateIndex
CREATE INDEX "authors_full_name_idx" ON "authors"("full_name");

-- CreateIndex
CREATE INDEX "authors_orcid_idx" ON "authors"("orcid");

-- CreateIndex
CREATE INDEX "article_authors_article_id_author_order_idx" ON "article_authors"("article_id", "author_order");

-- CreateIndex
CREATE UNIQUE INDEX "article_authors_article_id_author_id_key" ON "article_authors"("article_id", "author_id");

-- CreateIndex
CREATE INDEX "article_files_article_id_role_is_current_idx" ON "article_files"("article_id", "role", "is_current");

-- CreateIndex
CREATE INDEX "article_references_article_id_order_idx" ON "article_references"("article_id", "order");

-- CreateIndex
CREATE INDEX "article_metadata_history_article_id_created_at_idx" ON "article_metadata_history"("article_id", "created_at");

-- CreateIndex
CREATE INDEX "editorial_board_members_role_display_order_idx" ON "editorial_board_members"("role", "display_order");

-- CreateIndex
CREATE INDEX "editorial_board_members_is_active_idx" ON "editorial_board_members"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "journal_pages_slug_key" ON "journal_pages"("slug");

-- CreateIndex
CREATE INDEX "journal_pages_category_is_published_idx" ON "journal_pages"("category", "is_published");

-- CreateIndex
CREATE INDEX "announcements_is_published_priority_idx" ON "announcements"("is_published", "priority");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_resource_type_resource_id_idx" ON "audit_logs"("resource_type", "resource_id");

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "volumes" ADD CONSTRAINT "volumes_cover_image_id_fkey" FOREIGN KEY ("cover_image_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_volume_id_fkey" FOREIGN KEY ("volume_id") REFERENCES "volumes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_cover_image_id_fkey" FOREIGN KEY ("cover_image_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_volume_id_fkey" FOREIGN KEY ("volume_id") REFERENCES "volumes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_articles" ADD CONSTRAINT "issue_articles_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_articles" ADD CONSTRAINT "issue_articles_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_authors" ADD CONSTRAINT "article_authors_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_authors" ADD CONSTRAINT "article_authors_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "authors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_files" ADD CONSTRAINT "article_files_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_files" ADD CONSTRAINT "article_files_media_file_id_fkey" FOREIGN KEY ("media_file_id") REFERENCES "media_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_references" ADD CONSTRAINT "article_references_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_metadata_history" ADD CONSTRAINT "article_metadata_history_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_metadata_history" ADD CONSTRAINT "article_metadata_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "editorial_board_members" ADD CONSTRAINT "editorial_board_members_photo_file_id_fkey" FOREIGN KEY ("photo_file_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_image_file_id_fkey" FOREIGN KEY ("image_file_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_settings" ADD CONSTRAINT "journal_settings_logo_file_id_fkey" FOREIGN KEY ("logo_file_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_settings" ADD CONSTRAINT "journal_settings_favicon_file_id_fkey" FOREIGN KEY ("favicon_file_id") REFERENCES "media_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
