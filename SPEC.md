# Liftlog – Project Spec

A personal, offline-first workout tracker (inspired by Heavy) delivered as a PWA. Hobby project for personal use and a few friends. Not published to app stores, not monetized.

## Goals

- Fast set logging in the gym, works fully offline
- Large, searchable exercise library
- Progress history per exercise
- Near-zero hosting cost

## Non-goals (for now)

- Native apps, app store distribution
- Social features, feeds, sharing workouts publicly
- Real-time features (no WebSockets)
- Payments

## Stack

| Layer | Choice |
|---|---|
| Language | TypeScript everywhere |
| Repo | pnpm workspaces monorepo |
| Frontend | React + Vite + `vite-plugin-pwa`, Tailwind CSS |
| Offline storage | IndexedDB via Dexie |
| API | Hono (Node) |
| Database | Postgres (Neon free tier initially) |
| ORM / migrations | Drizzle ORM + drizzle-kit |
| DB driver | `postgres` (postgres.js) – **not** `@neondatabase/serverless`, to stay portable |
| Validation | Zod schemas in `packages/shared`, used by client and server |
| Auth | Better Auth – passkeys (Face ID) primary, magic link via Resend as fallback. **Part of MVP.** |
| Units | kg only |
| Design reference | Hevy (layout and UX patterns; no copying of its branding or assets) |
| Target devices | iPhone, installed to Home Screen (iOS 18.4+) |
| Tests | Vitest (unit/integration), Playwright (e2e) |
| Hosting | Render: Static Site (web) + Web Service (api), defined in `render.yaml` |

## Repo layout

```
apps/
  web/          # React PWA
  api/          # Hono API
packages/
  shared/       # Zod schemas, types, constants
  db/           # Drizzle schema, migrations, seed scripts
render.yaml
CLAUDE.md
SPEC.md
```

## Data model

All user-owned tables have `user_id` from day one, including child tables (routine exercises, targets, workout exercises, sets) so sync can filter every table by user directly. All IDs are UUIDs **generated on the client**. All mutable tables have `created_at`, `updated_at`, `deleted_at` (soft delete) to support sync.

- `users` – id, email, display_name
- `exercises` – id, slug, name, primary_muscles[], secondary_muscles[], equipment, category, level, force, mechanic, instructions[], image_paths[], is_custom, owner_id (null for library exercises)
- `routines` – id, user_id, name, notes, variants_enabled (bool), alternation (`weekly` – by ISO week parity | `per_session` – alternate each time the routine is run | `manual`), heavy_week_parity (`even` | `odd`, for `weekly`)
- `routine_exercises` – id, routine_id, exercise_id, position, rest_seconds, notes, superset_group
- `routine_exercise_targets` – id, routine_exercise_id, variant (`heavy` | `light`; routines without variants use `heavy` only), target_sets, target_reps, target_weight_kg
- `workouts` – id, user_id, routine_id (nullable), variant (`heavy` | `light` | null), started_at, finished_at, notes
- `workout_exercises` – id, workout_id, exercise_id, position, notes, superset_group
- `workout_sets` – id, workout_exercise_id, position, set_type (`normal` | `warmup` | `dropset` | `failure`), weight_kg, reps, duration_seconds, distance_m, rpe (optional, 1–10, half steps), completed_at
- Each exercise has a `tracking_type` that decides which set fields are shown: `weight_reps` (default), `reps_only`, `duration` (e.g. plank), `distance_duration` (e.g. rowing)

## Exercise library

- Source: [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense, ~870 exercises)
- Seed script in `packages/db` imports `dist/exercises.json` into `exercises`; idempotent (upsert on slug)
- **Images are never served from Render.** Use jsDelivr: `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/<path>`
- English names only. Users can create custom exercises (`is_custom = true`).

## Sync design

- Client is the source of truth while offline; all writes go to Dexie first
- Each record carries a client-generated UUID → sync is a plain upsert, no ID mapping
- **Push:** `POST /sync/push` with changed records since last successful push; server upserts, last-write-wins on `updated_at`
- **Pull:** `GET /sync/pull?since=<timestamp>` returns only records with `updated_at > since` (including soft-deleted)
- Sync triggers: app start, coming back online, finishing a workout. **No polling.**
- Exercise library is pulled once and refreshed rarely (version/etag check)

## Bandwidth rules (Render bills outbound traffic above 5 GB/month on Hobby)

- No WebSockets, no polling
- Incremental sync only – never return full history on page load
- Paginate history endpoints
- Exercise images: load from jsDelivr, cache in service worker **on view** (runtime caching), never precache the full image set
- Precache only the app shell

## Core features (built)

0. **Accounts** – Better Auth with passkeys + magic link fallback; invite-only (allowlist of emails) since this is for friends
1. **Exercise library** – list, search by name, filter by muscle/equipment/category, detail view with images and instructions
2. **Log a workout** – start empty workout, add exercises, log sets per the exercise's tracking type, set type selector, optional RPE, previous session's values prefilled, mark set complete, finish workout
   - **Plate calculator:** on barbell exercises (`equipment = barbell`) logged by weight, a plate button on each set with a weight (or previous weight) opens a sheet with the plates per side. Fewest plates, any number of each size; if the weight can't be made exactly it shows the closest lower loadable weight. Bar weight (default 20 kg) and available plates (default 25, 20, 15, 10, 5, 2.5, 1.25 kg) are device-local settings in Dexie `meta`, not synced
