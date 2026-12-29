-- Fast "contains" search. A trigram index stores every three-letter piece of a text.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "articles_title_idx" ON "articles" USING GIN ("title" gin_trgm_ops);
CREATE INDEX "articles_abstract_idx" ON "articles" USING GIN ("abstract" gin_trgm_ops);
CREATE INDEX "articles_doi_idx" ON "articles" USING GIN ("doi" gin_trgm_ops);
CREATE INDEX "articles_subject_category_trgm_idx" ON "articles" USING GIN ("subject_category" gin_trgm_ops);
CREATE INDEX "articles_keywords_idx" ON "articles" USING GIN ("keywords");
CREATE INDEX "authors_full_name_trgm_idx" ON "authors" USING GIN ("full_name" gin_trgm_ops);
