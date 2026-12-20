# Deployment Guide

Deploy all three applications independently from the same monorepo.

## Recommended Domains
- Public Website: `https://journal.yourdomain.com`
- Management Dashboard: `https://admin.yourdomain.com`
- Shared Backend API: `https://api.yourdomain.com`

## 1. PostgreSQL + Backend API (`apps/api`)
**Host:** Render, Railway, AWS ECS/EC2, or VPS with Docker.
1. Provision managed PostgreSQL 16.
2. Build command:
   ```bash
   npm ci && npm run prisma:generate && npm run build:packages && npm run build:api
   ```
3. Release / Migration command:
   ```bash
   npm run prisma:deploy && npm run prisma:seed
   ```
4. Start command:
   ```bash
   npm run start -w @ijfma/api
   ```
5. Environment variables: copy all keys from `apps/api/.env.example`:
   - `NODE_ENV=production`
   - `COOKIE_SECURE=true`
   - `DATABASE_URL=<production postgres url>`
   - `CORS_ALLOWED_ORIGINS=https://journal.yourdomain.com,https://admin.yourdomain.com`
   - `API_PUBLIC_URL=https://api.yourdomain.com`
   - `ADMIN_APP_URL=https://admin.yourdomain.com`
   - `WEBSITE_REVALIDATE_URL=https://journal.yourdomain.com/api/revalidate`
   - `REVALIDATE_SECRET=<shared random secret>`
   - `ENCRYPTION_KEY=<openssl rand -hex 32>`
   - `STORAGE_PROVIDER=s3` + S3 bucket credentials (recommended for cloud hosts)
   - `SMTP_*` credentials for password resets
6. Run `npm run admin:provision` once via SSH / one-off job to create the initial Super Administrator.
7. Health check path: `/api/health`.

## 2. Public Journal Website (`apps/website`)
**Host:** Vercel (recommended) or Node server.
- Root directory: repository root (or monorepo workspace build).
- Build command: `npm run build:packages && npm run build:website`
- Output directory: `apps/website/.next`
- Environment variables:
  - `NEXT_PUBLIC_API_URL=https://api.yourdomain.com`
  - `API_INTERNAL_URL=https://api.yourdomain.com`
  - `NEXT_PUBLIC_SITE_URL=https://journal.yourdomain.com`
  - `REVALIDATE_SECRET=<same shared random secret as API>`

## 3. Management Dashboard (`apps/admin`)
**Host:** Vercel (separate project) or Node server.
- Build command: `npm run build:packages && npm run build:admin`
- Output directory: `apps/admin/.next`
- Environment variables:
  - `NEXT_PUBLIC_API_URL=https://api.yourdomain.com`
  - `NEXT_PUBLIC_WEBSITE_URL=https://journal.yourdomain.com`
- Ensure `admin.yourdomain.com` shares the same registrable domain as `api.yourdomain.com` so `SameSite=Lax; Secure; HttpOnly` cookies work cleanly across fetch requests.
