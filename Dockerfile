# syntax=docker/dockerfile:1
# Single image: the server serves the built SPA and the API (DESIGN.md §7.1, §13).

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /app

# Build the web app with all dependencies.
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @beer/web build

# Production dependencies of the server (and the shared package) only.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --prod --filter "@beer/server..."

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    TRUST_PROXY=true \
    DATABASE_PATH=/data/beer-tasting.db \
    BACKUP_DIR=/data/backups \
    IMAGE_CACHE_DIR=/data/images \
    MIGRATIONS_PATH=/app/apps/server/drizzle \
    WEB_DIST_PATH=/app/apps/web/dist
WORKDIR /app
# Sources first; the server runs its TypeScript directly (no build step, DESIGN.md §7.1.1).
COPY package.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/shared/src packages/shared/src
COPY apps/server/package.json apps/server/
COPY apps/server/src apps/server/src
COPY apps/server/drizzle apps/server/drizzle
COPY --from=deps /app/node_modules node_modules
COPY --from=deps /app/packages/shared/node_modules packages/shared/node_modules
COPY --from=deps /app/apps/server/node_modules apps/server/node_modules
COPY --from=build /app/apps/web/dist apps/web/dist
# Runs as root: Fly volumes are mounted root-owned at /data.
EXPOSE 8080
WORKDIR /app/apps/server
CMD ["node", "src/index.ts"]
