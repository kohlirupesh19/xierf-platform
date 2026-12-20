# XIERF Production Deployment Guide (Independent Services)

This monorepo is structured so **every application deploys independently** while sharing one PostgreSQL database, one NestJS API, and one self-hosted authentik identity provider.

---

## 1. Production Architecture & DNS Records

| Service | Directory | Domain (Example) | Recommended Hosting |
|---|---|---|---|
| **Public Website** | `apps/website` | `xierf.org` / `www.xierf.org` | **Vercel** |
| **Management Dashboard** | `apps/admin` | `admin.xierf.org` | **Vercel** |
| **Backend API + App DB** | `apps/api` + `prisma/` | `api.xierf.org` | **Render / Railway / VPS (Docker)** + Managed Postgres |
| **authentik SSO + Email OTP** | `infra/authentik` | `auth.xierf.org` | **VPS (Docker Compose + Caddy TLS)** |

Create these DNS records before deploying:
- `A` / `CNAME` `xierf.org` → Vercel
- `CNAME` `admin.xierf.org` → Vercel
- `A` / `CNAME` `api.xierf.org` → your API host (or VPS IP)
- `A` `auth.xierf.org` → your VPS IP (ports `80` and `443` open for Let's Encrypt)
- Verify Hostinger **SPF**, **DKIM**, and **DMARC** TXT records for `xierf.org`.

---

## 2. Deploy Self-Hosted authentik (`auth.xierf.org`) on a VPS

1. Provision an Ubuntu 22.04/24.04 VPS (minimum 2 vCPU / 4 GB RAM) with Docker + Caddy installed.
2. Copy `infra/authentik/` to the server and create `.env` (`chmod 600`) with **brand-new production secrets** (never reuse local dev secrets):
   ```bash
   cp infra/authentik/.env.example infra/authentik/.env
   chmod 600 infra/authentik/.env
   ```
   Set:
   - `PG_PASS` = `openssl rand -hex 24`
   - `AUTHENTIK_SECRET_KEY` = `openssl rand -base64 48 | tr -d '\n'` *(back up offline!)*
   - `AUTHENTIK_BOOTSTRAP_EMAIL` = `info@xierf.org`
   - `AUTHENTIK_BOOTSTRAP_PASSWORD` = strong unique password
   - `AUTHENTIK_EMAIL__HOST=smtp.hostinger.com`, `PORT=587`, `USE_TLS=true`, `USE_SSL=false`, `USERNAME=info@xierf.org`, `PASSWORD=<real-smtp-pw>`, `FROM=XIERF Academic Publishing <info@xierf.org>`
3. Start authentik:
   ```bash
   docker compose -f infra/authentik/docker-compose.yml up -d
   ```
4. Configure Caddy using [infra/authentik/Caddyfile](file:///Users/rupesh/Documents/Journal%20Website/infra/authentik/Caddyfile) and reload Caddy (`sudo systemctl reload caddy`).
5. Verify:
   - `https://auth.xierf.org/-/health/ready/` → `200 OK`
   - `docker compose -f infra/authentik/docker-compose.yml exec authentik-worker ak test_email info@xierf.org`
6. In **https://auth.xierf.org/if/admin/**:
   - Create `xierf-email-otp-setup` (Email Authenticator Setup Stage) and `xierf-email-otp-validate` (`Email-based Authenticators` only, `Force the user to configure an authenticator`, `seconds=0`).
   - Bind `xierf-email-otp-validate` at order `25` in `default-authentication-flow` and remove the default TOTP stage at order `30`.
   - Create OAuth2/OIDC Provider (`XIERF Dashboard`, **Confidential**, strict Redirect URI: **`https://api.xierf.org/api/auth/oidc/callback`**) and Application (`slug: xierf-dashboard`).
   - Rotate any client secret previously shared in development/chat.

---

## 3. Deploy Backend API (`api.xierf.org`) + App PostgreSQL

Build from the **repository root** using [apps/api/Dockerfile](file:///Users/rupesh/Documents/Journal%20Website/apps/api/Dockerfile):
```bash
docker build -f apps/api/Dockerfile -t xierf-api:latest .
```
The container automatically runs `prisma migrate deploy` before starting `node dist/main.js`.

Set these **production** environment variables (never commit them):
```env
NODE_ENV=production
PORT=4000
HOST=0.0.0.0
DATABASE_URL=postgresql://<user>:<pass>@<host>:5432/ijfma_db?schema=public

CORS_ALLOWED_ORIGINS=https://xierf.org,https://www.xierf.org,https://admin.xierf.org
API_PUBLIC_URL=https://api.xierf.org
ADMIN_APP_URL=https://admin.xierf.org

SESSION_COOKIE_NAME=ijfma_session
SESSION_TTL_HOURS=12
COOKIE_SECURE=true
COOKIE_SAMESITE=none
ENCRYPTION_KEY=<openssl rand -hex 32>

STORAGE_PROVIDER=s3
S3_ENDPOINT=<r2-or-s3-endpoint>
S3_REGION=auto
S3_BUCKET=<bucket-name>
S3_ACCESS_KEY=<access-key>
S3_SECRET_KEY=<secret-key>

WEBSITE_REVALIDATE_URL=https://xierf.org/api/revalidate
REVALIDATE_SECRET=<same-48-char-secret-as-website>

AUTHENTIK_ISSUER_URL=https://auth.xierf.org/application/o/xierf-dashboard/
AUTHENTIK_DISCOVERY_URL=https://auth.xierf.org/application/o/xierf-dashboard/.well-known/openid-configuration
AUTHENTIK_CLIENT_ID=<prod-client-id>
AUTHENTIK_CLIENT_SECRET=<prod-client-secret>
AUTHENTIK_REDIRECT_URI=https://api.xierf.org/api/auth/oidc/callback
AUTHENTIK_POST_LOGOUT_REDIRECT_URI=https://admin.xierf.org/login
AUTHENTIK_SCOPES=openid profile email
AUTHENTIK_REQUIRE_MFA=true
LEGACY_LOGIN_ENABLED=true
```
> **Important:** Because `admin.xierf.org` and `api.xierf.org` are different subdomains, `COOKIE_SECURE=true` and HTTPS are mandatory. If using cross-site cookie fetches without a shared parent proxy, set `COOKIE_SAMESITE=none` (or keep `lax` when under the same eTLD+1 `*.xierf.org`, which is recommended).

---

## 4. Deploy Public Website (`xierf.org`) on Vercel

1. Import the repository into Vercel as Project 1: **`xierf-website`**.
2. Set **Root Directory:** `apps/website` (uses [apps/website/vercel.json](file:///Users/rupesh/Documents/Journal%20Website/apps/website/vercel.json)).
3. Add Environment Variables:
   ```env
   NEXT_PUBLIC_API_URL=https://api.xierf.org
   API_INTERNAL_URL=https://api.xierf.org
   NEXT_PUBLIC_SITE_URL=https://xierf.org
   REVALIDATE_SECRET=<same-secret-as-api>
   ```
4. Attach custom domains `xierf.org` and `www.xierf.org` and deploy.

---

## 5. Deploy Admin Dashboard (`admin.xierf.org`) on Vercel

1. Import the **same** repository into Vercel as Project 2: **`xierf-admin`**.
2. Set **Root Directory:** `apps/admin` (uses [apps/admin/vercel.json](file:///Users/rupesh/Documents/Journal%20Website/apps/admin/vercel.json)).
3. Add Environment Variables:
   ```env
   NEXT_PUBLIC_API_URL=https://api.xierf.org
   NEXT_PUBLIC_WEBSITE_URL=https://xierf.org
   ```
   *(Never add `AUTHENTIK_CLIENT_SECRET`, `DATABASE_URL`, or `REVALIDATE_SECRET` to `admin`!)*
4. Attach custom domain `admin.xierf.org` and deploy.

---

## 6. Post-Deploy Cutover Checklist

1. **Link production Super Admin** in `ijfma_db`:
   ```sql
   INSERT INTO external_identities (
     id, user_id, provider, issuer, subject, email_snapshot, email_verified_snapshot, identity_status, created_at, updated_at
   )
   SELECT gen_random_uuid(), id, 'authentik', 'https://auth.xierf.org/application/o/xierf-dashboard/', '<prod-akadmin-uid>', 'info@xierf.org', true, 'ACTIVE', NOW(), NOW()
   FROM admin_users WHERE email = 'admin@ijfma.org';
   ```
2. Sign in at **`https://admin.xierf.org/login`** → **Sign in with authentik SSO (Email OTP MFA)** and verify `auth.oidc_login_success` with `amr: ["pwd", "mfa"]` appears in **Audit Logs**.
3. Rotate the local dev secrets & the client secret previously used during setup.
4. Set **`LEGACY_LOGIN_ENABLED=false`** on `api.xierf.org` and restart the API.
5. Schedule automated daily backups for **both** PostgreSQL databases (`ijfma_db` and `authentik`) + offline storage of `AUTHENTIK_SECRET_KEY` and `ENCRYPTION_KEY`.
