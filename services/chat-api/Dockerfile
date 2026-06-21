# Dockerfile — chat-api service
#
# Multi-stage build:
#   1. deps      — install all workspace deps
#   2. builder   — compile TS to dist/
#   3. runner    — minimal runtime image with prod deps only
#
# The runner stage re-installs production-only deps to keep the image small.

# ---- 1. deps (full workspace) ----
FROM node:20.19-bookworm-slim AS deps
WORKDIR /repo

# Install build deps for bcrypt native module
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Enable corepack-managed pnpm
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

# Copy workspace manifests first for better layer caching
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/contracts/package.json ./packages/contracts/
COPY services/chat-api/package.json ./services/chat-api/

RUN pnpm install --frozen-lockfile

# ---- 2. builder ----
FROM deps AS builder
WORKDIR /repo

# Copy source
COPY tsconfig.base.json ./
COPY packages/contracts/ ./packages/contracts/
COPY services/chat-api/ ./services/chat-api/

# Build contracts first (chat-api depends on it)
RUN pnpm --filter @chat-assistant/contracts build

# Build chat-api
RUN pnpm --filter @chat-assistant/chat-api build

# Prune to production deps only
RUN pnpm deploy --filter @chat-assistant/chat-api --prod /app

# ---- 3. runner ----
FROM node:20.19-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates tini \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd -r app && useradd -r -g app -d /app -s /sbin/nologin app

# Copy built app + production node_modules from pnpm deploy
COPY --from=builder --chown=app:app /app /app

USER app
EXPOSE 3000

# tini for proper signal handling (PID 1, SIGTERM propagation)
ENTRYPOINT ["/usr/bin/tini", "--"]

CMD ["node", "dist/main.js"]
