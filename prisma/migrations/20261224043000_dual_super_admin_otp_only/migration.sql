-- Dual Super Admin Passwordless Email OTP migration (additive & reversible)
CREATE TYPE "AuthPolicy" AS ENUM ('EMAIL_OTP_ONLY', 'PASSWORD_REQUIRED');

ALTER TABLE "admin_users"
  ALTER COLUMN "password_hash" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "authentication_policy" "AuthPolicy" NOT NULL DEFAULT 'PASSWORD_REQUIRED',
  ADD COLUMN IF NOT EXISTS "is_protected_account" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "admin_users_authentication_policy_idx" ON "admin_users"("authentication_policy");
