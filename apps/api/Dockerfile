# syntax=docker/dockerfile:1
# Bun API image. Build context is the repo root (needs the workspace root +
# @inspec/schema). Bun runs the TypeScript directly — no compile step — and the
# server applies pending migrations on boot before listening (see src/index.ts).
FROM oven/bun:1 AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Install deps first so this layer caches unless a manifest changes.
COPY package.json bunfig.toml ./
COPY bun.loc[k] ./
COPY packages/schema/package.json packages/schema/
COPY apps/api/package.json apps/api/
RUN bun install

# Source (workspace symlinks in node_modules resolve to these dirs).
COPY tsconfig.base.json ./
COPY packages/schema packages/schema
COPY apps/api apps/api

EXPOSE 3000
CMD ["bun", "apps/api/src/index.ts"]
