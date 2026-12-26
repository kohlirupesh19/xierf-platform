-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'LOCKED');

-- CreateEnum
CREATE TYPE "MfaMethodType" AS ENUM ('EMAIL_OTP', 'TOTP', 'WEBAUTHN');

-- CreateEnum
CREATE TYPE "ChallengePurpose" AS ENUM ('LOGIN_EMAIL_OTP', 'LOGIN_TOTP', 'EMAIL_VERIFICATION', 'PASSWORD_RESET_OTP', 'MFA_ENROLLMENT');

-- CreateEnum
CREATE TYPE "MfaPolicyMode" AS ENUM ('OPTIONAL', 'ALL_USERS', 'ADMINS_ONLY', 'SUPER_ADMINS_ONLY', 'SELECTED_ROLES');

-- AlterTable admin_users (additive, preserves all existing accounts/roles/journal assignments)
ALTER TABLE "admin_users"
  ADD COLUMN IF NOT EXISTS "username" TEXT,
  ADD COLUMN IF NOT EXISTS "email_verified" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "email_verified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "account_status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "preferred_mfa_method" "MfaMethodType",
  ADD COLUMN IF NOT EXISTS "must_change_password" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "require_mfa_reenroll" BOOLEAN NOT NULL DEFAULT false;

-- Backfill email_verified_at and account_status for pre-existing accounts
UPDATE "admin_users"
SET "email_verified_at" = COALESCE("email_verified_at", "created_at")
WHERE "email_verified" = true AND "email_verified_at" IS NULL;

UPDATE "admin_users"
SET "account_status" = 'SUSPENDED'
WHERE "is_active" = false AND "account_status" = 'ACTIVE';

CREATE UNIQUE INDEX IF NOT EXISTS "admin_users_username_key" ON "admin_users"("username");
CREATE INDEX IF NOT EXISTS "admin_users_account_status_idx" ON "admin_users"("account_status");

-- AlterTable sessions
ALTER TABLE "sessions"
  ADD COLUMN IF NOT EXISTS "device_label" TEXT,
  ADD COLUMN IF NOT EXISTS "auth_method" TEXT NOT NULL DEFAULT 'password_email_otp',
  ADD COLUMN IF NOT EXISTS "remember_me" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "idle_expires_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "sessions_user_id_revoked_at_idx" ON "sessions"("user_id", "revoked_at");

-- AlterTable password_reset_tokens
ALTER TABLE "password_reset_tokens"
  ADD COLUMN IF NOT EXISTS "purpose" TEXT NOT NULL DEFAULT 'RESET_LINK',
  ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "ip_address" TEXT;

CREATE INDEX IF NOT EXISTS "password_reset_tokens_expires_at_idx" ON "password_reset_tokens"("expires_at");

-- CreateTable authentication_challenges
CREATE TABLE IF NOT EXISTS "authentication_challenges" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "challenge_hash" TEXT NOT NULL,
  "otp_hash" TEXT,
  "purpose" "ChallengePurpose" NOT NULL,
  "method" "MfaMethodType" NOT NULL DEFAULT 'EMAIL_OTP',
  "remember_me" BOOLEAN NOT NULL DEFAULT false,
  "ip_address" TEXT,
  "user_agent" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "resend_count" INTEGER NOT NULL DEFAULT 0,
  "last_sent_at" TIMESTAMP(3),
  "expires_at" TIMESTAMP(3) NOT NULL,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "authentication_challenges_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "authentication_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "authentication_challenges_challenge_hash_key" ON "authentication_challenges"("challenge_hash");
CREATE INDEX IF NOT EXISTS "authentication_challenges_user_id_purpose_consumed_at_idx" ON "authentication_challenges"("user_id", "purpose", "consumed_at");
CREATE INDEX IF NOT EXISTS "authentication_challenges_expires_at_idx" ON "authentication_challenges"("expires_at");

