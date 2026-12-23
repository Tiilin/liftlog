# Liftlog – Project Spec

A personal, offline-first workout tracker (inspired by Heavy) delivered as a PWA. Hobby project for personal use and a few friends. Not published to app stores, not monetized.

## Goals

- Fast set logging in the gym, works fully offline
- Large, searchable exercise library
- Progress history per exercise
- Near-zero hosting cost

## Non-goals (for now)

- Native apps, app store distribution
- Public feeds or sharing workouts publicly (friends only see a published summary, and two friends each other's sets from workouts they did together, see [Friends](#friends))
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
| Target devices | iPhone, installed to Home Screen (iOS 18.4+), primary. Android Chrome, in the browser or installed, also supported |
| Tests | Vitest (unit/integration), Playwright (e2e): project `iphone` (iPhone 15) runs every test; project `android` (Pixel 7) runs only tests tagged `@android` or `@android-only`, to keep CI short |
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
- `exercises` – id, slug, name, primary_muscles[], secondary_muscles[], equipment, category, level, force, mechanic, instructions[], image_paths[], tracking_type, pregnancy_friendly (curated library flag, default false), is_custom, owner_id (null for library exercises)
- `routines` – id, user_id, name, notes, variants_enabled (bool), alternation (`weekly` – by ISO week parity | `per_session` – alternate each time the routine is run | `manual`), heavy_week_parity (`even` | `odd`, for `weekly`)
- `routine_exercises` – id, routine_id, exercise_id, position, rest_seconds, notes, superset_group, variant (`heavy` | `light` | null – null = used on both days; only applies while the routine has variants)
- `routine_exercise_targets` – id, routine_exercise_id, variant (`heavy` | `light`; routines without variants use `heavy` only), target_sets, target_reps, target_weight_kg, target_duration_seconds, target_distance_m (timed and cardio exercises), sets (jsonb, null = every set has the targets above; otherwise the plan set by set: type, reps, reps_max for a rep range, weight, time, distance). With a list, the other targets are its totals: the number of working sets and the values of the first one (`targetFromSets()`), so clients that don't read the list still work
- `workouts` – id, user_id, routine_id (nullable), variant (`heavy` | `light` | null), started_at, finished_at, notes, partner_user_id, partner_name (the friend tagged on it and their name then; no foreign key, so a stale id can't fail a push; see [Training together](#training-together)), log_for_partner (their sets were logged on this phone too)
- `workout_exercises` – id, workout_id, exercise_id, position, notes, superset_group
- `workout_sets` – id, workout_exercise_id, position, set_type (`normal` | `warmup` | `dropset` | `failure`), weight_kg, reps, duration_seconds, distance_m, rpe (optional, 1–10, half steps), completed_at, partner_weight_kg, partner_reps (the tagged friend's numbers when logging for both)
- `body_weights` – id, user_id, measured_at (moment of the weigh-in), weight_kg (20–400), notes. Synced like workouts (issue #4)
- Each exercise has a `tracking_type` that decides which set fields are shown: `weight_reps` (default), `reps_only`, `duration` (e.g. plank), `distance_duration` (e.g. rowing), `weight_distance` (carries and sled work: kg and metres per set, no time; issue #47)
- `exercise_prefs` – id, user_id, exercise_id, tracking_type (null = the exercise's own). Per-user "Log as" override, synced like workouts; if two devices create a row for the same exercise, the newest wins
- Server-only tables (not part of sync, reached through their own endpoints):
  - `invites` – id, email (lowercase, unique), invited_by, created_at, revoked_at
  - `profiles` – user_id (PK), weekly_goal (1–7, default 3), share_profile, share_records, summary (jsonb `ProfileSummary`), summary_updated_at, updated_at, notify_friends / notify_nudges / notify_summary (default false), time_zone (IANA), last_nudge_day, last_summary_week
  - `push_subscriptions` – id, user_id, endpoint (unique), p256dh, auth, created_at, updated_at, deleted_at (set when the push service answers 404/410 or the device turns notifications off)
  - `friendships` – id, requester_id, addressee_id, accepted_at (null while pending), created_at; one row per pair whichever direction it was asked in (unique index on least/greatest of the two ids)
  - `user_avatars` – user_id (PK), content_type (`image/webp` | `image/jpeg`), data (bytea), hash (first 16 hex of its SHA-256), updated_at. One row per user with a picture; removing the picture deletes the row (the image itself has no history worth keeping)
  - `high_fives` – id, from_user_id, to_user_id, kind (`streak` | `workout`), ref (week start or workout id), created_at, seen_at; unique per (from, to, kind, ref)
  - `routine_shares` – id, routine_id, owner_id, friend_id, created_at, accepted_at (null while pending), ended_at (declined, revoked, unsubscribed or unfriended), updated_at (server clock, for sync pulls); unique per (routine, friend), so sharing again reopens the same row as a new invite. See [Shared routines](#shared-routines)
  - `partner_sessions` – id, workout_a_id, workout_b_id (each unique), created_at: two friends' workouts of the same session. See [Training together](#training-together)
  - `partner_logged_workouts` – workout_id (PK), partner_id (the tagged friend), asked_at, answer (`mine` | `theirs` | `both`, null while open), created_at: the question to a tagged friend whether to add the workout. See [Training together](#training-together)

## Exercise library

- Source: [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense, ~870 exercises)
- Seed script in `packages/db` imports `dist/exercises.json` into `exercises`; idempotent (upsert on slug)
- **Yoga poses** (issue #14): 47 poses from [alexcumplido/yoga-api](https://github.com/alexcumplido/yoga-api) (MIT), kept as data in `packages/db/src/yoga-poses.ts` and seeded with the library by `toYogaRows()`. Category `yoga`, tracked by time, equipment *body only*, `force = static`, the source's level, and our own muscle mapping (so they count in statistics). Name is English with the Sanskrit in parentheses, e.g. "Warrior II (Virabhadrasana II)"; instructions are the description's sentences plus a "Benefits:" line. IDs are UUIDv5 of the slug (`Yoga_<Name>`) in a separate namespace. Illustrations (issue #54): only the CC0 ("red") set from the same project, for 29 of the 47 poses, committed under `assets/exercises/yoga/<slug>.svg` (list: `YOGA_IMAGES`) and served via jsDelivr from this repo (`https://cdn.jsdelivr.net/gh/Tiilin/liftlog@main/assets/exercises/`); `exerciseImageUrl()` sends paths starting with `yoga/` there. Migration `0011_yoga_images` set `image_paths` on existing rows
- **Private images** (issue #60): the other 18 poses use Flaticon icons (dDara, monkik), downloaded by Timothy under Flaticon's free licence, which requires attribution and forbids redistributing the files. So they are never in this public repo or on jsDelivr: they live in the private repo `Tiilin/liftlog-assets` (`yoga/<slug>.png`, 512 px; the free licence only offers PNG, SVG needs Premium; `.svg` is also accepted), which the CI release step (and migration-preview) checks out with the `ASSETS_TOKEN` secret and passes as `PRIVATE_ASSETS_DIR`. `packages/db/src/private-images.ts` checks each file (PNG signature, or for SVG no scripts, handlers or external references; ≤ 60 kB) and stores it inline as a `data:` URL in `image_paths`, bumping `updated_at` only when it changed. Clients get them only through the authenticated `/api/exercises` sync (about 540 kB of base64 once; PNG doesn't compress further) and keep them in Dexie; `exerciseImageUrl()` passes `data:` URLs through. The exercise page shows the credit from `FLATICON_CREDITS` under the image. This is the one exception to images coming from jsDelivr. Without the secret the step is skipped and those poses show initials
- **Pregnancy-friendly** (issue #15): a curated set of library exercises and yoga poses (`packages/db/src/pregnancy.ts`) based on ACOG's guidance: moderate strength work on machines, cables, dumbbells and bands, low-impact cardio, standing or seated stretches and gentle yoga; nothing lying on the back or stomach, no crunches or twists, jumping, heavy barbell or olympic lifts, fall-risk balance poses or inversions. The app never stores or infers that a user is pregnant; it is a browsing aid only, and the UI always shows the note to talk to a midwife or doctor with a link to ACOG. Changing the list for existing databases needs a data migration, like `0010_yoga_pregnancy`, which added the poses (only into a non-empty library, so a fresh database still gets the full seed) and set the flags
- **Images are never served from Render.** Use jsDelivr: `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/<path>` (our own yoga illustrations: see below)
- English names only. Users can create custom exercises (`is_custom = true`).
- **Default tracking type** comes from `inferTrackingType()` in `packages/shared`: a small name-keyed override table first, then cardio → distance & time; stretching and holds (plank, hold, wall sit, dead hang; not hang cleans/snatches) → time; body-only moves, unweighted plyometrics and bodyweight moves on bars, rings, straps and exercise balls → reps; everything else, and any name with "weighted", → weight & reps. The release step only seeds an empty library, so a rule change that should reach existing rows ships with a data migration that updates them by slug and bumps `updated_at` (e.g. `0009_fix_tracking_defaults`), so clients pull only the changed rows. Carries and sled work (Farmer's Walk, Yoke Walk, Rickshaw Carry, sled pushes/drags, Prowler Sprint) are in the override table as weight & distance; `0014_weight_distance` moved existing rows. That migration rebuilds the `tracking_type` enum instead of `ALTER TYPE … ADD VALUE`, because drizzle runs all pending migrations in one transaction and Postgres refuses to use a value added to an existing enum before that transaction commits (a fresh database hides this, so the test migrates to 0013 first)

## Sync design

- Client is the source of truth while offline; all writes go to Dexie first
- Each record carries a client-generated UUID → sync is a plain upsert, no ID mapping
- **Push:** `POST /sync/push` with changed records since last successful push; server upserts, last-write-wins on `updated_at`
- **New synced tables:** the push answer lists the tables the API knows (`tables`). An older API silently drops a table it doesn't know, so the client only clears the dirty flag on tables in that list (or `LEGACY_SYNC_TABLES` when the answer has none) and pushes the rest again later. This covers the minutes when Render has deployed the new web app but not yet the API
- **Adding a synced table** touches, in this order: the Drizzle table in `packages/db/src/schema.ts` (with `user_id`, timestamps and `synced_at`) plus its migration; its Zod row schema in `packages/shared` and an entry in `SYNC_TABLES` and `syncRowSchemas` (`packages/shared/src/sync.ts`, parents before children); the `TABLES` map in `apps/api/src/sync.ts` (timestamp columns are converted from ISO strings by reading the Drizzle schema, so nothing else to list there); a new Dexie version with the table in `apps/web/src/data/db.ts` (the sync hooks attach to every `SYNC_TABLES` entry); and a row for it in the round-trip test in `apps/api/test/sync.test.ts`, which typecheck asks for. `LEGACY_SYNC_TABLES` stays as it is: it is the list an API from before the `tables` answer knew
- **Device-local settings and state** live in Dexie `meta` and are never synced. Each is declared once with `localSetting(key, default, codec)` (`apps/web/src/data/local-setting.ts`); keys and stored values never change, so no migration is needed. A stored value that can't be read counts as the default
- **Pull:** `GET /sync/pull?since=<timestamp>` returns only records with `updated_at > since` (including soft-deleted). Routine tables also return the rows of routines friends share with the user (accepted, open), still with the owner's `user_id`; the answer also carries `shares` (routine shares changed since the cursor) and `sharedExercises` (see [Shared routines](#shared-routines))
- **Server-only endpoints** (friends, invites, connected apps, pictures, notifications, account settings) are called through `apps/web/src/data/api.ts`: `api.get(path, schema)` and `api.send(method, path, body?, schema?)` parse answers with the shared Zod schemas and throw `ApiError` with the status and the API's own message. Components call functions in `data/` (or `friends/store.ts`), never `fetch`. `sync.ts` and `sync-exercises.ts` keep their own injected `fetch`
- Sync triggers: app start, coming back online, finishing a workout. **No polling.** A sync asked for while one is running runs once more when it ends (several such asks share that one run), so a change made meanwhile, such as accepting a shared routine, isn't missed until the next app start
- Exercise library is pulled once and refreshed rarely: an incremental `GET /api/exercises?since=<version>` at most once a day, and also on the first start of a new app build (`__APP_BUILD__`, the Render git commit). CI migrates before Render deploys, so library rows a data migration changed reach clients with the deploy instead of up to a day later (`data/sync-exercises.ts`)

## Bandwidth rules (Render bills outbound traffic above 5 GB/month on Hobby)

- No WebSockets, no polling
- Incremental sync only – never return full history on page load
- Paginate history endpoints
- Exercise images: load from jsDelivr, cache in service worker **on view** (runtime caching), never precache the full image set
- Precache only the app shell
- Profile pictures: 256 px, < 50 kB, immutable URLs (hash in the path), runtime-cached; see [Profile](#profile-statistics-and-calendar)

## Core features (built)

0. **Accounts** – Better Auth with passkeys + magic link fallback; invite-only (allowlist of emails) since this is for friends
1. **Exercise library** – list, search by name, filter by muscle/equipment/category, detail view with images and instructions
   - **Share link:** a share button on the detail page of library exercises opens the native share sheet (Web Share API) with the exercise name and `https://<origin>/exercises/<id>`; without Web Share it copies the link and shows "Link copied" (`library/share.ts`). Custom exercises have no share button, since they are private to their owner. Opening a link while signed out shows the sign-in page ("Sign in to see this exercise"); the magic link's `callbackURL` is the current path, so both sign-in methods land on the exercise. While the first library sync is running, a missing exercise shows "Loading exercise…" instead of "not found". On iPhone a link opens in Safari, not the Home Screen app, so a recipient who only uses the installed app signs in once in Safari
   - **Category chips:** *All · Strength · Stretching · Cardio · Plyometrics · Yoga · Pregnancy* at the top of the library and the workout exercise picker, filtered client-side and combined with search and the muscle/equipment filters. Powerlifting, olympic weightlifting and strongman are grouped under *Strength* (three small chips of 20–40 exercises each read worse on a phone than one). The chips are built from the categories present in the synced library, so a new category (e.g. yoga) appears on its own; known groups come first in a fixed order, then the rest alphabetically, and only a label override is ever needed (`library/filter.ts`). The chosen category is kept in `sessionStorage`, separately for the library and the picker. A last *Pregnancy* chip (only when some exercise has `pregnancyFriendly`) lists the flagged exercises across categories and shows the advice note (`library/PregnancyNote.tsx`) above the list. The MCP `search_exercises` tool can filter by `category` and `pregnancyFriendly` too
2. **Log a workout** – start empty workout, add exercises, log sets per the exercise's tracking type, set type selector, optional RPE, previous session's values prefilled, mark set complete, finish workout
   - **Plate calculator:** on barbell exercises (`equipment = barbell`) logged by weight, a plate button on each set with a weight (or previous weight) opens a sheet with the plates per side. Fewest plates, any number of each size; if the weight can't be made exactly it shows the closest lower loadable weight. Bar weight (default 20 kg) and available plates (default 25, 20, 15, 10, 5, 2.5, 1.25 kg) are device-local settings in Dexie `meta`, not synced. The calculator can be switched off in Settings → Workouts (`settings.plateCalculator`, on by default, also device-local); off hides the plate button on every set and the bar/plates options. The sheet (`workout/PlateSheet.tsx`) shows the target, "bar + kg each side", an SVG of one sleeve with the plates heaviest-first from the collar (colours follow the competition code: 25 red, 20 blue, 15 yellow, 10 green, 5 white, change plates repeating it; thickness and diameter roughly to scale, shrunk to fit for heavy loads; `plateLook()` in `data/plates.ts`), a count per plate size, and *Your equipment*: plate chips and bar choices (Standard 20, Women's 15, Technique 10, plus *Custom* when Settings has another bar weight) that edit the same settings in place
3. **Rest timer** – auto-starts on set completion, configurable per exercise from a *Rest* chip on the exercise card (not the ⋯ menu, which keeps *Log as*, superset and remove). Rest used in a workout: a rest chosen during this workout > the routine's `rest_seconds` for that exercise > the exercise's last chosen rest on this device > the default from Settings (`getWorkoutRest()` in `data/rest.ts`; choices made in a workout are local, in Dexie `meta`). iOS constraints: hold a Screen Wake Lock during an active workout; timer is computed from a stored end timestamp (never interval counting) so it is correct after the screen sleeps or the app is backgrounded; play a sound at the end (no vibration in Safari); no push notifications
   - **Sounds** (`workout/sound.ts`): the end chime is two pairs of loud beeps (square wave plus a sine an octave down, around 1.8–2.1 kHz (A6 and C7; first tried at 2.5–3 kHz, which was loud enough but shrill), ~270 ms each) driven close to full scale through a `DynamicsCompressorNode` so it doesn't clip. A single lower beep (1.3 kHz) plays when 10 s are left (`shouldWarn()` in `data/rest.ts`): computed from `endsAt` like the timer, so +/- adjustments move it, once per timer, skipped when the total rest is 15 s or less. *10-second warning* in Settings (device-local, on by default) turns it off. Safari plays no Web Audio while the app is backgrounded or the screen is locked; the wake lock covers the normal case
4. **History** – reached from the Profile (there is no History tab); list of past workouts, per-exercise history and charts with a metric toggle: estimated 1RM (Epley: `w × (1 + reps/30)`, default), heaviest weight, best set volume, session volume, total reps. Weight & distance exercises chart heaviest weight, longest distance and total distance (in metres). All derived from sets, nothing stored
5. **Routines** – create templates, start workout from routine
   - **Heavy/light variants:** optional per routine. Each exercise has targets per variant; light targets are suggested from heavy (≈75 % weight, more reps; timed and cardio ≈75 % time and distance; weight & distance keeps the distance and lightens the load) and editable. Editing heavy updates light until light is edited by hand
   - **Editor** (`routines/RoutineEditor.tsx`, issue #130): a table per exercise with a row per set, as during a workout (`SetTable.tsx`): *Add set* copies the last one, the set number opens the set type and *Remove set*, and the *Reps* heading switches to a rep range. A changed value is also given to the sets right after it that had the same value and type. With heavy and light days on, tabs pick the day being edited. The ⋯ menu has *Reorder exercises* (drag by the handle), superset, *Use on* and *Log as*. No tab bar while editing
   - **Planned sets in a workout:** a session starts with the planned sets and their types. When the plan is a set list, last time's sets are lined up with it by kind (warm-ups with warm-ups), and a planned set without a counterpart shows the plan
   - **Reading a routine:** the start sheet, a friend's routine and its preview spell the plan out below each exercise ("3 sets 8–12 reps 60 kg +1 warm-up", `describeSets()`). The start sheet also shows the number of sets and how long that day took last time, and keeps its button in view
   - **Variant scope per exercise:** each exercise is used on both days (default), heavy days only or light days only (editor: *Use on* in the ⋯ menu; on the other day the exercise is folded to one line). A session is built from the "both" exercises plus that variant's own, in routine order; a superset is kept only when at least two of its exercises are in the session. Turning variants off makes every exercise "both" (a light-only exercise keeps its light targets)
   - **Alternation:** weekly (ISO week parity), per session, or manual. Start screen shows the suggested variant (e.g. "Week 51 · Light") with a one-tap switch
   - **Prefill per variant:** when starting a light session, prefill from the last *light* session of that routine (fall back to targets), never from a heavy one
   - History charts can filter by variant
   - **Notes:** routine notes and per-exercise notes; exercise notes are copied into the workout and can be edited there without changing the routine. An empty exercise note is hidden behind a *Note* chip (workout and routine editor); the field shows once it has text
   - **Rest and Log as per exercise:** the routine editor has a *Rest* chip (stored in `routine_exercises.rest_seconds`, *Default* = null) and *Log as* in the ⋯ menu per exercise. *Log as* is still the per-user exercise preference (`exercise_prefs`), saved with the routine; changing it resets that exercise's targets to the new type's defaults
   - **Supersets:** consecutive exercises with the same `superset_group` (routine or workout) are a superset, shown as A, B, C…; the rest timer only starts after the last exercise in the superset. Linked from the exercise menu in the routine editor or during a workout
   - **Save as routine:** see [below](#save-workout-as-routine)
6. **Offline sync** – Dexie ↔ API sync per design above
7. **Profile, statistics and calendar**, **achievements**, **friends**, **notifications**, **Hevy import**, **CSV export** and **appearance** – see the sections below
8. **Rewards while logging** – derived on the device from local sets, nothing stored or fetched
   - **Beat last time:** a completed set that beats its `previous` set (same one used for the placeholder, so light days compare with the last light session) gets a chip like "↑ +2.5 kg". `weight_reps`: more weight at ≥ reps, or more reps at ≥ weight; `reps_only`: more reps; `duration`: longer; `distance_duration`: longer distance, or the same distance faster; `weight_distance`: more weight over ≥ distance, or further with ≥ weight. Never for warm-ups, without a previous, or when a value only went down
   - **Live PR:** a completed set that is a [personal record](#personal-records), and also beats every set completed before it in this workout, gets a "New PR" badge instead. The finish page counts PRs once per exercise
   - A short Web Audio sound plays when the user completes the set
   - **Finish page** (`workout/FinishPage.tsx`, `data/finish-page.ts`): a full-screen page shown once right after Finish, closed with *Done*. Rewards (beat last time, PRs) are computed before the workout is finished, everything else right after, and kept in local `meta` (`rewards.lastSummary`, not synced) until Done, so it survives a reload. It shows:
     - a headline, the first that holds: *Weekly goal reached* (this workout made the week's count equal the goal), *N new PRs*, a round workout number (*First workout done*, 10, 25, then every 50), else *Workout done*; below it the routine name, the workout's number and its variant
     - duration, total lifted (when there is any) and completed working sets
     - the total lifted tier art large (a check mark below the first tier), with "That's about a hippo"
     - **compared with last time:** total lifted against the previous finished workout of the same routine and variant (no variant counts as heavy, as for *Previous*), e.g. "+180 kg (+9 %) vs last heavy day" (the percent left out below 1 %). Only when this workout lifted more; nothing for an empty workout, a first session or a workout with less or no volume
     - the weekly goal ring, filling from before this workout to after it ("2 of 3 this week")
     - PRs and beaten sets, the [muscle map](#muscle-map), then the achievements this workout unlocked (those dated at its `finishedAt`). The page marks those as celebrated, and the achievement popup waits while the page is up, so it never repeats them
     - Copy is positive only; a unit test checks it against the same shaming word list as the Friday summary
   - A single *Rewards* switch in Settings (on by default) turns chips, badges, sounds and the finish page off (new achievements then get the popup)

The tab bar has three tabs: Workout (`/`), Friends, Profile. Routines (`/routines`) and the exercise library (`/exercises`) are pages under Workout; Statistics, Calendar, Achievements, History, Import and Settings are pages under Profile. Their tab stays lit (`apps/web/src/TabBar.tsx`, routing in `apps/web/src/App.tsx`).

- **Workout page** (`Workout.tsx`, issue #125): *Start workout*, links to Routines and Exercises, and recent workouts. While a workout is active the tab shows that instead, so the library is reached through *Add exercises*
- **Start workout** (`workout/StartWorkout.tsx`): a sheet with *Empty workout*, your routines and friends' routines. Picking a routine opens `StartRoutineSheet`
- **Routines page** (`routines/RoutinesPage.tsx`): the same lists, to start, edit or make routines. Both read them with `useRoutineList()`
- **Tab bar** (issue #126): a floating glass capsule like the native one on iOS 26 (`.tab-bar` in `index.css`), with the page blurred behind it. The pill on the current tab slides to a tapped tab and can be dragged between tabs. Solid with reduced transparency, still with reduced motion. Safari has no CSS for the lens refraction of real Liquid Glass. `--tab-bar-bottom` is where it floats; anything placed above it (the rest timer) builds on that variable

In the installed iPhone app every page is kept at least 1 px taller than the screen (`apps/web/src/ios-viewport.ts`, `--page-min-height` on `<body>`): on iOS 26, a page shorter than the screen (Friends, or any tab for a moment while it loads) makes WebKit shrink the viewport by about the top safe area, so the fixed tab bar jumps up and anything below that line is clipped. Pages that scroll never show it. A new page also starts scrolled to the top (`router.ts`). The page scrolls under the status bar there, so a bar that sticks to the top does so at `top-[env(safe-area-inset-top)]`, with a `StatusBarFill` (`ui.tsx`) behind the clock; at `top-0` its buttons end up under the status bar and can't be tapped.

## Muscle map

Our own front and back body figure (issue #87) on the finish page and the workout detail page, colouring the muscles a workout trained: primary muscles in the accent colour, muscles that were only secondary in a lighter tint. The names are listed under the figure, so nothing depends on colour alone.

- Derived on the phone from the workout's exercises (`trainedMuscles()` in `apps/web/src/data/muscles.ts`); an exercise counts when it has at least one working set. Hidden when no muscle is known, e.g. a workout of custom exercises without muscles
- The 17 muscle groups are `MUSCLE_GROUPS` in `packages/shared/src/muscles.ts`; the shapes for each are inline SVG paths in `apps/web/src/muscle-art.ts`, half a body mirrored for the other side. `MUSCLE_SHAPES` is typed by `MuscleGroup`, so a new group without a shape fails typecheck

## Profile, statistics and calendar

Hevy-style profile page. Everything is derived on the phone from finished local workouts (`workoutFacts()` in `apps/web/src/data/profile-stats.ts`, fed by `loadFinishedHistory()` in `data/history.ts`, the one bulk reader of training history that My exercises, exercise history and the CSV export also use); nothing is stored or fetched from the API.

- **Profile** (`apps/web/src/profile/Profile.tsx`): name (editable), overview (workouts, this week vs goal, week streak), weekly goal card, a 12-week bar chart with a Duration / Volume / Reps toggle (`WeeklyChart.tsx`), achievements strip, Dashboard links (Statistics, Exercises → My exercises, Calendar, History) and the latest workouts. The gear opens Settings
- **Settings** (`/settings`, `apps/web/src/Settings.tsx`): a menu of groups (Hevy-style), each its own page at `/settings/<group>` with a back button to the menu: *Workouts* (weekly goal, default rest timer, 10-second warning, Track RPE, Rewards, plate calculator on/off with bar weight and plates), *Friends & privacy* (sharing switches, invites for admins), *Notifications*, *Appearance*, *Data* (sync status, import from Hevy, export) and *Account* (signed-in email, passkeys, connected apps, sign out). Android's *Install app* card sits above the menu. A new setting goes into one of these groups, not onto the menu
- **Weeks** start on Monday, local time (`weekStart()`). **Week streak** = consecutive weeks that met the weekly goal, counting back from this week; the current week only counts once its goal is met and never breaks the streak while it is still running (`weekStreak()`)
- **Statistics** (`/statistics`, `Statistics.tsx`): period 7 days / 30 days / 3 months; the [muscle distribution](#muscle-distribution) and totals (workouts, time, volume, reps)
- **My exercises** (`/my-exercises`, `MyExercises.tsx`, `data/my-exercises.ts`), opened from *Exercises* on the Profile: every exercise (library or custom) with at least one completed working set in a finished, non-deleted workout, with thumbnail, number of sessions, last date and the current best of its (per-user) tracking type: est. 1RM for weight & reps (heaviest, then most reps when no weight was logged), most reps, longest time, longest distance in one session, or the heaviest load for weight & distance. Sorted by last performed, or by name or number of sessions; with a search. Search and sort are kept in `sessionStorage`. A row opens the exercise page with its history and chart; back returns to the list. Derived from Dexie, no API. The full library stays on the Exercises tab and in the exercise picker
- **Body weight** (issue #4, `/body-weight`, `BodyWeightPage.tsx`, `data/body-weight.ts`), opened from the *Body weight* tile under Dashboard (shows the latest weight): latest weigh-in with the change over the chosen range, *Log weight* (sheet: weight prefilled with the last one, date defaults to today and can't be in the future, optional note; a decimal comma works; 20–400 kg), a line chart for Week / Month / Year (last 7, 30 or 365 days; the average per local day, per Monday week in the year view; range kept in `sessionStorage`) and the list of weigh-ins, newest first. Tapping one edits it or deletes it (soft). A weigh-in today keeps the current time; one on an earlier day gets local noon. Stored in Dexie and synced; no API of its own
- **Calendar** (`/calendar`, `CalendarPage.tsx`): month grid starting Monday, training days highlighted, number of training days in the month; tapping a day lists its workouts with duration and volume and links to them
- **Profile picture** (issue #11, `profile/ProfileAvatar.tsx`, `data/avatar.ts`, `apps/api/src/avatars.ts`): tapping the avatar opens a sheet with *Choose photo* (`<input type="file" accept="image/*">`: Photo Library, Take Photo or Choose File on iPhone) and *Remove picture*. The phone crops the centre square (EXIF orientation applied), resizes it to 256 × 256 and encodes WebP, or JPEG where the browser can't (older Safari), stepping the quality down until it is under 50 kB; the original photo is never uploaded. `PUT /api/me/avatar` takes the image bytes (≤ 200 kB, type checked from the file signature, not the header) and returns its hash; `DELETE /api/me/avatar` removes it. Stored in Postgres (`user_avatars`), not on Render's disk, so the database stays portable. Served by `GET /api/avatars/<userId>/<hash>` (signed-in users) with `Cache-Control: public, max-age=31536000, immutable`; the URL changes with the picture, so the browser and the service worker (runtime cache `avatars`) download each version about once per viewer. The hash comes with `GET /api/me` (own picture; checked once per app start when the Profile opens, cached in `localStorage`) and with each friend in `GET /api/friends`. Shown on the Profile, the Friends list and a friend's page; without a picture, the initial. Uploading needs a connection (an error says so); it isn't queued offline
- **Weekly goal** (1–7 workouts, default 3) is set in Settings → Workouts. It lives on the account (`profiles.weekly_goal`) so it follows the user between devices, with a local copy in Dexie `meta` for offline use; see [Friends](#friends) for how it syncs

## Muscle distribution

A radar chart and a list on the Statistics page (issue #113, `profile/MuscleDistribution.tsx`): working sets in the chosen period for six body parts, shoulders, chest, core, legs, back and arms.

- **Counting** lives once in `bodyPartSets()` (`packages/shared/src/muscles.ts`), used by the page, *Your week* and the MCP `training_summary` (`workingSetsPerMuscleGroup`). A set counts as 1 for a body part with a primary muscle of its exercise, and as half (`SECONDARY_SET`) for one with only secondary muscles, so a bench press set gives chest 1 and shoulders and arms 0.5 each. It counts at most once per body part: a lunge is one leg set, not four. Warm-ups never count
- `BODY_PART_OF` maps each of the 17 muscles to a body part (neck and traps count as back). It is typed by `MuscleGroup`, so a new muscle without one fails typecheck
- **Compared with** the period of the same length just before (dashed outline, and the change per row). Left out until the history reaches back to the start of that period, since half a period would look like a drop (`bodyPartStats()` in `data/profile-stats.ts`)
- Tapping a body part, in the chart or the list, opens its muscles (primary and secondary, which can add up to more than the total) and the four exercises with the most sets. Bars show primary and secondary sets in the muscle map's two tints. The chart is decorative for screen readers: its labels and the list carry the numbers
- A friend's last workout and `workingSetsPerPrimaryMuscle` in the MCP still count primary muscles only, per muscle

## Personal records

One definition for the whole app, in `apps/web/src/data/records.ts` (issue #96):

- **A record** is a completed working set that beats the all-time best of every earlier finished workout (heavy and light together) on a per-set metric of the exercise's tracking type, the user's own *Log as* included: est. 1RM, heaviest or best set (weight & reps), most reps, longest time, and heaviest or longest distance (weight & distance). Distance & time exercises have no per-set best, so no records. The first time an exercise is done there is nothing to beat
- **Counting:** at most one PR per exercise and workout, however many sets or metrics it covers. Used by the finish page, the achievements, Your week and the Friday summary (`WorkoutFacts.records`, from replaying the history in order). Only the live badge marks each record set
- Derived, never stored: changing the rule, or an exercise's *Log as*, re-evaluates old workouts and the badges with them. A celebration still only shows for a badge dated after the device started watching
- The records friends see on a profile are something else: the heaviest set on the most-trained lifts

## Your week

`/week` (`apps/web/src/profile/WeekPage.tsx`, `data/week-summary.ts`): a recap of one Monday–Sunday week, opened by the Friday summary push and from *Your week* on the Profile's weekly goal card. Derived on the phone from finished local workouts; no API.

- Headline with the number of workouts, then a subline: goal reached (with the streak when ≥ 2 weeks), else nothing when there are new PRs (their card has the count), else "Every session counts". The same card marks the days with a workout, Monday to Sunday, and has the totals (time, volume, reps). An empty week is "A fresh week ahead" with *Start a workout* (current week) or "A rest week" (earlier weeks). Same no-shame rules as the notifications: an unmet goal or a streak at risk is never mentioned
- Then new [personal records](#personal-records) (one per exercise with its best set and the gain over the whole week, a heavier weight before other metrics; more than four show three and *Show all*). The heading counts exercises, while the Friday push counts one per exercise and workout, so the push can say a higher number
- Then badges unlocked that week, the week's workouts (rows link to the detail page), and working sets per body part, counted as in the [muscle distribution](#muscle-distribution)
- Arrows browse earlier weeks (kept in component state, not the URL)

## Achievements

Badges for milestones (`apps/web/src/data/achievements.ts`, UI in `apps/web/src/achievements/`).

- **Derived, never stored:** `computeAchievements()` replays finished workouts in start order and returns, for every achievement, when it unlocked and the progress toward its target. Changing the weekly goal re-evaluates streak badges against the new goal
- **Groups:** workouts (1 → 500), week streaks (2 → 52 weeks meeting the weekly goal), total lifted (1 t → 1,000 t, named after real objects), [personal records](#personal-records) (1, 10, 50), hours trained (10, 50, 100), different exercises trained (10, 25, 50), and one-offs (start before 07:00, start after 21:00, both Saturday and Sunday of one weekend, both heavy and light variant of one routine)
- **Where shown:** a strip on the Profile (recent unlocks) and `/achievements` (all, grouped, with progress bars)
- **Celebration** (`Celebration.tsx`): a popup with rays when an achievement unlocks; closes on tap anywhere. Achievements a workout unlocks are shown on its finish page instead, so the popup is for other unlocks and for when Rewards are off. Which ones have been celebrated is kept per device in Dexie `meta` (`achievements.seen`, `data/achievements-seen.ts`) together with the time the device started watching, so history pulled in by sync or an import never triggers a burst of old celebrations
- Friends see the unlocked count and up to 8 recent unlocks through the published summary. Their art is looked up by achievement id (`achievementLook()`), so the summary carries no icon; the optional legacy `icon` field (an emoji from older apps) is ignored, and unknown ids get a fallback badge
- **Icons, two styles** (issue #42, no emoji anywhere in the UI or in notifications, so it looks the same on every platform): interface icons (navigation, buttons, status marks, the PR mark on a set, superset link, friends actions, empty states) are flat line icons in `apps/web/src/icons.tsx` (24 grid, 2 px round stroke, `currentColor`; extra ones copied from Lucide, ISC). Rewards are illustrated: `apps/web/src/badge-art.tsx` holds hand-drawn colour SVG art (64 grid, gradients and highlights) keyed by a typed `BadgeArtKey`. `BadgeMedal` puts it in a medallion whose metal ring (bronze/silver/gold, `tier` on each achievement) shows the tier; a locked badge has a dashed ring, grey art and a lock. `BadgeArt` shows the art alone (per-workout volume tiers, the friend streak flame). Gradient ids are scoped per SVG with `useId()`. Inline SVG only: no requests, part of the precached shell. Push notification text has no emoji either
- **Total lifted per workout** (`apps/web/src/data/workout-badges.ts`): a workout's own volume (weight × reps over working sets, i.e. completed, not warm-ups; weight & distance sets have no reps, so carries never count. `workoutVolume()` in `packages/shared/src/sets.ts`, the one rule used by workout cards, the detail page, the profile and the MCP tools) compared with a real object, in tiers from 500 kg (grand piano) to 20 t (fire engine); the highest tier reached is shown on the workout detail page and on the finish page. It belongs to that workout only: derived from its sets, never stored, not an achievement (not in `/achievements`, the Profile strip, celebrations or the friends summary)

## Friends

Small social layer for the few people who use the app (`apps/api/src/social.ts`, `apps/web/src/data/social.ts`, `apps/web/src/friends/`, schemas in `packages/shared/src/social.ts`).

- **Requests by email:** `POST /api/friends/requests`. The answer is the same whether or not the email has an account, so it can't be used to find out who uses Liftlog. If the other person already asked you, you become friends at once. Incoming requests can be accepted or declined; your own pending ones can be cancelled; friends can be removed
- **Friends see a summary, never sets** (the one exception is workouts two friends did [together](#training-together)). The owner's app computes a `ProfileSummary` from the same numbers as its own profile (`buildSummary()`): week start, weekly goal, workouts this week, streak, workouts this month and in total, last workout (date and a label: routine name or main muscle groups), the workouts of the last 14 days (`recentWorkouts`: the same plus minutes and which exercises; never weights, reps, notes or the time of day), achievement count and recent unlocks, and, if `share_records` is on, the heaviest set on up to 5 most-trained lifts (`improved` when it beat an earlier one). It is published with `PUT /api/profile/summary` after a sync, only when it changed, one publish at a time so an older publish can't land last with stale settings
- **Privacy settings** (Settings → Friends & privacy, stored in `profiles`): `share_profile` (off = friends see no summary) and `share_records`. The API applies them when serving the list, so turning one off hides data immediately even before a new summary is published. Settings changes apply locally first and are saved to the account (`PUT /api/profile/settings`), retried on the next sync if offline; local unsaved changes win, and a device's first sync uploads its existing local goal instead of overwriting it with the default
- **Stale summaries** are rolled forward to the viewer's current week (`summaryAsOf()`): a summary from last week keeps its streak only if that week's goal was met; older ones show a streak of 0
- **High-fives:** one tap on a friend's streak or a workout (in the feed or on their page) (`kind` + `ref`), at most once each (unique index). Received ones are shown once behind the bell and marked seen when that page opens. The button (`HighFiveButton.tsx`) turns to "Sent" at the tap, before the server has answered, and goes back if the request fails
- **Friends page** (`/friends`): *This week* (`WeekTogether.tsx`), you and each friend with a ring towards their own weekly goal and their streak, in name order so it never reads as a ranking, and *Add friend*; then the feed. A friend's page (`/friends/<userId>`) shows streak, this month / all time, latest workout, records and achievements
- **Feed** (`FriendsFeed.tsx`): what friends did in the last 14 days (`FEED_DAYS`), by day: workouts (minutes, exercises, who with), new achievements and improved records. The API builds it from the published summaries (`apps/api/src/feed.ts`), after applying the privacy switches, and sends it as `feed` in `GET /api/friends`; `recentWorkouts` is not repeated in each friend's summary. It never reads friends' workout rows, so a friend shows up once their app has published
- **Notifications** (`/friends/notifications`, `FriendsNotifications.tsx`), behind the bell with the same count as the tab dot: workouts together, friend requests, shared routines, received high-fives and sent requests. Accepting turns the card into a confirmation that folds away after about two seconds (`Confirmed.tsx`; `useAccepted()` keeps the item in place after the server's list has dropped it); a failed answer leaves the card with an error. Adding a friend's workout is confirmed on the workout's own page. Without motion when the system asks for it
- **Bandwidth:** `GET /api/friends` is fetched when a friends page opens and when the app starts or returns to the foreground at most every 5 minutes; the tab dot uses the cheap `GET /api/friends/badge` (counts, plus the names of friends) on the same triggers. No polling. The last list is cached per user in `localStorage` so the pages work while the free API wakes up

### Shared routines

A user can share a routine with friends, who *subscribe* to it rather than getting a copy (issue #81; `apps/api/src/routine-shares.ts`, `apps/web/src/data/routine-shares.ts`, `apps/web/src/routines/ShareRoutineSheet.tsx` and `SharedRoutine.tsx`, schemas in `packages/shared/src/routine-share.ts`).

- **Friends only:** *Share with friends* in the routine editor (saved routines only) lists your friends; `POST /api/routine-shares` invites them (403 for anyone who isn't an accepted friend). Each invite pushes "Tim shared a routine with you" (friend notifications) and shows under *Shared routines* in the Friends page's notifications (`routineInvites` in `GET /api/friends`, counted in the tab dot) with Accept and Decline. Tapping it opens the routine read-only before answering (`RoutinePreview.tsx`, `GET /api/routine-shares/:id/preview`: only for the invited friend while the invite is pending, nothing is stored on the device). Sharing again after a share ended sends a new invite; sharing an open one does nothing
- **Subscription:** once accepted (`POST /api/routine-shares/:id/accept`), the routine's rows (name, settings, exercises, targets including weights, rest, notes, supersets, heavy/light scope) reach the friend through the normal sync pull and keep following the owner's edits. Accepting re-stamps the routine's `synced_at` so the friend's next incremental pull brings all of it. The owner's custom exercises used in it come in `sharedExercises`, and so do other users' custom exercises the friend has logged, so history keeps their names after a share ends; they are left out of the friend's library and exercise picker
- **Read-only for the friend:** shared rows keep the owner's `user_id`, are never dirty and never pushed; the server also ignores pushes that would change them or add exercises or targets under a routine the user doesn't own. In the app a friend's routine is listed after your own with "Shared by Anna"; the start sheet works as usual (prefill and per-session alternation use the friend's own workouts), and *Details* opens a read-only page with *Save as my own copy* (opens the editor with a new, independent copy) and *Unsubscribe*. "Log as" stays the friend's own setting
- **Ending:** the owner removes a friend in the share sheet (`DELETE /api/routine-shares/:id`), the friend unsubscribes (same endpoint), or the friendship ends (all their shares end). The ended share reaches both sides through sync; the friend's app then deletes that routine's rows locally. Workouts already done from it stay, and history keeps showing the routine name from the share (`routineNameFor()`)
- **MCP:** `list_routines` includes routines shared with the user, after their own, with `sharedBy` and `readOnly: true`; `update_routine` refuses them. There is no share tool; sharing happens in the app
- **Owner's view:** the share sheet shows who follows the routine and who hasn't answered yet, from the shares in Dexie (`routineShares`, written by sync pulls and the API answers). Sharing, accepting and ending need a connection

### Training together

Any friend can be tagged on a workout, and is then asked whether to add it to their own history (issues #82, #111 and #116; `apps/api/src/partners.ts`, `apps/web/src/data/partners.ts`, `workout/PartnerPicker.tsx`, `PartnerSession.tsx`, `friends/ReviewWorkout.tsx`, schemas in `packages/shared/src/partner.ts`). In code, "partner" is the tagged friend. There is no setup and no permission to give: consent is per workout. In these examples Tim logs and Anna is the friend.

- **Shared between the two:** sets (weight, reps, time, distance) and total lifted, only from workouts done together, meaning both have it in their history. **Never shared:** notes, RPE and body weight. Every endpoint checks the friendship on each call, so removing a friend ends access at once
- **Other friends** see who the last workout was with, next to its name: `lastWorkoutWith` in `GET /api/friends`, computed by the server (`trainedWith()`). Only once both have the workout, never someone who has turned off `share_profile`, and never any details. The two themselves read "with you"
- **Tagging:** a *With…* chip in the start sheet, the active workout and the workout detail page, for anyone with a friend and never preselected. On a finished workout it asks "Did you work out with a friend?" instead (`partner_user_id`, synced like the rest of the row, works offline). Friends are cached in `localStorage`. The name is a snapshot, so history keeps "with Anna" after a friendship ends
- **Logging for both on one phone:** *Log Anna's sets too* (the last choice is remembered on the device) gives each set a second line with her weight and reps (`partner_weight_kg`, `partner_reps`); set type, tick and rest timer are shared. Which fields are hers depends on the exercise type (`partnerFields()`): weight & reps, only reps, or only weight for carries; timed and distance work is the same for both and has no second line. Tagging someone else clears the numbers
- **Prefill** (`partnerPrefill()`, used by the app and the API): empty fields stand for her sets from the last workout together, else what she did on the set before when that differs from Tim, else Tim's own numbers. They are saved when the set is ticked
- **The question:** after a complete push (`more` not set), `askPartners()` adds a row to `partner_logged_workouts` for each finished, tagged workout and sends Anna one push, "Tim logged your workout together". Nothing is written to her account. The row makes sure she is asked once per workout; changing the tag asks the new friend instead. Until she answers, the question follows Tim's latest version, and it goes away if he deletes the workout, removes the tag or they stop being friends. It has no push when the workout started more than 24 hours ago, or while she is logging the same session herself. It shows in the Friends page's notifications (`workoutInvites`, counted in the tab dot) until answered
- **Her answer:** *Check and add* opens `/friends/workouts/<id>` with the suggested sets next to her own last time; she can change numbers and remove sets. Her app sends the answer (`POST /api/partners/invites/:workoutId`, first device wins) and then saves the workout to Dexie like any other, tagged with Tim, with the same times, variant, exercises and supersets. It keeps the routine only if she has it. *No thanks* adds nothing. Later edits by either of them never change the other's workout
- **Both logged it:** when both tagged each other, the workouts are simply linked and nothing is asked. When she has an untagged workout of her own that overlaps Tim's in time, she chooses: *Keep mine* (which is then tagged and linked), *Use Tim's* (soft-deletes her own, after a confirmation) or *Keep both*. The finish and workout pages point to the question when Tim logged her sets, and otherwise offer to add the tag: "Tim trained with you", *Add*
- **Linking:** two finished workouts are one session when each tags the other person and they started within 3 hours; the closest start wins. Checked in `POST /api/sync/push` for finished, tagged workouts (`linkWorkouts()`), after the rows are saved, and a failure never fails the push. Linking also closes an open question. A `partner_sessions` row counts only while both workouts exist and still tag each other
- **Combined total:** the finish page and workout detail ask `GET /api/partners/session?workoutId=` once the workout has synced and show "Together you lifted 12.4 t" (kg below a tonne), nothing when neither lifted any weight. Never a comparison between the two. Inserting the `partner_sessions` row claims one push to the person whose workout was there first ("You and Tim lifted 12.4 t together", friend notifications), none for a workout started more than 24 hours ago
- **Last time together:** with a friend tagged, exercise cards show "Anna last time: 3 × 8 @ 60 kg" (`formatSets()`): her working sets from the latest workout together with the exercise; in a heavy or light workout only the same variant (none counts as heavy). `GET /api/partners/:userId/last-sets` is called when the friend is tagged and when an exercise is added, for exercises not asked about yet, and kept in `meta` for that workout. It is never live; offline there is no line

## Notifications

Web Push to the installed Home Screen app on iPhone (iOS 16.4+) and to Android Chrome, installed or not (service worker + VAPID, no fees). Server-initiated delivery, so it doesn't break the no-polling rule (`apps/api/src/push.ts`, `notifications.ts`, `notify-rules.ts`; `apps/web/src/NotificationSettings.tsx`, `data/notifications.ts`, `public/push-sw.js`, imported into the generated service worker).

- **Settings → Notifications:** *Enable notifications* asks for permission from the tap (never on load), subscribes this device and registers it with its time zone (`POST /api/notifications/subscriptions`). In Safari on iPhone (not installed) it explains Add to Home Screen instead; Android Chrome needs no install. If the user blocks the permission, the hint names where to allow it again (iPhone: Settings → Notifications; Android: Chrome's site permissions, or Android Settings → Apps for the installed app). The first time, all three types turn on; each has its own switch (`PUT /api/notifications/settings`, stored on `profiles`, so they follow the account). *Turn off on this device* unsubscribes only this device. Everything is off until the user enables it

### Android

Platform differences live in `apps/web/src/device.ts` (user-agent check; anything that isn't Android keeps the iPhone wording).

- **Install:** the manifest (`id`, `start_url`, `scope` `/`, standalone, 192/512 and maskable icons) makes the app installable in Chrome. `install.ts` keeps Chrome's `beforeinstallprompt` (and suppresses its mini-infobar, which could pop up mid-workout); Settings then shows an *Install app* card above the menu whose button opens Chrome's install dialog. The event can be used once; the card hides after the dialog and on `appinstalled`. Safari never fires the event, so iPhone shows nothing there
- **Passkeys:** wording says "fingerprint" instead of "Face ID", and new passkeys are named "Android" instead of "iPhone"
- **Share:** the Web Share API (exercise link, invites, CSV export) works the same in Android Chrome
- **Friend requests:** a new request pushes "Anna wants to be friends on Liftlog" to the addressee; an accept (or a request that matches one from the other person) pushes to the requester. Sent in the background from the request handlers, so a slow push service never delays the answer. Tapping opens `/friends`
- **Scheduler:** `.github/workflows/notify.yml` runs hourly and calls `POST /api/jobs/notify` with `NOTIFY_JOB_SECRET` (a GitHub secret and a Render env var). The API works out each user's local time from `profiles.time_zone` and decides what is due. Windows run a few hours (18–21 for nudges, 17–21 for the summary) so a delayed or skipped run still delivers; `last_nudge_day` / `last_summary_week` are claimed with a conditional update before sending, so repeated runs send once. No Render cron job
- **Uptime alert:** the same hourly run has a `health` job (`scripts/check-health.sh`) that calls `GET /api/health`, retrying for about two minutes to allow a cold start. If the API still doesn't answer 200, the job fails with the HTTP status and Render's `x-render-routing` header in the log, and GitHub's failed-run email reaches the workflow's owner. Recovery is by hand (redeploy on Render). Added after the free instance once stayed down with `502 no-deploy` (issue #58)
- **Data:** nudges and the summary are computed from the published `ProfileSummary` (rolled forward with `summaryAsOf()` when it's from last week), never from workout history. The summary carries an optional `week` (volume, minutes, [PRs](#personal-records)) that the friends list strips, so friends never see weights or times
- **Nudges** (Wednesday and Saturday from 18:00 local): only when the goal is not yet met and still reachable (workouts left ≤ days left, today included), and either a streak is running or the workouts left are at least the days left. At most one a day, so at most two a week
- **Friday summary** (from 17:00 local), tapping opens [Your week](#your-week): leads with the week's workouts, then volume, time, PRs, the streak (only once this week's goal is met) and a new badge. **No shaming:** never a missed goal, a broken streak or a comparison with friends; a week without workouts gets a warm weekend message instead. Unit tests check the copy against a list of shaming words
- **Expired subscriptions** (404/410 from the push service) are soft-deleted; subscribing again revives the row
- **Config:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, optional `VAPID_SUBJECT` (defaults to `WEB_ORIGIN`) and `NOTIFY_JOB_SECRET` on Render. Without VAPID keys the API sends nothing and Settings says notifications aren't set up; without the secret the job endpoint answers 401 and the workflow skips
- The rest timer still uses no push (see Core features)

## Import from Hevy

Import workout history from Hevy's *Export Workouts* CSV (`apps/web/src/import/`, page `/import`, linked from Settings → Data). Runs entirely on the phone.

- **Parsing** (`hevy.ts`): RFC 4180 CSV reader; one row per set, grouped into workouts by start time + title and into exercise blocks whenever the exercise changes. Converts lbs and miles to kg and metres; reads set type, reps, duration, distance, RPE, supersets, exercise notes; workout title + description become the workout notes. A missing or invalid end time becomes start + 1 h. Unreadable rows are reported by line number
- **Exercise matching:** a curated alias table of common Hevy titles → library slugs (`hevy-aliases.ts`), then fuzzy token matching that weighs equipment and never adds a movement Hevy didn't name. Only confident matches import without asking; the rest are listed under *Check these* with suggestions, a search, or *leave out*. Choices are remembered per device in Dexie `meta` and reused on the next import
- **Writing:** all rows are written to Dexie in one transaction as finished workouts (without a routine or variant, except from a Liftlog export, see below), then synced normally (push is sent in batches of 500 rows). A workout that starts in the same minute as an existing one is skipped, so importing the same file twice is harmless

## Export data (CSV)

Settings → Data → *Export data* (`apps/web/src/export/`). Built on the phone from Dexie; no API endpoint and no server traffic.

- **Format:** Hevy's *Export Workouts* columns (`title` … `rpe`, local times as "15 Jan 2024, 10:00"), so the file works with tools that read Hevy exports and with our own importer, plus Liftlog columns at the end: `routine_name`, `variant`, `tracking_type`. One row per completed set of finished, non-deleted workouts, oldest first. UTF-8 with a BOM (for Excel), CRLF
- **Fields per tracking type:** only the exercise's (effective, per-user) tracking fields are filled, so a stale value from another type isn't exported. `title` is the routine name, else the first line of the notes, else "Workout"; `description` is the workout notes. Supersets are numbered from 0 per workout, as in Hevy
- **Round trip:** the importer recognises a Liftlog export by its `tracking_type` column and then uses `description` alone as the notes; exercise names that exactly match a library exercise (library before custom) are matched without asking. Re-importing into the same account skips every workout (same start minute). `variant` (heavy/light) is restored as is. `routine_name` links the workout to the user's routine with exactly that name (trimmed, case-sensitive; the most recently edited if several share it, deleted ones ignored); with no match the workout is imported without a routine, and no routines are ever created. The done screen says how many workouts were linked and how many had a routine name with no match
- **Delivery:** on touch devices that can share files, the Web Share API opens the share sheet (iOS: Save to Files, AirDrop…); elsewhere an `<a download>`. `<a download>` is avoided on iPhone because in the installed web app it opens a preview with no way back. The file is built when Settings → Data opens, so the tap can call `share()` while Safari still counts it as a user gesture; if the share is refused anyway, the next tap shares the already-built file

## Finished workout

The detail page (`/workouts/<id>`, `history/WorkoutDetail.tsx`) lists the exercises in the same style as a routine (`LoggedExercises.tsx`): what was done in words, warm-ups counted apart. Tapping one opens a table of its sets (with RPE if any was logged) and a link to the exercise's history; *Show all sets* opens them all.

## Save workout as routine

*Save as routine* on a logged workout's detail page opens the routine editor (`/routines/new?from=<workoutId>`) prefilled by `draftFromWorkout()` in `apps/web/src/data/routines.ts`: same exercises, order, supersets and exercise notes. Heavy targets come from what was done, warm-ups excluded and only completed sets if any were completed: number of sets, the most common reps (ties go to the higher number), the heaviest weight, the longest time and distance. Light targets are suggested from heavy. The name is the source routine's name + " (copy)", or the first line of the workout notes if it is short. Nothing is saved until the user saves the routine.

## Appearance (themes)

Settings → Appearance: System / Light / Dark (`apps/web/src/theme.ts`).

- A **per-device** preference in `localStorage` (`liftlog.theme`; no key = System), not synced
- An inline script in `apps/web/index.html` applies it before first paint to avoid a flash; it also sets the `theme-color` and iOS status bar style. While on System the app follows OS changes live
- Colours are theme tokens (CSS variables) toggled by a `light` class on `<html>`; dark is the default. Use the tokens (`bg`, `surface`, `fg`, `muted`, `accent`, …) rather than fixed colours in new UI
- **Menus and pickers are app-styled bottom sheets, never a native `<select>`** (issue #79; on iOS a select opens the system picker or context menu, which looks out of place). `apps/web/src/sheet.tsx`: `SheetSelect` is the trigger button plus its sheet, `MenuSheet` the grouped rows (optional icon, current choice checked and announced as `menuitemradio`, destructive rows red), `Sheet` the base panel with grab handle; it is portalled to `<body>`, slides up, and closes on backdrop tap, Escape, a choice, or a swipe down (issue #100: the panel follows the finger and closes past 96 px or a fast flick, else snaps back; starts from the handle or from content scrolled to the top, ignores inputs and sideways scrolls). Every bottom sheet in the app uses `Sheet`, so all of them swipe. e2e tests pick with `choose(scope, label, option)` from `e2e/helpers.ts`
- **No native `confirm` / `alert` / `prompt` either** (issue #98): `apps/web/src/dialog.tsx` has promise-based `confirmDialog` (title, message, confirm label, `destructive` = red button), `alertDialog` and `promptDialog`, shown as an `alertdialog` sheet by `<DialogHost />` in `main.tsx`; one at a time, backdrop tap or Escape cancels. ESLint (`no-alert`, and a rule against JSX `<select>`) enforces both in `apps/web/src`. e2e tests that need to accept them call `autoConfirm(page)`

## Backlog

Planned work lives in GitHub issues, not in this file.

## Hosting

- `render.yaml` Blueprint: Static Site for `apps/web`, Web Service (free) for `apps/api`
- `DATABASE_URL` points to Neon; migration to Render Postgres later = `pg_dump`/`pg_restore` + env var change
- API cold start (~1 min after 15 min idle) is acceptable because logging is local-first
- The postgres.js pool closes idle connections after 20 s (`idle_timeout` in `packages/db/src/client.ts`). Open connections would keep the Neon compute awake for as long as the Render instance runs; closing them lets Neon suspend 5 min after the last query, which keeps the hourly notify job well inside the free 100 CU-hours a month
- Set a bandwidth alert in the Render dashboard
- The static site rewrites `/api/*` to the API service, so the browser only ever talks to one origin. This keeps auth cookies first-party (Safari blocks cross-site cookies) and lets passkeys use the web origin
- Migrations run in CI, not on boot: GitHub Actions applies them to a Neon branch copied from prod on every PR, and to prod (plus the library seed if empty) on push to `main`. Render services use `autoDeployTrigger: checksPass`, so new code deploys only after the database is migrated. Migrations must be backward compatible with the code currently running (expand first, remove columns in a later release)
- Neon branches: `main` = prod, `dev` = shared local development, `preview/pr-<n>` = created and deleted by CI
- Every `uses:` in `.github/workflows/` is pinned to a full commit SHA with the version as a trailing comment, so a moved tag can't run new code with access to `NEON_API_KEY`. Dependabot (`.github/dependabot.yml`) opens one grouped weekly PR to bump the pins
- Library exercise IDs are UUIDv5 of the free-exercise-db id, so they are stable across re-seeds

## Auth flow

- **Admins** (`ADMIN_EMAILS`, set in the Render dashboard) see *Invite friends* under Profile: invite by email (stored in `invites`, emailed via Resend when configured, otherwise a share text), see who joined, remove pending invites. Removing an invite never deletes an account
- Who may sign up = `ADMIN_EMAILS` ∪ `ALLOWED_EMAILS` ∪ active invites

- First sign-in: magic link to an allowlisted email (`ALLOWED_EMAILS`); non-invited emails get no mail and cannot create an account
- After the first sign-in the app offers to set up a passkey (Face ID); later sign-ins use the passkey
- **Staying signed in when the API is unreachable:** the last signed-in user (id, email, name) is kept in `localStorage` (`session.ts`). If the session check fails (offline, the free Render instance asleep or returning 502, any 5xx) the app opens with that user and works from Dexie, with a "Can't reach Liftlog right now" line at the top; only a successful "no session" answer from the API shows the sign-in screen. Sign out clears the cached user and reloads. Sign-in errors caused by a 5xx or network failure say the server can't be reached instead of "Passkey sign-in failed"

## MCP server (Claude integration)

Remote MCP server at `/api/mcp` (Streamable HTTP, stateless), so Claude can help build routines and analyse training data.

- **Auth:** OAuth 2.1 via Better Auth (`@better-auth/mcp` + `jwt`): dynamic client registration and Client ID Metadata Documents, PKCE, JWT access tokens bound to the MCP resource. Discovery at `/.well-known/oauth-protected-resource/api/mcp` and `/.well-known/oauth-authorization-server/api/auth` (proxied from the static site like `/api`)
- **Pages:** `/oauth/login` (Face ID or magic link, then resumes authorization) and `/oauth/consent` (plain-language scopes, Allow/Deny)
- **Scopes:** `liftlog:read` (required), `liftlog:write` (write tools only appear when granted)
- **Read tools:** `search_exercises`, `get_exercise`, `list_workouts`, `get_workout`, `get_exercise_progress` (same metrics as the app), `training_summary` (sets per muscle and per [muscle group](#muscle-distribution), frequency, volume, heavy vs light, body weight change: first and last weigh-in in the period), `list_body_weights` (newest first, date range, at most 400, default 60), `list_routines`
- **Write tools:** `create_routine`, `update_routine` (heavy/light targets; light suggested from heavy when omitted; `onlyOn` limits an exercise to heavy or light days, `setList` plans warm-ups, rep ranges and sets that differ; both returned by `list_routines`), `log_workout` (add a finished workout the user forgot to log). No delete tools
- Reads use the synced server copy; writes stamp `synced_at`, so the phone picks them up on its next sync
- **Same rules as the app:** tools read each exercise by the user's own *Log as* type (`exercise_prefs`, newest row wins; `effectiveTracking()` in `packages/shared`), and working sets, volume and set labels come from `packages/shared` (`sets.ts`, `format.ts`; labels in the spelled-out style, e.g. "warmup 60 kg × 8 @RPE 6"). `create_routine`/`update_routine` and `log_workout` build their rows with the same pure builders as the app (`buildRoutineRows`, `buildWorkoutRows` in `packages/shared/src/rows.ts`: superset numbering, variant scope, suggested light targets, set defaults); only storage (Dexie vs Drizzle, soft-deleting replaced rows, `synced_at`) differs
- **Bandwidth:** tool results are compact JSON sent once (no duplicate structured content), capped at ~48 kB; `list_workouts` returns at most 30 workouts (default 10)
- **Disconnect:** Profile → Connected apps lists OAuth consents; Disconnect deletes the consent and revokes the app's tokens. Every MCP request checks the consent, so access stops immediately even for unexpired JWTs
