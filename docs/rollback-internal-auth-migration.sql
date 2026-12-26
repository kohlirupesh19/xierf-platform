-- Rollback script for 20261224030000_internal_auth_system
-- Run ONLY after rolling back the API/admin code to the previous commit.
-- WARNING: Dropping these tables permanently removes OTP challenges, recovery codes, password history, and auth security settings.

DROP TABLE IF EXISTS "auth_security_settings";
DROP TABLE IF EXISTS "password_history";
DROP TABLE IF EXISTS "recovery_codes";
DROP TABLE IF EXISTS "mfa_methods";
DROP TABLE IF EXISTS "email_verification_tokens";
DROP TABLE IF EXISTS "authentication_challenges";

ALTER TABLE "password_reset_tokens"
  DROP COLUMN IF EXISTS "purpose",
  DROP COLUMN IF EXISTS "attempts",
  DROP COLUMN IF EXISTS "ip_address";

ALTER TABLE "sessions"
  DROP COLUMN IF EXISTS "device_label",
  DROP COLUMN IF EXISTS "auth_method",
  DROP COLUMN IF EXISTS "remember_me",
  DROP COLUMN IF EXISTS "idle_expires_at";

DROP INDEX IF EXISTS "admin_users_username_key";
DROP INDEX IF EXISTS "admin_users_account_status_idx";

ALTER TABLE "admin_users"
  DROP COLUMN IF EXISTS "username",
  DROP COLUMN IF EXISTS "email_verified",
  DROP COLUMN IF EXISTS "email_verified_at",
  DROP COLUMN IF EXISTS "account_status",
  DROP COLUMN IF EXISTS "preferred_mfa_method",
  DROP COLUMN IF EXISTS "must_change_password",
  DROP COLUMN IF EXISTS "require_mfa_reenroll";

DROP TYPE IF EXISTS "MfaPolicyMode";
DROP TYPE IF EXISTS "ChallengePurpose";
DROP TYPE IF EXISTS "MfaMethodType";
DROP TYPE IF EXISTS "AccountStatus";
