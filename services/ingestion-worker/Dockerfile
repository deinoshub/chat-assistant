# Dockerfile — ingestion-worker
# Multi-stage build (deps → builder → runner), non-root, tini PID 1.

FROM node:20.19-bookworm-slim AS deps
WORKDIR /repo

RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/contracts/package.json ./packages/contracts/
COPY services/chat-api/package.json ./services/chat-api/
COPY services/retrieval-service/package.json ./services/retrieval-service/
COPY services/ingestion-worker/package.json ./services/ingestion-worker/

RUN pnpm install --frozen-lockfile

FROM deps AS builder
WORKDIR /repo

COPY tsconfig.base.json ./
COPY packages/contracts/ ./packages/contracts/
COPY services/ingestion-worker/ ./services/ingestion-worker/

RUN pnpm --filter @chat-assistant/contracts build
RUN pnpm --filter @chat-assistant/ingestion-worker build

RUN pnpm deploy --filter @chat-assistant/ingestion-worker --prod /app

FROM node:20.19-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates tini \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd -r app && useradd -r -g app -d /app -s /sbin/nologin app

COPY --from=builder --chown=app:app /app /app

USER app
EXPOSE 3002

# Shared uploads volume (read-only mount in production).
VOLUME ["/uploads"]

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]
