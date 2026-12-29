# Production Dockerfile for @ijfma/api (build from repository root)
# Usage: docker build -f apps/api/Dockerfile -t xierf-api:latest .

FROM node:22-alpine AS base
# Prisma's engines need OpenSSL, which Alpine images do not include.
RUN apk add --no-cache openssl
# Keep in step with "packageManager" in package.json.
RUN npm install --global pnpm@12.31.0
WORKDIR /app

# Manifests only, so dependency layers are rebuilt only when dependencies change.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/validation/package.json ./packages/validation/
COPY apps/api/package.json ./apps/api/
COPY prisma/schema.prisma ./prisma/

FROM manifests AS builder
RUN pnpm install --frozen-lockfile --filter ijfma-monorepo --filter "@ijfma/api..."
RUN pnpm run prisma:generate
COPY packages/shared-types ./packages/shared-types
COPY packages/validation ./packages/validation
COPY apps/api ./apps/api
RUN pnpm run build:packages && pnpm run build:api

# Runtime dependencies only. The Prisma CLI is one of them because the container applies migrations on start.
FROM manifests AS runtime-deps
RUN pnpm install --frozen-lockfile --prod --filter ijfma-monorepo --filter "@ijfma/api..." \
  && pnpm --filter @ijfma/api exec prisma generate --schema=/app/prisma/schema.prisma

FROM node:22-alpine AS runner
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S xierf && adduser -S xierf -G xierf

COPY --from=runtime-deps /app ./
COPY --from=builder /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=builder /app/packages/validation/dist ./packages/validation/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY prisma ./prisma

# The app may write uploads, but not its own code.
RUN mkdir -p /app/apps/api/storage && chown -R xierf:xierf /app/apps/api/storage
USER xierf

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health >/dev/null 2>&1 || exit 1

WORKDIR /app/apps/api
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy --schema=/app/prisma/schema.prisma && exec node dist/main.js"]
