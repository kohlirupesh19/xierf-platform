-- Additive migration: link journal_pages directly to Level-1 JournalNavItem headings (safe SetNull on heading delete)
ALTER TABLE "journal_pages"
  ADD COLUMN IF NOT EXISTS "heading_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'journal_pages_heading_id_fkey'
  ) THEN
    ALTER TABLE "journal_pages"
      ADD CONSTRAINT "journal_pages_heading_id_fkey"
      FOREIGN KEY ("heading_id") REFERENCES "journal_nav_items"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "journal_pages_heading_id_idx"
  ON "journal_pages"("heading_id");