-- CreateTable email_verification_tokens
CREATE TABLE IF NOT EXISTS "email_verification_tokens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "otp_hash" TEXT NOT NULL,
  "purpose" TEXT NOT NULL DEFAULT 'EMAIL_OWNERSHIP',
  "email_snapshot" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "resend_count" INTEGER NOT NULL DEFAULT 0,
  "last_sent_at" TIMESTAMP(3),
  "expires_at" TIMESTAMP(3) NOT NULL,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "email_verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "email_verification_tokens_user_id_verified_at_idx" ON "email_verification_tokens"("user_id", "verified_at");
CREATE INDEX IF NOT EXISTS "email_verification_tokens_expires_at_idx" ON "email_verification_tokens"("expires_at");

-- CreateTable mfa_methods
CREATE TABLE IF NOT EXISTS "mfa_methods" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "method_type" "MfaMethodType" NOT NULL,
  "label" TEXT,
  "encrypted_secret" TEXT,
  "is_enabled" BOOLEAN NOT NULL DEFAULT false,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "last_used_step" BIGINT,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "mfa_methods_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mfa_methods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "mfa_methods_user_id_method_type_key" ON "mfa_methods"("user_id", "method_type");
CREATE INDEX IF NOT EXISTS "mfa_methods_user_id_is_enabled_idx" ON "mfa_methods"("user_id", "is_enabled");

-- CreateTable recovery_codes
CREATE TABLE IF NOT EXISTS "recovery_codes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "code_hash" TEXT NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "recovery_codes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "recovery_codes_code_hash_key" ON "recovery_codes"("code_hash");
CREATE INDEX IF NOT EXISTS "recovery_codes_user_id_used_at_idx" ON "recovery_codes"("user_id", "used_at");

-- CreateTable password_history
CREATE TABLE IF NOT EXISTS "password_history" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "password_hash" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "password_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "password_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "password_history_user_id_created_at_idx" ON "password_history"("user_id", "created_at");

-- CreateTable auth_security_settings
CREATE TABLE IF NOT EXISTS "auth_security_settings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "mfa_policy_mode" "MfaPolicyMode" NOT NULL DEFAULT 'ALL_USERS',
  "mfa_required_roles" TEXT[] DEFAULT ARRAY['SUPER_ADMIN', 'PUBLISHER_ADMIN', 'JOURNAL_ADMIN']::TEXT[],
  "allow_email_otp" BOOLEAN NOT NULL DEFAULT true,
  "allow_totp" BOOLEAN NOT NULL DEFAULT true,
  "otp_expiry_seconds" INTEGER NOT NULL DEFAULT 300,
  "otp_resend_cooldown_seconds" INTEGER NOT NULL DEFAULT 60,
  "otp_max_attempts" INTEGER NOT NULL DEFAULT 5,
  "max_failed_logins" INTEGER NOT NULL DEFAULT 5,
  "lockout_minutes" INTEGER NOT NULL DEFAULT 15,
  "session_idle_minutes" INTEGER NOT NULL DEFAULT 30,
  "session_absolute_hours" INTEGER NOT NULL DEFAULT 12,
  "remember_me_days" INTEGER NOT NULL DEFAULT 14,
  "require_email_verification" BOOLEAN NOT NULL DEFAULT true,
  "password_history_count" INTEGER NOT NULL DEFAULT 5,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "auth_security_settings_pkey" PRIMARY KEY ("id")
);

-- Seed singleton default security policy
INSERT INTO "auth_security_settings" ("id") VALUES ('default') ON CONFLICT ("id") DO NOTHING;

-- Backfill TOTP mfa_methods rows for users who already had two_factor_enabled = true
INSERT INTO "mfa_methods" ("user_id", "method_type", "label", "encrypted_secret", "is_enabled", "is_primary", "verified_at")
SELECT "id", 'TOTP', 'Authenticator App', "two_factor_secret_enc", true, false, NOW()
FROM "admin_users"
WHERE "two_factor_enabled" = true AND "two_factor_secret_enc" IS NOT NULL
ON CONFLICT ("user_id", "method_type") DO NOTHING;
