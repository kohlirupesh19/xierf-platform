-- Additive migration: customizable per-journal navigation tree & footer configuration
ALTER TABLE "journals"
  ADD COLUMN IF NOT EXISTS "footer_config" JSONB;

CREATE TABLE IF NOT EXISTS "journal_nav_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "journal_id" UUID NOT NULL,
  "label" TEXT NOT NULL,
  "item_type" TEXT NOT NULL DEFAULT 'PAGE',
  "url" TEXT,
  "page_slug" TEXT,
  "parent_id" UUID,
  "display_order" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT true,
  "open_in_new_tab" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "journal_nav_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "journal_nav_items_journal_id_fkey"
    FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "journal_nav_items_parent_id_fkey"
    FOREIGN KEY ("parent_id") REFERENCES "journal_nav_items"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "journal_nav_items_journal_id_parent_id_display_order_idx"
  ON "journal_nav_items"("journal_id", "parent_id", "display_order");
