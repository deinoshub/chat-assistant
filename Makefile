# Makefile — chat-assistant dev commands.
# Convenience wrappers around docker compose / pnpm.

# Load .env into the make environment (so we can reference $(VAR) in recipes).
ifneq (,$(wildcard .env))
include .env
export
endif

.PHONY: help up down logs ps restart migrate migrate-down sql-validate \
        nats-shell redis-cli psql shell lint typecheck test format

help:  ## Show this help.
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

# ---------------------------------------------------------------------------
# Docker Compose
# ---------------------------------------------------------------------------

up:  ## Start infra (postgres + redis + nats + caddy + prometheus).
	docker compose up -d postgres redis nats caddy prometheus

down:  ## Stop everything (keeps volumes).
	docker compose down

logs:  ## Tail logs (all services, follow).
	docker compose logs -f

ps:  ## List running services.
	docker compose ps

restart:  ## Restart all infra.
	docker compose restart postgres redis nats caddy prometheus

# ---------------------------------------------------------------------------
# Migrations
# ---------------------------------------------------------------------------

migrate:  ## Apply pending migrations.
	docker compose run --rm migrator

migrate-down:  ## Roll back last migration.
	docker compose run --rm migrator \
		-path=/migrations \
		-database=postgres://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@postgres:5432/$(POSTGRES_DB)?sslmode=disable \
		down 1

sql-validate:  ## Validate migration SQL files (offline, uses libpg_query).
	pnpm exec node scripts/validate-sql.mjs

# ---------------------------------------------------------------------------
# Database / broker shells
# ---------------------------------------------------------------------------

psql:  ## Open psql shell to postgres.
	docker compose exec postgres \
		psql -U $(POSTGRES_USER) -d $(POSTGRES_DB)

nats-shell:  ## Open NATS CLI shell (subjects, streams, consumers).
	docker compose exec nats nats --server=nats://localhost:4222 sub '>'

redis-cli:  ## Open redis-cli shell.
	docker compose exec redis redis-cli

shell:  ## Open bash shell on the app side (after services exist in Chunk 3+).
	docker compose run --rm --entrypoint=sh chat-api

# ---------------------------------------------------------------------------
# Workspace-wide
# ---------------------------------------------------------------------------

lint:  ## Lint all packages.
	pnpm -r lint

typecheck:  ## TypeScript type-check all packages.
	pnpm -r typecheck

test:  ## Run all tests.
	pnpm -r test

format:  ## Format all files with Prettier.
	pnpm exec prettier --write "**/*.{ts,tsx,js,jsx,json,md,yml,yaml}"
