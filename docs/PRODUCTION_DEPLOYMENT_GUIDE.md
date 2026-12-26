# XIERF Production Deployment Guide (Independent Services)

This monorepo is structured so **every application deploys independently** while sharing one PostgreSQL database, one NestJS API, and first-party internal authentication with Hostinger SMTP Email OTP verification.

---

## 1. Production Architecture & DNS Records

| Service | Directory | Domain (Example) | Recommended Hosting |
|---|---|---|---|
| **Public Website** | `apps/website` | `xierf.org` / `www.xierf.org` | **Vercel** |
| **Management Dashboard** | `apps/admin` | `admin.xierf.org` | **Vercel** |
| **Backend API + App DB** | `apps/api` + `prisma/` | `api.xierf.org` | **Render / Railway / VPS (Docker)** + Managed Postgres |

Create these DNS records before deploying:
- `A` / `CNAME` `xierf.org` → Vercel
- `CNAME` `admin.xierf.org` → Vercel
- `A` / `CNAME` `api.xierf.org` → your API host (or VPS IP)
- Verify Hostinger **SPF**, **DKIM**, and **DMARC** TXT records for `xierf.org`.

---

## 2. Deploy Backend API (`api.xierf.org`) + App PostgreSQL

Build from the **repository root** using [apps/api/Dockerfile](file:///Users/rupesh/Documents/Journal%20Website/apps/api/Dockerfile):
```bash
docker build -f apps/api/Dockerfile -t xierf-api:latest .
```
The container automatically runs `prisma migrate deploy` before starting `node dist/main.js`, and its healthcheck probes `GET /api/health`.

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
COOKIE_SAMESITE=lax
ENCRYPTION_KEY=<openssl rand -hex 32>

STORAGE_PROVIDER=s3
S3_ENDPOINT=<r2-or-s3-endpoint>
S3_REGION=auto
S3_BUCKET=<bucket-name>
S3_ACCESS_KEY=<access-key>
S3_SECRET_KEY=<secret-key>

WEBSITE_REVALIDATE_URL=https://xierf.org/api/revalidate
REVALIDATE_SECRET=<same-48-char-secret-as-website>

SMTP_HOST=smtp.hostinger.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=info@xierf.org
SMTP_PASS=<real-smtp-password>
SMTP_FROM_NAME=XIERF Academic Publishing
SMTP_FROM_EMAIL=info@xierf.org
```
> **Important:** Because `admin.xierf.org` and `api.xierf.org` are different subdomains, `COOKIE_SECURE=true` and HTTPS are mandatory.

---

## 3. Deploy Public Website (`xierf.org`) on Vercel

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

## 4. Deploy Admin Dashboard (`admin.xierf.org`) on Vercel

1. Import the **same** repository into Vercel as Project 2: **`xierf-admin`**.
2. Set **Root Directory:** `apps/admin` (uses [apps/admin/vercel.json](file:///Users/rupesh/Documents/Journal%20Website/apps/admin/vercel.json)).
3. Add Environment Variables:
   ```env
   NEXT_PUBLIC_API_URL=https://api.xierf.org
   NEXT_PUBLIC_WEBSITE_URL=https://xierf.org
   ```
   *(Never add `DATABASE_URL`, `SMTP_PASS`, `ENCRYPTION_KEY`, or `REVALIDATE_SECRET` to `admin`!)*
4. Attach custom domain `admin.xierf.org` and deploy.

---

## 5. Post-Deploy Verification Checklist

1. Verify `https://api.xierf.org/api/health` returns `{"status":"ok","database":"connected"}`.
2. Sign in as a protected Super Administrator at **`https://admin.xierf.org/platform-admin/login`** via passwordless **Email OTP**.
3. Verify SMTP connectivity from **Security & Audit → Authentication & MFA**.
4. Rotate any secrets used during local development.
5. Schedule automated daily backups for PostgreSQL (`ijfma_db`) and store `ENCRYPTION_KEY` offline.
