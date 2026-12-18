# CLAUDE.md

Liftlog – offline-first workout tracker PWA. Before starting any task, read the GitHub issue you are working on and `SPEC.md`.

## Sources of truth

- **GitHub issues** (`Tiilin/liftlog`) are the source of truth for *what to build*: features, bugs and chores. There is no backlog in the repo
- **`SPEC.md`** describes *how the app works and why*: architecture, data model, sync, hard rules and the behaviour of features already built. Update it in the same PR when you change how something works. Never add a to-do or ideas list to it
- **Capture deferred work as issues.** Whenever something comes up that should be built but isn't done right now (a follow-up, an idea, a bug you notice, a part you cut from scope, a TODO you would otherwise leave in code), create an issue right away with `gh api repos/Tiilin/liftlog/issues`: a clear title, context, acceptance criteria, and labels (`enhancement`/`bug`/`documentation`, `area:*`, `migration` if it needs a schema change, and `ready` or `needs-spec`). Link it from your PR or the related issue. Don't leave `TODO` comments in code; reference the issue instead
- Before creating an issue, search open issues to avoid duplicates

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
pnpm db:migrate       # apply migrations to $DATABASE_URL
pnpm db:seed          # import free-exercise-db
pnpm db:release       # migrate + seed if empty (what CI runs)
node scripts/check-migrations.mjs   # migration history sanity check
```

## Definition of done

A task is only done when `pnpm typecheck`, `pnpm lint` and `pnpm test` all pass and the PR's CI is green. New features need tests; user-facing flows need a Playwright test.

A PR that adds a major feature or visibly changes the UI also updates `README.md` in the same PR: describe the feature, and add or update its screenshots in `apps/web/screenshots/readme.spec.ts` (fake demo data only, never real users), then regenerate them with `pnpm --filter @liftlog/web screenshots` and commit the changed files in `docs/screenshots/`.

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

## Workflow (several agents work in parallel)

- Work comes from GitHub issues. Pick an open issue labelled `ready` that nobody is assigned to, assign it (or comment) before starting, and name the branch after it (e.g. `feat/2-plate-calculator`). Issues labelled `needs-spec` need decisions from Timothy first – don't start them
- At most one open PR with the `migration` label at a time; check before starting such an issue
- Never commit to, push to or build against `main`. Every task gets its own worktree and branch:
  ```
  git fetch origin main
  git worktree add ../liftlog-<task> -b <type>/<task> origin/main   # type: feat, fix, chore
  cd ../liftlog-<task> && pnpm install && cp ../liftlog/.env .env   # .env is not shared between worktrees
  ```
- Keep the change scoped to the task. No drive-by refactors or reformatting of unrelated files, since other agents are editing the same repo
- `pnpm dev` ports: set `PORT` (API) and pass `--port` to Vite if another worktree is already running
- Keep commits small with clear messages. If the spec is ambiguous, ask instead of guessing
- When done: rebase on `origin/main`, run the checks, push the branch and open a PR to `main` with `Closes #<issue>` in the body. Merge only when the user asks you to ship it, and only with green CI
- Pushing to `main` deploys: CI runs, migrates prod, and Render deploys only after all checks pass
- After merge: `git worktree remove ../liftlog-<task>` and delete the branch

## Database and migrations

- Neon branches: `main` = **prod**, `dev` = shared local development, `preview/pr-<n>` = created and deleted by CI. Never put the prod connection string in `.env`
- Only CI touches prod. Never run `db:migrate`, `db:seed`, `db:release` or SQL against prod, and do not apply your branch's migrations to the shared `dev` branch. Tests use in-memory PGlite and need no database
- If you need a real database for your branch, create your own Neon branch from `dev` named after your git branch and delete it when done
- Schema change = edit `schema.ts`, run `pnpm db:generate`, rename the file to a descriptive tag (e.g. `0007_body_weight`) and update the tag in `meta/_journal.json`
- Only one open PR at a time should add a migration. If `main` gained a migration since you branched: rebase, delete your generated migration (SQL, snapshot, journal entry), and run `pnpm db:generate` again so the number and timestamp come after main's. Drizzle silently skips a migration with an older timestamp than the last applied one; `scripts/check-migrations.mjs` (run in CI) fails in that case
- Migrations must work with the code currently in prod, because CI migrates before Render deploys: add columns as nullable or with defaults, and remove or rename in a later PR once nothing uses the old shape
