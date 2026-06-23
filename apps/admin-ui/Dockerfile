# Dockerfile — admin-ui (React + Vite SPA)
#
# Multi-stage build:
#   1. deps     — install all workspace deps (incl. @chat-assistant/contracts)
#   2. builder  — `tsc -b && vite build` → dist/
#   3. runner   — nginx alpine serving the SPA
#
# Build args (optional — bake Vite env at build time):
#   VITE_CHAT_API_BASE_URL    (default suggestion in KeysPage — unused at runtime)
#   VITE_RETRIEVAL_BASE_URL   (used by HealthPage)
#   VITE_INGESTION_BASE_URL   (used by HealthPage)

# ---- 1. deps ----
FROM node:20.19.2-bookworm-slim AS deps
WORKDIR /repo

# pnpm via corepack (matches repo package.json packageManager pin)
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

# Workspace manifests first for better layer caching
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/admin-ui/package.json ./apps/admin-ui/

RUN pnpm install --frozen-lockfile

# ---- 2. builder ----
FROM deps AS builder
WORKDIR /repo

# Build-time env (consumed by Vite; only import.meta.env.VITE_* are inlined)
ARG VITE_CHAT_API_BASE_URL
ARG VITE_RETRIEVAL_BASE_URL
ARG VITE_INGESTION_BASE_URL
ENV VITE_CHAT_API_BASE_URL=${VITE_CHAT_API_BASE_URL} \
    VITE_RETRIEVAL_BASE_URL=${VITE_RETRIEVAL_BASE_URL} \
    VITE_INGESTION_BASE_URL=${VITE_INGESTION_BASE_URL}

# Copy sources
COPY tsconfig.base.json ./
COPY packages/contracts/ ./packages/contracts/
COPY apps/admin-ui/ ./apps/admin-ui/

# Build contracts first (admin-ui links it as a workspace dep)
RUN pnpm --filter @chat-assistant/contracts build

# Build admin-ui (tsc -b && vite build)
RUN pnpm --filter @chat-assistant/admin-ui build

# ---- 3. runner ----
FROM nginx:1.27-alpine AS runner

# SPA fallback config (deep links → /index.html)
COPY apps/admin-ui/nginx.conf /etc/nginx/conf.d/default.conf

# Static assets built in stage 2
COPY --from=builder /repo/apps/admin-ui/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
    CMD wget -qO- http://localhost:80/ >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
