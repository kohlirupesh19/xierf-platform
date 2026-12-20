# Self-Hosted authentik SSO & Mandatory Email OTP MFA Guide

This runbook configures **self-hosted authentik (`2025.2.4`)** as the Identity Provider (IdP) for the **XIERF Multi-Journal Management Dashboard**, using OpenID Connect (OIDC) Authorization Code Flow with PKCE (`S256`) and mandatory **Email OTP MFA** via authentik's official **Email Authenticator Setup** and **Authenticator Validation** stages.

The application backend (`@ijfma/api`) remains authoritative for:
- Server-managed opaque sessions (`sessions` table, `HttpOnly`, `SameSite=Lax`, `Secure` in production, CSRF header protection).
- Role-based access control (RBAC) and journal-level assignments (`user_journal_assignments`).
- Immutable identity mapping via `(issuer, subject)` in the `external_identities` table.
- Security audit logging (`audit_logs`).

No passwords or OTP codes are stored in the application database for authentik-authenticated users.

---

## 1. Architecture & Isolation

Files provided in this repository:
- [docker-compose.yml](file:///Users/rupesh/Documents/Journal%20Website/infra/authentik/docker-compose.yml) — version-pinned `ghcr.io/goauthentik/server:2025.2.4` (`server` + `worker`), dedicated `postgres:16.4-alpine`, and `redis:7.4-alpine` on an isolated bridge network (no Docker socket mount, no public DB/Redis ports).
- [.env.example](file:///Users/rupesh/Documents/Journal%20Website/infra/authentik/.env.example) — required environment variables.

| Service | Local URL | Production Example |
|---|---|---|
| Public Publisher Website | `http://localhost:3000` | `https://publisher.yourdomain.com` |
| Admin Dashboard | `http://localhost:3001` | `https://admin.yourdomain.com` |
| Backend API | `http://localhost:4000/api` | `https://api.yourdomain.com/api` |
| authentik Admin & Login | `http://localhost:9000` | `https://auth.yourdomain.com` |

---

## 2. Configure SMTP & Verify Email Delivery

1. Set your verified SMTP credentials in [infra/authentik/.env](file:///Users/rupesh/Documents/Journal%20Website/infra/authentik/.env):
   ```env
   AUTHENTIK_EMAIL__HOST=smtp.hostinger.com
   AUTHENTIK_EMAIL__PORT=587
   AUTHENTIK_EMAIL__USERNAME=info@xierf.org
   AUTHENTIK_EMAIL__PASSWORD=<your-smtp-password>
   AUTHENTIK_EMAIL__USE_TLS=true
   AUTHENTIK_EMAIL__USE_SSL=false
   AUTHENTIK_EMAIL__TIMEOUT=10
   AUTHENTIK_EMAIL__FROM=XIERF Academic Publishing <info@xierf.org>
   ```
   *(Never enable `USE_TLS` and `USE_SSL` simultaneously. Port `587` uses STARTTLS.)*
2. Apply env changes:
   ```bash
   docker compose -f infra/authentik/docker-compose.yml up -d
   ```
3. Verify delivery with authentik's official test command:
   ```bash
   docker compose -f infra/authentik/docker-compose.yml exec authentik-worker ak test_email recipient@yourdomain.com
   ```
4. Ensure DNS **SPF**, **DKIM**, and **DMARC** records are active on your sending domain.

---

## 3. Configure Mandatory Email OTP MFA (authentik 2025.2+)

Open **http://localhost:9000/if/admin/** (log in as `akadmin` using `AUTHENTIK_BOOTSTRAP_PASSWORD` from `infra/authentik/.env`):

1. **Create Email Authenticator Setup Stage** (*Flows and Stages → Stages → Create → Email Authenticator Setup Stage*):
   - Name: `xierf-email-otp-setup`
   - Use global connection: **Enabled**
   - Token expiry: `minutes=10`
   - Subject: `XIERF Verification Code`
2. **Create / Update Authenticator Validation Stage** (*Stages → Create → Authenticator Validation Stage*):
   - Name: `xierf-email-otp-validate`
   - **Device Classes:** `Email` **only**
   - **Not configured action:** `Configure` *(mandatory — prevents password-only bypass)*
   - **Configuration stages:** `xierf-email-otp-setup`
   - **Last validation threshold:** `seconds=0` *(checks Email OTP on every login)*
   - **Email OTP throttling:** nonzero exponential backoff factor
3. **Bind to Authentication Flow** (*Flows → default-authentication-flow → Stage Bindings*):
   1. Identification stage (`10`)
   2. Password stage (`20`)
   3. **`xierf-email-otp-validate` (`25`)**
   4. User Login stage (`30`)

---

## 4. Register the OAuth2 / OIDC Provider & Application

1. *Applications → Providers → Create → OAuth2/OpenID Provider*:
   - Name: `XIERF Dashboard`
   - Authentication flow: `default-authentication-flow` (with Email OTP stage!)
   - Client type: **Confidential**
   - Redirect URIs (Strict):
     - Dev: `http://localhost:4000/api/auth/oidc/callback`
     - Prod: `https://api.yourdomain.com/api/auth/oidc/callback`
   - Signing Key: select authentik's RS256 keypair.
   - Scopes: `openid`, `profile`, `email`.
   - Copy **Client ID** and **Client Secret**.
2. *Applications → Applications → Create*:
   - Name: `XIERF Dashboard`
   - Slug: `xierf-dashboard`
   - Provider: `XIERF Dashboard`
3. Add to [apps/api/.env](file:///Users/rupesh/Documents/Journal%20Website/apps/api/.env):
   ```env
   AUTHENTIK_ISSUER_URL=http://localhost:9000/application/o/xierf-dashboard/
   AUTHENTIK_DISCOVERY_URL=http://localhost:9000/application/o/xierf-dashboard/.well-known/openid-configuration
   AUTHENTIK_CLIENT_ID=<client-id>
   AUTHENTIK_CLIENT_SECRET=<client-secret>
   AUTHENTIK_REDIRECT_URI=http://localhost:4000/api/auth/oidc/callback
   AUTHENTIK_POST_LOGOUT_REDIRECT_URI=http://localhost:3001/login
   AUTHENTIK_SCOPES=openid profile email
   AUTHENTIK_REQUIRE_MFA=true
   LEGACY_LOGIN_ENABLED=true
   ```
   *(Verify discovery returns `200 OK` at `AUTHENTIK_DISCOVERY_URL`.)*

---

## 5. Link Existing Administrators by Immutable `(issuer, subject)`

Never auto-link by unverified email. After creating the admin user in authentik and reading their immutable `sub` claim:

```sql
INSERT INTO external_identities (
  id, user_id, provider, issuer, subject, email_snapshot, email_verified_snapshot, identity_status, created_at, updated_at
)
SELECT
  gen_random_uuid(),
  id,
  'authentik',
  'http://localhost:9000/application/o/xierf-dashboard/',
  '<authentik-user-sub>',
  email,
  true,
  'ACTIVE',
  NOW(),
  NOW()
FROM admin_users
WHERE email = 'admin@ijfma.org';
```

Test login end-to-end at `http://localhost:3001/login` using **Sign in with authentik SSO (Email OTP MFA)**, verify `auth.oidc_login_success` in Audit Logs, and only then set `LEGACY_LOGIN_ENABLED=false`.

---

## 6. Recovery, Break-Glass & Rollback

- **Password recovery:** Use authentik's built-in recovery flow (sent via SMTP).
- **Lost mailbox / Email OTP reset:** Require out-of-band identity verification + Super Admin approval, reset the user's email authenticator in authentik Admin, verify the new mailbox, revoke active sessions, and log the event.
- **Break-glass / Rollback:** Set `LEGACY_LOGIN_ENABLED=true` (and clear `AUTHENTIK_DISCOVERY_URL` if needed) on the API server to restore legacy password + TOTP login without losing any data.
- **Backups:** Back up both `ijfma-postgres` and `authentik_pgdata` separately, and vault `AUTHENTIK_SECRET_KEY`.
