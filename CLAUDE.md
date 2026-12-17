# CLAUDE.md

Liftlog – offline-first workout tracker PWA. Read `SPEC.md` before starting any task – it is the source of truth for scope, data model and design decisions.

## Stack

TypeScript monorepo (pnpm workspaces): React + Vite PWA (`apps/web`), Hono API (`apps/api`), Drizzle + Postgres (`packages/db`), shared Zod schemas (`packages/shared`). Tests: Vitest + Playwright. Hosting: Render (`render.yaml`), DB on Neon. MCP server for Claude at `/api/mcp` (`apps/api/src/mcp/`), OAuth via Better Auth.

## Commands

```
pnpm install
pnpm dev              # web + api
pnpm typecheck
pnpm lint
pnpm test             # vitest
pnpm test:e2e         # playwright
pnpm db:generate      # drizzle-kit generate
pnpm db:migrate
pnpm db:seed          # import free-exercise-db
```

## Definition of done

A task is only done when `pnpm typecheck`, `pnpm lint` and `pnpm test` all pass. New features need tests; user-facing flows need a Playwright test.

## Conventions

- All request/response shapes are Zod schemas in `packages/shared`; never duplicate types between web and api
- IDs are UUIDs generated on the client
- Every user-owned table has `user_id`, `created_at`, `updated_at`, `deleted_at`; deletes are soft
- Schema changes only via Drizzle migrations – never edit the DB by hand
- Use the `postgres` (postgres.js) driver; do not use `@neondatabase/serverless` or other Neon-specific APIs
- UI writes go to Dexie first; the API is only reached through the sync layer
- Weights are stored in kg
- Keep dependencies few; ask before adding a large library

## Hard rules (cost and portability)

- No WebSockets, no polling, no server-sent events
- Sync is incremental (`since` timestamp); never fetch full history on load
- Exercise images load from jsDelivr, never from our own hosting
- Service worker precaches the app shell only; images use runtime caching
- Never commit secrets; use `.env` (gitignored) and Render env vars

## Workflow

- Work on one MVP feature at a time, in the order listed in `SPEC.md`
- Keep commits small with clear messages
- If the spec is ambiguous, ask instead of guessing
