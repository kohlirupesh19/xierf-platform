-- Additive migration: explicit scope isolation between MAIN_WEBSITE, JOURNAL_TEMPLATE, and JOURNAL rows
ALTER TABLE "journal_pages"
  ADD COLUMN IF NOT EXISTS "scope" TEXT NOT NULL DEFAULT 'JOURNAL';

-- Backfill existing records accurately without losing any data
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
  AND "scope" != 'MAIN_WEBSITE';

UPDATE "journal_pages"
SET "scope" = 'JOURNAL'
WHERE "journal_id" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "journal_pages_scope_is_published_idx"
  ON "journal_pages"("scope", "is_published");
