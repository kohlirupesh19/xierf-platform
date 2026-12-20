-- Allow free-text custom categories on journal_pages while preserving all existing values
ALTER TABLE "journal_pages" ALTER COLUMN "category" DROP DEFAULT;
ALTER TABLE "journal_pages" ALTER COLUMN "category" TYPE TEXT USING "category"::text;
ALTER TABLE "journal_pages" ALTER COLUMN "category" SET DEFAULT 'GENERAL';
