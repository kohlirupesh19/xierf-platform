# Database Schema Reference

Managed with **Prisma ORM** targeting **PostgreSQL** (`prisma/schema.prisma`).

## Tables (22 normalized models)

| Group | Table | Purpose |
| :--- | :--- | :--- |
| **Auth & RBAC** | `admin_users` | Administrator accounts, Argon2id hashes, lockout state, encrypted TOTP secret |
| | `roles` | System roles (`SUPER_ADMIN`, `MANAGING_EDITOR`, `EDITOR`, `CONTENT_ADMIN`) |
| | `permissions` | Fine-grained capability codes (`issues.publish`, `articles.manage`, etc.) |
| | `role_permissions` | Role-to-permission join table |
| | `user_roles` | Admin-to-role join table |
| | `sessions` | Opaque DB sessions (`token_hash` SHA-256), per-session `csrf_token`, expiry & revocation |
| | `password_reset_tokens` | Single-use hashed reset tokens with 30-min expiration |
| **Publishing** | `volumes` | Unique `(volume_number, publication_year)` |
| | `issues` | Unique `(volume_id, issue_number)` and unique `slug`, publication timestamps |
| | `articles` | Full scholarly metadata, editorial vs publication status, unique `slug` and `doi` |
| | `issue_articles` | Ordered many-to-many join between issues and articles |
| | `authors` | Normalized author records |
| | `article_authors` | Ordered author list with affiliation snapshot and `is_corresponding` flag |
| | `article_files` | Versioned article PDFs, supplementary files, and thumbnails |
| | `article_references` | Ordered reference entries with optional DOI and URL |
| | `article_metadata_history` | Immutable audit history for edits and PDF replacements on published articles |
| **CMS & People** | `editorial_board_members` | Active/inactive editorial profiles ordered by role and `display_order` |
| | `journal_pages` | Sanitized HTML policy and informational pages |
| | `announcements` | Priority-sorted notices with optional start/expiration window |
| | `journal_settings` | Singleton (`id = "default"`) holding branding, contacts, Google Form URL, APC, license, SEO |
| **Storage & Audit** | `media_files` | File metadata, visibility (`PUBLIC`/`PRIVATE`), SHA-256 checksum, soft delete |
| | `audit_logs` | Redacted immutable security & editorial event log |

## Migrations & Seeding
- Create migration: `npm run prisma:migrate -- --name <name>`
- Production deploy: `npm run prisma:deploy`
- Seed roles/settings/policies: `npm run prisma:seed`
