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
pnpm --filter @liftlog/web build:mock   # clickable mock of the app, for a Claude artifact
pnpm db:generate      # drizzle-kit generate
pnpm db:migrate       # apply migrations to $DATABASE_URL
pnpm db:seed          # import free-exercise-db
pnpm db:release       # migrate + seed if empty (what CI runs)
node scripts/check-migrations.mjs   # migration history sanity check
```

## Definition of done

A task is only done when `pnpm typecheck`, `pnpm lint` and `pnpm test` all pass and the PR's CI is green. New features need tests; user-facing flows need a Playwright test.

Playwright notes:
- The `iphone` project runs every test; `android` (Pixel 7) runs only tests tagged `@android` or `@android-only`, to keep CI fast. Tag tests for platform-sensitive flows (install, share, file input, notifications, anything in `apps/web/src/device.ts`) with `@android`
- `page.route` does not see requests made by the service worker. A test that mocks such a request (e.g. `/api/avatars`) needs `serviceWorkers: "block"`
- Pick from sheets with the `choose()` helper and accept app dialogs with `autoConfirm(page)` (`apps/web/e2e/helpers.ts`)

A PR that adds a major feature or visibly changes the UI also updates `README.md` in the same PR: describe the feature, and add or update its screenshots in `apps/web/screenshots/readme.spec.ts` (fake demo data only, never real users), then regenerate them with `pnpm --filter @liftlog/web screenshots` and commit the changed files in `docs/screenshots/`.

## Mock app (try a change before building it for real)

When Timothy wants to see or iterate on looks or a flow, show it in the mock first (`SPEC.md` → Mock app):

- Change the real UI in `apps/web/src` on your branch, with hard-coded or fake data where the API doesn't exist yet (`apps/web/mock/fake-api.ts`). Commit, so the label names the right commit, then run `build:mock`
- Publish the four files in `apps/web/dist-mock/` as a **new private artifact for the proposal**, titled after it, and update that same artifact in later rounds. Never publish a proposal over the permanent *Liftlog mock* artifact, which shows `main`; rebuild that one from `main` when asked
- After approval, finish the same branch (API, tests, docs) and open the PR. If the idea is dropped, drop the branch
- A new or changed `/api` endpoint gets an answer in `fake-api.ts` in the same PR, or the mock shows it as missing

## Conventions

- All request/response shapes are Zod schemas in `packages/shared`; never duplicate types between web and api
- IDs are UUIDs generated on the client
- Every user-owned table has `user_id`, `created_at`, `updated_at`, `deleted_at`; deletes are soft
- Schema changes only via Drizzle migrations – never edit the DB by hand
- Use the `postgres` (postgres.js) driver; do not use `@neondatabase/serverless` or other Neon-specific APIs
- UI writes go to Dexie first; the API is only reached through the sync layer
- Weights are stored in kg
- Keep dependencies few; ask before adding a large library
- Sync, set and row rules live once in `packages/shared` (`sets.ts`, `format.ts`, `rows.ts`, `sync.ts`) and are used by both the web app and the MCP server; don't write the same rule again in either. Adding a synced table follows the checklist in `SPEC.md`

## UI rules

- No native menus or dialogs. Pickers and action menus use `SheetSelect` / `MenuSheet` from `apps/web/src/sheet.tsx`, never `<select>`; every bottom sheet uses the shared `Sheet` (grab handle, swipe down to close), no hand-rolled ones. Confirm/alert/prompt use `confirmDialog` / `alertDialog` / `promptDialog` from `apps/web/src/dialog.tsx`. ESLint enforces `no-alert` and bans JSX `<select>`
- No emoji anywhere in the UI or in push notification text. Interface icons are flat line icons, inline SVG in `apps/web/src/icons.tsx` (copy from Lucide/Tabler, no icon library). Achievements and other rewards use the colourful art in `apps/web/src/badge-art.tsx`
- Settings is a menu of groups, each at `/settings/<group>`. A new setting goes into a group, never onto the menu itself
- Notification and reward copy is positive only: encourage, never shame or nag

## Hard rules (cost and portability)

- No WebSockets, no polling, no server-sent events
- Sync is incremental (`since` timestamp); never fetch full history on load
- Exercise images load from jsDelivr, never from Render. The one exception is licensed images that may not be redistributed (Flaticon): they live only in the private repo `Tiilin/liftlog-assets`, are loaded into the DB by CI and reach signed-in users through sync (see `SPEC.md`). Never commit such files to this public repo or serve them from jsDelivr
- Service worker precaches the app shell only; images use runtime caching
- Never commit secrets; use `.env` (gitignored) and Render env vars. The repo is public
- GitHub Actions are pinned to a commit SHA with a version comment (`uses: owner/action@<sha> # vX.Y.Z`); pin any new one the same way. Keep the CI job names `checks`, `unit`, `e2e` and `migration-preview`: the `main` ruleset requires them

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
- Drizzle runs all pending migrations in one transaction. So `ALTER TYPE … ADD VALUE` followed by any use of the new value fails on prod, even though it passes on a fresh database; rebuild the enum instead (see `0014_weight_distance`), and test by migrating to the previous migration first
- The release step seeds the exercise library only when it is empty. A change that should reach existing library rows (e.g. a new default tracking type) needs a data migration that updates them by slug and bumps `updated_at`, so clients pull only the changed rows
