-- Additive migration: extend journal_pages for dynamic navigation, custom pages, SEO, and ordering
ALTER TABLE "journal_pages"
  ADD COLUMN IF NOT EXISTS "canonical_url" TEXT,
  ADD COLUMN IF NOT EXISTS "is_visible_in_nav" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "show_in_footer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "show_in_sitemap" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "navigation_group" TEXT NOT NULL DEFAULT 'policies',
  ADD COLUMN IF NOT EXISTS "is_custom" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "published_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "journal_pages_journal_id_is_published_display_order_idx"
  ON "journal_pages"("journal_id", "is_published", "display_order");
