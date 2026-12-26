CREATE TABLE IF NOT EXISTS "editorial_tasks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "journal_id" UUID NOT NULL,
  "assigned_to_id" UUID NOT NULL,
  "assigned_by_id" UUID,
  "task_type" TEXT NOT NULL DEFAULT 'CONTENT_PAGE',
  "title" TEXT NOT NULL,
  "instructions" TEXT,
  "target_url" TEXT,
  "priority" TEXT NOT NULL DEFAULT 'NORMAL',
  "status" TEXT NOT NULL DEFAULT 'TODO',
  "due_date" TIMESTAMP(3),
  "completion_note" TEXT,
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "editorial_tasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "editorial_tasks_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "editorial_tasks_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "editorial_tasks_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "editorial_tasks_journal_id_status_idx" ON "editorial_tasks"("journal_id", "status");
CREATE INDEX IF NOT EXISTS "editorial_tasks_assigned_to_id_status_idx" ON "editorial_tasks"("assigned_to_id", "status");
