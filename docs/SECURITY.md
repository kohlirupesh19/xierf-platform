# Security Guide & Assessment Checklist

## Implemented Controls (OWASP Top 10 / ASVS Aligned)

- **Authentication:** Argon2id password hashing (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 4`), opaque 256-bit DB-backed sessions hashed with SHA-256, `HttpOnly` + `SameSite=Lax` + `Secure` (production) cookies, progressive lockout after 5 failed attempts (15 min), session revocation on logout/password reset/deactivation, optional TOTP 2FA encrypted at rest with AES-256-GCM.
- **Authorization (RBAC):** Server-side global `SessionAuthGuard`, `CsrfGuard`, and `PermissionsGuard` enforce least-privilege access on every admin endpoint regardless of frontend state.
- **CSRF Protection:** Per-session CSRF token required via `X-CSRF-Token` header on all mutating authenticated requests, verified with `crypto.timingSafeEqual`.
- **XSS & HTML Sanitization:** CMS HTML is sanitized server-side (`sanitize-html`) on write and sanitized again (`isomorphic-dompurify` / `dompurify`) on render/preview.
- **SQL Injection:** Parameterized queries via Prisma ORM only.
- **File Upload Security:** Magic-byte verification (`%PDF-`, PNG, JPEG, WebP signatures), 25 MB limit, server-generated UUID storage keys, path-traversal guard, separate `PUBLIC`/`PRIVATE` prefixes, `X-Content-Type-Options: nosniff`.
- **CORS & Headers:** Exact-origin allowlist (never `*` with credentials), Helmet on API, CSP + `X-Frame-Options: DENY` + `Referrer-Policy` + `Permissions-Policy` + `COOP` + HSTS (production) on both Next.js apps, `X-Robots-Tag: noindex, nofollow` on admin dashboard.
- **Rate Limiting:** Global throttler (120 req/min) plus tighter limits on `/auth/login` (10/min), `/auth/forgot-password` (5/min), and `/auth/reset-password` (5/min).
- **Audit Logging:** All auth events, publishing actions, settings changes, PDF replacements, and deletions recorded with sensitive keys redacted.

## Pre-Production Security Checklist & Residual Operational Items
- [ ] Enforce HTTPS / TLS 1.2+ (prefer TLS 1.3) at your reverse proxy / host.
- [ ] Set a strong 64-hex-char `ENCRYPTION_KEY`, `REVALIDATE_SECRET`, and DB password in secret storage.
- [ ] Set `NODE_ENV=production`, `COOKIE_SECURE=true`, and exact HTTPS origins in `CORS_ALLOWED_ORIGINS`.
- [ ] Switch `STORAGE_PROVIDER=s3` with encrypted S3/R2 buckets in multi-instance deployments.
- [ ] Configure `SMTP_*` credentials for password reset email delivery.
- [ ] Add automated malware scanning (e.g., ClamAV / cloud bucket scanning) on uploaded files if required by institutional policy.
- [ ] Tighten Next.js CSP to nonce-based `script-src` when deploying behind middleware if strict inline-script blocking is mandated.
- [ ] Enable automated dependency scanning (`npm audit`, Dependabot) and encrypted PostgreSQL backups.
- [ ] Note on Cross-Domain Cookies: If `admin.yourdomain.com` and `api.yourdomain.com` are different subdomains, verify `SameSite=Lax` works (same eTLD+1) or proxy `/api` through the admin domain to enable `__Host-` prefixed cookies.