3. **Rest timer** – auto-starts on set completion, configurable per exercise. iOS constraints: hold a Screen Wake Lock during an active workout; timer is computed from a stored end timestamp (never interval counting) so it is correct after the screen sleeps or the app is backgrounded; play a sound at the end (no vibration in Safari); no push notifications
4. **History** – list of past workouts, per-exercise history and charts with a metric toggle: estimated 1RM (Epley: `w × (1 + reps/30)`, default), heaviest weight, best set volume, session volume, total reps. All derived from sets, nothing stored
5. **Routines** – create templates, start workout from routine
   - **Heavy/light variants:** optional per routine. Each exercise has targets per variant; light targets are suggested from heavy (≈75 % weight, more reps) and editable
   - **Alternation:** weekly (ISO week parity), per session, or manual. Start screen shows the suggested variant (e.g. "Week 51 · Light") with a one-tap switch
   - **Prefill per variant:** when starting a light session, prefill from the last *light* session of that routine (fall back to targets), never from a heavy one
   - History charts can filter by variant
   - **Notes:** routine notes and per-exercise notes; exercise notes are copied into the workout and can be edited there without changing the routine
   - **Supersets:** consecutive exercises with the same `superset_group` (routine or workout) are a superset, shown as A, B, C…; the rest timer only starts after the last exercise in the superset. Linked in the routine editor or from the exercise menu during a workout
6. **Offline sync** – Dexie ↔ API sync per design above

## Backlog

Planned work lives in GitHub issues, not in this file.

## Hosting

- `render.yaml` Blueprint: Static Site for `apps/web`, Web Service (free) for `apps/api`
- `DATABASE_URL` points to Neon; migration to Render Postgres later = `pg_dump`/`pg_restore` + env var change
- API cold start (~1 min after 15 min idle) is acceptable because logging is local-first
- Set a bandwidth alert in the Render dashboard
- The static site rewrites `/api/*` to the API service, so the browser only ever talks to one origin. This keeps auth cookies first-party (Safari blocks cross-site cookies) and lets passkeys use the web origin
- Migrations run in CI, not on boot: GitHub Actions applies them to a Neon branch copied from prod on every PR, and to prod (plus the library seed if empty) on push to `main`. Render services use `autoDeployTrigger: checksPass`, so new code deploys only after the database is migrated. Migrations must be backward compatible with the code currently running (expand first, remove columns in a later release)
- Neon branches: `main` = prod, `dev` = shared local development, `preview/pr-<n>` = created and deleted by CI
- Library exercise IDs are UUIDv5 of the free-exercise-db id, so they are stable across re-seeds

## Auth flow

- **Admins** (`ADMIN_EMAILS`, set in the Render dashboard) see *Invite friends* under Profile: invite by email (stored in `invites`, emailed via Resend when configured, otherwise a share text), see who joined, remove pending invites. Removing an invite never deletes an account
- Who may sign up = `ADMIN_EMAILS` ∪ `ALLOWED_EMAILS` ∪ active invites

- First sign-in: magic link to an allowlisted email (`ALLOWED_EMAILS`); non-invited emails get no mail and cannot create an account
- After the first sign-in the app offers to set up a passkey (Face ID); later sign-ins use the passkey

## MCP server (Claude integration)

Remote MCP server at `/api/mcp` (Streamable HTTP, stateless), so Claude can help build routines and analyse training data.

- **Auth:** OAuth 2.1 via Better Auth (`@better-auth/mcp` + `jwt`): dynamic client registration and Client ID Metadata Documents, PKCE, JWT access tokens bound to the MCP resource. Discovery at `/.well-known/oauth-protected-resource/api/mcp` and `/.well-known/oauth-authorization-server/api/auth` (proxied from the static site like `/api`)
- **Pages:** `/oauth/login` (Face ID or magic link, then resumes authorization) and `/oauth/consent` (plain-language scopes, Allow/Deny)
- **Scopes:** `liftlog:read` (required), `liftlog:write` (routine tools only appear when granted)
- **Read tools:** `search_exercises`, `get_exercise`, `list_workouts`, `get_workout`, `get_exercise_progress` (same metrics as the app), `training_summary` (sets per muscle, frequency, volume, heavy vs light), `list_routines`
- **Write tools:** `create_routine`, `update_routine` (heavy/light targets; light suggested from heavy when omitted). No delete tools
- Reads use the synced server copy; writes stamp `synced_at`, so the phone picks them up on its next sync
- **Bandwidth:** tool results are compact JSON sent once (no duplicate structured content), capped at ~48 kB; `list_workouts` returns at most 30 workouts (default 10)
- **Disconnect:** Profile → Connected apps lists OAuth consents; Disconnect deletes the consent and revokes the app's tokens. Every MCP request checks the consent, so access stops immediately even for unexpired JWTs
