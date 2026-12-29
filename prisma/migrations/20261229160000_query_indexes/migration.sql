-- Indexes for lookups that otherwise scan whole tables: issue publishing, author pages, journal lists and logs.
CREATE INDEX "article_authors_author_id_idx" ON "article_authors"("author_id");
CREATE INDEX "articles_volume_id_idx" ON "articles"("volume_id");
CREATE INDEX "articles_issue_id_idx" ON "articles"("issue_id");
CREATE INDEX "articles_journal_id_status_publication_date_idx" ON "articles"("journal_id", "status", "publication_date");
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");
CREATE INDEX "issue_articles_article_id_idx" ON "issue_articles"("article_id");
CREATE INDEX "manuscripts_updated_at_idx" ON "manuscripts"("updated_at");
CREATE INDEX "media_files_created_at_idx" ON "media_files"("created_at");
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");
