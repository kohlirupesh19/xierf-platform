# Architecture Overview

## Independent Deployment Topology

```text
   Public Readers                         Authorized Editors / Admins
         |                                             |
         v                                             v
+--------------------+                       +--------------------+
|   apps/website     |                       |     apps/admin     |
| Next.js (App Rtr)  |                       | Next.js (App Rtr)  |
| journal.domain.com |                       |  admin.domain.com  |
|  NO authentication |                       | Mandatory Login +  |
+---------+----------+                       | CSRF + RBAC        |
          |                                  +---------+----------+
          | GET /api/public/*                          | /api/auth/* & /api/admin/*
          | POST /api/revalidate <-------------+       | (HttpOnly cookie + X-CSRF-Token)
          |                                    |       v
          +----------------------------------->+--------------------+
                                               |      apps/api      |
                                               |   NestJS REST API  |
                                               |   api.domain.com   |
                                               +---+------------+---+
                                                   |            |
                                       +-----------+            +-----------+
                                       v                                    v
                              +-----------------+                  +-----------------+
                              |   PostgreSQL    |                  | Local Disk / S3 |
                              |   (Prisma ORM)  |                  |  Object Storage |
                              +-----------------+                  +-----------------+
```

## Key Architectural Decisions

1. **Strict Separation of Concerns:** Neither frontend connects directly to PostgreSQL or object storage. Every read and write flows through `apps/api`.
2. **Zero Auth Surface on Public Site:** `apps/website` contains no login routes, registration pages, user cookies, or admin endpoints.
3. **Single Source of Truth & On-Demand Revalidation:** Whenever an editor publishes/unpublishes an issue or updates settings, pages, announcements, or editorial board profiles, `apps/api` persists the change transactionally in PostgreSQL and sends an authenticated POST request (`x-revalidate-secret`) to `apps/website/api/revalidate`, immediately refreshing Next.js caches, sitemap, and RSS.
4. **External Manuscript Submission (Google Forms):** Submissions are directed to an administrator-configurable Google Form URL stored in `journal_settings.google_form_url`. No unprotected custom file-intake form exists on the public site.
5. **Pluggable Object Storage:** `StorageService` supports both safe local disk storage (dev/single-host) and S3-compatible object storage (AWS S3, MinIO, Cloudflare R2) with magic-byte validation and UUID storage keys.
