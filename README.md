# International Journal of Frontier Models and Agents (IJFMA)

Complete scholarly journal publishing platform consisting of three independently deployable applications in a single development monorepo:

| Application | Path | Default Port | Description |
| :--- | :--- | :--- | :--- |
| **Public Journal Website** | `apps/website` | `3000` | Public, zero-authentication Next.js academic journal website |
| **Management Dashboard** | `apps/admin` | `3001` | Private, login-protected Next.js administrative console |
| **Shared Backend API** | `apps/api` | `4000` | NestJS REST API, Prisma ORM, PostgreSQL, RBAC, audit logging, file storage |

Shared workspace packages:
- `packages/shared-types`: Domain types, enums, RBAC permission constants, scope/article categories, citation generator (APA, IEEE, Vancouver, BibTeX).
- `packages/validation`: Shared Zod schemas for forms and API payloads.
- `packages/shared-config`: Shared security header builders for both Next.js apps.

## Quick Start (Local Development)

### 1. Prerequisites
- Node.js `>= 20.0.0` (tested with Node 24)
- npm `>= 10`
- PostgreSQL 15+ (or Docker with `docker compose up -d postgres`)

### 2. Install & Generate Prisma Client
```bash
npm install
npm run prisma:generate
```

### 3. Configure Environment Files
Copy each example file and supply real local values:
```bash
cp apps/api/.env.example apps/api/.env
cp apps/website/.env.example apps/website/.env.local
cp apps/admin/.env.example apps/admin/.env.local
```
Ensure `REVALIDATE_SECRET` matches between `apps/api/.env` and `apps/website/.env.local`.

### 4. Start Database, Migrate, and Seed
```bash
docker compose up -d postgres
npm run prisma:migrate -- --name init
npm run prisma:seed
```
> **Note:** `prisma:seed` seeds ONLY system roles, permissions, default journal settings, and editable policy templates. It does **not** seed fake articles, published issues, editorial members, ISSNs, or DOIs.

### 5. Provision First Super Administrator
```bash
npm run admin:provision
```
Follow the interactive prompts (or supply `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_PASSWORD` temporarily in your shell environment). No default credentials are hardcoded in source code.

### 6. Run All Three Applications
```bash
# Terminal 1 — Shared Backend API (http://localhost:4000/api)
npm run dev:api

# Terminal 2 — Public Journal Website (http://localhost:3000)
npm run dev:website

# Terminal 3 — Management Dashboard (http://localhost:3001)
npm run dev:admin
```

## Build & Verify
```bash
npm run build:packages
npm run build:api
npm run build:website
npm run build:admin
npm run test
```

## Documentation Index
- [ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)
- [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md)
- [SECURITY.md](docs/SECURITY.md)
- [DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md)
- [ADMIN_USER_GUIDE.md](docs/ADMIN_USER_GUIDE.md)
- [JOURNAL_CONTENT_GUIDE.md](docs/JOURNAL_CONTENT_GUIDE.md)
- [BACKUP_AND_RECOVERY.md](docs/BACKUP_AND_RECOVERY.md)
