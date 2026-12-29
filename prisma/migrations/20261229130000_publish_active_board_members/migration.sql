-- The public editorial board now honours "is_published", which no screen could set until this release.
-- Every active profile was already public, so record that explicitly to keep the live website unchanged.
UPDATE "editorial_board_members"
SET "is_published" = true
WHERE "is_active" = true
  AND "is_published" = false
  AND "deleted_at" IS NULL;
