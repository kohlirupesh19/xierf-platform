-- Additive non-destructive migration for ZITADEL OIDC external identity mapping
-- Safe to apply on populated databases via: npx prisma migrate deploy

CREATE TABLE IF NOT EXISTS "external_identities" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'zitadel',
    "issuer" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "zitadel_org_id" TEXT,
    "email_snapshot" TEXT,
    "email_verified_snapshot" BOOLEAN NOT NULL DEFAULT false,
    "identity_status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_identities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "external_identities_issuer_subject_key"
    ON "external_identities"("issuer", "subject");

CREATE INDEX IF NOT EXISTS "external_identities_user_id_idx"
    ON "external_identities"("user_id");

DO $$ BEGIN
    ALTER TABLE "external_identities"
        ADD CONSTRAINT "external_identities_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "admin_users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
