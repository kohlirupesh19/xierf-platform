# API Documentation

Base prefix: `/api`

## Health
- `GET /api/health` — Returns `{ status, database, timestamp }`.

## Public Endpoints (No Authentication — Published Records Only)
- `GET /api/public/journal` — Public journal settings & Google Forms URL.
- `GET /api/public/issues/current` — Latest published non-special issue with ordered articles.
- `GET /api/public/issues?year=&volume=&issue=&special=&q=&page=&limit=` — Paginated published archive.
- `GET /api/public/issues/:slug` — Single published issue detail & table of contents.
- `GET /api/public/articles?page=&limit=&category=&type=&year=` — Paginated published articles.
- `GET /api/public/articles/:slug` — Full article detail, citations (APA/IEEE/Vancouver/BibTeX), references, supplementary files, related articles.
- `GET /api/public/search?q=&field=&year=&type=&category=&volume=&issue=&sort=&page=&limit=` — Global search (`all`, `title`, `author`, `keyword`, `doi`) with dynamic facet counts/options (`years`, `volumes`, `types`, `categories`).
- `GET /api/public/preview?token=` — Verifies short-lived HMAC preview token (`15 min` TTL) and returns draft issue/article data with `no-store` and `noindex`.
- `GET /api/public/editorial-board` — Active editorial board members sorted by role & display order.
- `GET /api/public/pages?category=` — List published CMS pages.
- `GET /api/public/pages/:slug` — Single published CMS/policy page.
- `GET /api/public/announcements?limit=` — Currently active announcements inside date window.
- `GET /api/public/media/:id?download=1` — Streams `PUBLIC`, non-deleted files with `nosniff` and safe disposition.
- `GET /api/public/sitemap-data` — Slugs and timestamps for XML sitemap generation.
- `GET /api/public/rss-data` — Latest 25 published articles for RSS 2.0 feed.

## Authentication Endpoints
- `POST /api/auth/login` — Rate-limited (10/min). Verifies Argon2id password + optional TOTP code. Sets HttpOnly session cookie, returns `csrfToken`.
- `POST /api/auth/logout` — Revokes DB session, clears cookie, sends `Clear-Site-Data`.
- `GET /api/auth/me` — Returns authenticated admin context and active CSRF token.
- `POST /api/auth/forgot-password` — Rate-limited (5/min). Neutral response; emails 30-min reset link if SMTP is configured.
- `POST /api/auth/reset-password` — Validates single-use token, updates Argon2id hash, revokes all sessions.
- `POST /api/auth/change-password` — Requires current password; revokes other sessions.
- `POST /api/auth/totp/setup`, `POST /api/auth/totp/enable`, `POST /api/auth/totp/disable` — Optional TOTP 2FA management.

## Administrative Endpoints (Require Valid Session Cookie + Permission + `X-CSRF-Token` on Mutations)
- `GET /api/admin/dashboard/overview` — Live database metrics and recent records.
- `GET/POST/PATCH /api/admin/users`, `GET /api/admin/users/roles` — Super Admin user/RBAC management.
- `GET/POST/PATCH/DELETE /api/admin/volumes`, `POST /api/admin/volumes/:id/archive`
- `GET/POST/PATCH/DELETE /api/admin/issues`, `POST /api/admin/issues/:id/duplicate`, `POST /api/admin/issues/:id/articles`, `DELETE /api/admin/issues/:id/articles/:articleId`, `PATCH /api/admin/issues/:id/articles/reorder`, `GET /api/admin/issues/:id/validate`, `GET /api/admin/issues/:id/preview`, `POST /api/admin/issues/:id/publish`, `POST /api/admin/issues/:id/unpublish`, `POST /api/admin/issues/:id/archive` *(note: `DELETE /api/admin/issues/:id` requires `issues.publish`, rejects `PUBLISHED` issues with `409 Conflict`, detaches linked articles so no papers are deleted, and logs `issue.deleted`)*
- `GET/POST/PATCH /api/admin/articles`, `POST /api/admin/articles/:id/publish`, `POST /api/admin/articles/:id/unpublish`, `POST /api/admin/articles/:id/archive`
- `GET/POST/PATCH/DELETE /api/admin/editorial-board`, `PATCH /api/admin/editorial-board/reorder`
- `GET/POST/PATCH/DELETE /api/admin/pages`
- `GET/POST/PATCH/DELETE /api/admin/announcements`
- `GET/PATCH /api/admin/settings`
- `GET /api/admin/media`, `POST /api/admin/media/upload`, `GET /api/admin/media/:id/download`, `DELETE /api/admin/media/:id`
- `GET /api/admin/audit-logs?action=&resourceType=&actorEmail=&outcome=&page=&limit=`
- `GET /api/admin/sync/status`, `POST /api/admin/sync/revalidate`, `POST /api/admin/sync/retry/:eventId` — Sync health monitoring and manual webhook reconciliation.
- `POST /api/admin/preview-token` — Issues a 15-minute HMAC-signed draft preview token for `issue` or `article`.
