# Production Dockerfile for @ijfma/api (build from repository root)
# Usage: docker build -f apps/api/Dockerfile -t xierf-api:latest .

FROM node:22-alpine AS builder
WORKDIR /app

# Copy workspace manifests
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/validation/package.json ./packages/validation/
COPY apps/api/package.json ./apps/api/

RUN npm ci --workspace=@ijfma/api --workspace=@ijfma/shared-types --workspace=@ijfma/validation --include-workspace-root=false

# Copy source & Prisma schema
COPY packages/shared-types ./packages/shared-types
COPY packages/validation ./packages/validation
COPY apps/api ./apps/api
COPY prisma ./prisma

RUN npx prisma generate
RUN npm run build -w @ijfma/shared-types \
  && npm run build -w @ijfma/validation \
  && npm run build -w @ijfma/api

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S xierf && adduser -S xierf -G xierf

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared-types/package.json ./packages/shared-types/
COPY --from=builder /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=builder /app/packages/validation/package.json ./packages/validation/
COPY --from=builder /app/packages/validation/dist ./packages/validation/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/prisma ./prisma

RUN mkdir -p /app/apps/api/storage && chown -R xierf:xierf /app
USER xierf

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/auth/oidc/status >/dev/null 2>&1 || exit 1

WORKDIR /app/apps/api
CMD ["sh", "-c", "npx prisma migrate deploy --schema=/app/prisma/schema.prisma && node dist/main.js"]
