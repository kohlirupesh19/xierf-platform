# Dashboard-to-Website Field Mapping & Synchronization Guide

## Architecture Summary
- **Admin Dashboard (`apps/admin`)** manages structured data via authenticated API routes (`/api/auth/*`, `/api/admin/*`).
- **Shared Backend (`apps/api`)** validates input with Zod, persists state in PostgreSQL via Prisma transactions, enforces RBAC and CSRF, and delivers revalidation events with retry/audit logging.
- **Public Journal Website (`apps/website`)** reads only published records from `/api/public/*` and presents them using the Scholarly Editorial design system. Neither frontend connects directly to PostgreSQL.

## Content-to-Design Field Mapping

| Dashboard Module / Field | Backend Source | Public Website Destination & Component |
| :--- | :--- | :--- |
| **Journal Settings** (`journalName`, `journalAbbreviation`, `tagline`, `logo`, `issnOnline`, `googleFormUrl`, `footerDescription`, `socialLinks`) | `GET /api/public/journal` | `JournalHeader` (utility strip, masthead, Submit Manuscript CTA), `JournalFooter`, Homepage Hero & Information Strip, `/journal-information`, `/submission`, `/contact`, `/apc` |
| **Editorial Board** (`fullName`, `role`, `academicDesignation`, `department`, `institution`, `country`, `biography`, `researchInterests`, `orcidUrl`, `institutionalProfileUrl`, `publicEmail`, `photo`) | `GET /api/public/editorial-board` | Homepage Editorial Preview (top 4 active members) & `/editorial-team` (grouped by role in administrator `displayOrder`) |
| **Volumes & Issues** (`volumeNumber`, `publicationYear`, `issueNumber`, `title`, `slug`, `publicationDate`, `description`, `editorialNote`, `coverImage`, `issueDoi`, `isSpecialIssue`) | `GET /api/public/issues/current`, `GET /api/public/issues`, `GET /api/public/issues/:slug` | Homepage Current Issue Showcase (`IssueCover`), `/current-issue` (`IssueDetailView`), `/archives` (grouped by year), `/special-issues`, `/issue/[slug]` |
| **Articles** (`title`, `slug`, `articleType`, `abstract`, `keywords`, `subjectCategory`, `authors`, `publicationDate`, `receivedDate`, `revisedDate`, `acceptedDate`, `pageRange`, `articleNumber`, `doi`, `license`, `copyrightStatement`, declarations, `references`, `mainPdf`, `supplementaryFiles`) | `GET /api/public/articles`, `GET /api/public/articles/:slug`, `GET /api/public/search` | Homepage Latest Research (`ArticleListItem`), `/articles`, `/search` (`JournalSearch`), `/article/[slug]` (`ArticleDetailView` + `CitationExporter` + `ArticleActionBar`), `/rss.xml`, `/sitemap.xml` |
| **Announcements** (`type`, `title`, `description`, `linkUrl`, `startsAt`, `expiresAt`, `priority`) | `GET /api/public/announcements` | Homepage Announcements panel (automatically filtered to `isPublished=true` within `startsAt`–`expiresAt`) |
| **Pages & Policies** (`slug`, `title`, `category`, `summary`, `contentHtml`, `seoTitle`, `seoDescription`, `displayOrder`) | `GET /api/public/pages`, `GET /api/public/pages/:slug` | Dynamic navigation (`JournalHeader`, `JournalFooter`, `PolicyLayout` sidebar), `/about`, `/author-guidelines`, `/manuscript-preparation`, `/policies/[slug]` |

## Synchronization & Cache Invalidation

When any published resource changes, `RevalidationService` (`apps/api/src/revalidation/revalidation.module.ts`):
1. Assigns a unique `eventId` (UUID) and semantic `eventType` (e.g., `issue.published`, `issue.unpublished`, `article.updated`, `article.pdf.updated`, `journal.settings.updated`).
2. Sends an authenticated `POST` request (`x-revalidate-secret`, `x-event-id`) to `WEBSITE_REVALIDATE_URL` with up to 3 attempts and exponential backoff (0ms, 300ms, 1000ms).
3. Records `sync.revalidation_succeeded` or `sync.revalidation_failed` in `audit_logs` and retains the last 50 events in memory.
4. `apps/website/src/app/api/revalidate/route.ts` calls `revalidatePath('/', 'layout')`, per-route `revalidatePath(...)`, and `revalidateTag(...)` for `issues`, `articles`, `journal-settings`, `pages`, `editorial`, and `announcements`.

### Monitoring & Manual Reconciliation
- `GET /api/admin/sync/status` — Inspect webhook configuration status, `lastSuccessAt`, `failedCount`, and recent sync events.
- `POST /api/admin/sync/revalidate` — Trigger a full sitewide revalidation.
- `POST /api/admin/sync/retry/:eventId` — Retry a specific failed event.

## Authorized Draft Preview
- `POST /api/admin/preview-token` generates an HMAC-SHA256 signed token valid for **15 minutes** (`kind: 'issue' | 'article'`, `id`).
- `GET /api/public/preview?token=...` validates the signature and expiration with `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`.
- `/preview/issue?token=...` and `/preview/article?token=...` on the public website render the draft using the exact `IssueDetailView` and `ArticleDetailView` components without exposing drafts to public routes, search, or sitemaps.
