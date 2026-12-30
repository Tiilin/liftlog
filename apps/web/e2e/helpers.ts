import type { Locator, Page } from "@playwright/test";

export const ex = (n: number, name: string, muscle: string, equipment: string | null) => ({
  id: `00000000-0000-5000-8000-${String(n).padStart(12, "0")}`,
  slug: name.replace(/\W+/g, "_"),
  name,
  primaryMuscles: [muscle],
  secondaryMuscles: ["triceps"],
  equipment,
  category: "strength",
  level: "beginner",
  force: "push",
  mechanic: "compound",
  instructions: ["Lie on the bench.", "Lower the bar to your chest.", "Press it back up."],
  imagePaths: [],
  trackingType: "weight_reps",
  isCustom: false,
  ownerId: null,
  updatedAt: "2026-12-17T20:56:00.000Z",
  deletedAt: null,
});

const exercises = [
  ex(1, "Barbell Bench Press - Medium Grip", "chest", "barbell"),
  ex(2, "Dumbbell Bench Press", "chest", "dumbbell"),
  ex(3, "Barbell Squat", "quadriceps", "barbell"),
  { ...ex(4, "Plank", "abdominals", null), trackingType: "duration" },
];

const SYNC_TABLES = ["routines", "routineExercises", "routineExerciseTargets", "workouts", "workoutExercises", "workoutSets", "exercisePrefs", "bodyWeights", "exerciseGoals", "places", "wods", "trainingProfiles"];

/** In-memory stand-in for the sync API (same semantics: LWW on updatedAt, server cursor). Share one between pages to simulate two devices. */
export function createSyncStore() {
  const rows = new Map<string, { table: string; row: { id: string; updatedAt: string }; syncedAt: number }>();
  let clock = Date.parse("2026-01-01T00:00:00Z");
  return {
    rows,
    async install(page: Page) {
      await page.route("**/api/sync/push", async (route) => {
        type Pushed = { id: string; updatedAt: string }[];
        const { changes, ownExercises = [] } = route.request().postDataJSON() as { changes: Record<string, Pushed>; ownExercises?: Pushed };
        let applied = 0;
        for (const table of [...SYNC_TABLES, "ownExercises"]) {
          for (const row of table === "ownExercises" ? ownExercises : (changes[table] ?? [])) {
            const cur = rows.get(row.id);
            if (cur && cur.row.updatedAt >= row.updatedAt) continue;
            rows.set(row.id, { table, row: { ...row, userId: "u1" } as typeof row, syncedAt: ++clock });
            applied++;
          }
        }
        await route.fulfill({ json: { applied, skipped: 0, tables: [...SYNC_TABLES, "ownExercises"] } });
      });
      await page.route("**/api/sync/pull*", async (route) => {
        const since = new URL(route.request().url()).searchParams.get("since");
        const sinceN = since ? Date.parse(since) : 0;
        const { ownExercises, ...changes }: Record<string, unknown[]> = Object.fromEntries([...SYNC_TABLES, "ownExercises"].map((t) => [t, []]));
        for (const r of rows.values()) if (r.syncedAt > sinceN) (r.table === "ownExercises" ? ownExercises! : changes[r.table]!).push(r.row);
        await route.fulfill({ json: { changes, ownExercises, cursor: new Date(clock).toISOString(), more: false } });
      });
    },
  };
}

/** In-memory stand-in for /api/profile (settings + published summary) with empty friends. */
export function createSocialApi() {
  const api = {
    settings: { weeklyGoal: 3, shareProfile: true, shareRecords: true },
    summaries: [] as Record<string, unknown>[],
    settingsPuts: [] as Record<string, unknown>[],
    async install(page: Page) {
      await page.route("**/api/profile/settings", async (r) => {
        if (r.request().method() === "PUT") {
          api.settings = r.request().postDataJSON() as typeof api.settings;
          api.settingsPuts.push(api.settings);
        }
        await r.fulfill({ json: api.settings });
      });
      await page.route("**/api/profile/summary", async (r) => {
        api.summaries.push(r.request().postDataJSON() as Record<string, unknown>);
        await r.fulfill({ status: 204 });
      });
      await page.route("**/api/friends/badge", (r) => r.fulfill({ json: { incoming: 0, highFives: 0 } }));
      await page.route("**/api/friends", (r) => r.fulfill({ json: { friends: [], incoming: [], outgoing: [], highFives: [] } }));
    },
  };
  return api;
}

export async function signedIn(page: Page, syncStore = createSyncStore(), social = createSocialApi()) {
  await syncStore.install(page);
  await social.install(page);
  await page.route("**/api/connected-apps", (r) => r.fulfill({ json: { apps: [] } }));
  // Push not configured unless a test sets up /api/notifications itself (later routes win).
  await page.route("**/api/notifications/config", (r) => r.fulfill({ json: { publicKey: null } }));
  await page.route("**/api/notifications/settings", (r) => r.fulfill({ json: { friends: false, nudges: false, summary: false, timeZone: null } }));
  await page.route("**/api/me", (r) => r.fulfill({ json: { id: "u1", email: "tim@example.com", name: "Tim", isAdmin: false, avatarHash: null } }));
  await page.route("**/api/garmin", (r) => r.fulfill({ json: { status: "off", auto: true, started: false, activities: [] } }));
  const user = { id: "u1", email: "tim@example.com", name: "Tim", emailVerified: true, createdAt: "2026-12-17T00:00:00Z", updatedAt: "2026-12-17T00:00:00Z" };
  const session = { id: "s1", userId: "u1", token: "t", expiresAt: "2027-03-01T00:00:00Z", createdAt: "2026-12-17T00:00:00Z", updatedAt: "2026-12-17T00:00:00Z" };
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: { session, user } }));
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: [{ id: "p1" }] }));
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises, version: "2026-12-17T20:56:00.000Z" } }));
}


const openTab = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name }).click();

/** From the sign-in page to the email field: straight there, or past the invitation on a phone that is new to Crosscut. */
export async function askByEmail(page: Page) {
  const invited = page.getByRole("button", { name: "I have an invitation" });
  const direct = page.getByRole("button", { name: "Email me a code instead" });
  await invited.or(direct).waitFor();
  if (await direct.isVisible()) return direct.click();
  await invited.click();
  await page.getByRole("button", { name: "I can't find my invitation" }).click();
}

/** The Workout page's own button: there when no workout is in progress. */
export const startButton = (page: Page) => page.getByRole("button", { name: "Start workout", exact: true });

export async function startEmptyWorkout(page: Page) {
  await startButton(page).click();
  await page.getByRole("dialog", { name: "Start workout", exact: true }).getByRole("button", { name: /^Empty workout/ }).click();
}

/** Workout → Routines. */
export async function openRoutines(page: Page) {
  await openTab(page, "Workout");
  await page.getByRole("main").getByRole("button", { name: "Routines", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Routines" }).waitFor();
}

/** From the Routines page: the editor for a new routine of the strength kind. */
export async function newStrengthRoutine(page: Page) {
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByRole("list", { name: "Routine", exact: true }).getByRole("button", { name: /^Strength/ }).click();
  await page.getByPlaceholder("e.g. Legs").waitFor();
}

/** Start workout → Cardio, and the sheet for one activity. */
export async function openActivity(page: Page, activity: string) {
  await startButton(page).click();
  await page.getByRole("button", { name: /^Cardio/ }).click();
  await page.getByRole("dialog", { name: "Cardio", exact: true }).getByRole("button", { name: new RegExp(`^${activity}`) }).click();
}

/** Routines → Today's WOD. */
export async function openWods(page: Page) {
  await openRoutines(page);
  await page.getByRole("button", { name: /^Today's WOD/ }).click();
  await page.getByRole("heading", { level: 1, name: "WOD" }).waitFor();
}

/** Workout → Exercises. */
export async function openExercises(page: Page) {
  await openTab(page, "Workout");
  await page.getByRole("main").getByRole("button", { name: "Exercises", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Exercises" }).waitFor();
}

/**
 * Log one finished workout of Barbell Squat with the given [kg, reps] sets via the UI. Closes the
 * finish page afterwards unless `keepFinishPage` is set.
 */
export async function logSquatWorkout(page: Page, sets: [string, string][], { keepFinishPage = false, beforeFinish }: { keepFinishPage?: boolean; beforeFinish?: () => Promise<void> } = {}) {
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const table = page.getByRole("table", { name: "Barbell Squat sets" });
  // Its first set is written just after the picker closes; counting before that would add an extra set.
  await table.getByLabel("Reps").first().waitFor();
  for (const [i, [kg, reps]] of sets.entries()) {
    if ((await table.getByLabel("Reps").count()) <= i) await page.getByRole("button", { name: "+ Add set" }).click();
    await table.getByLabel("Weight in kg").nth(i).fill(kg);
    await table.getByLabel("Reps").nth(i).fill(reps);
    await page.getByRole("button", { name: `Complete set ${i + 1}` }).click();
    // The rest starts just after the set is saved. Wait for it: a late one would cover the page after finishing.
    const timer = page.getByRole("timer", { name: "Rest timer" });
    await timer.getByRole("button", { name: /Skip|Close/ }).click();
    await timer.waitFor({ state: "detached" });
  }
  await beforeFinish?.();
  await page.getByRole("button", { name: "Finish" }).click();
  await startButton(page).waitFor();
  if (!keepFinishPage) await dismissCelebration(page);
}

/**
 * Finishing a workout opens the finish page (Rewards on), which also shows new achievements;
 * with Rewards off they get the popup instead. Close whichever appears so the test can carry on.
 */
export async function dismissCelebration(page: Page) {
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  const closed = await finish
    .getByRole("button", { name: "Done" })
    .click({ timeout: 2500 })
    .then(() => true, () => false);
  if (closed) {
    await finish.waitFor({ state: "detached" });
    return;
  }
  await page
    .getByRole("dialog", { name: "Achievement unlocked" })
    .getByRole("button", { name: "Nice!" })
    .click({ timeout: 2500 })
    .catch(() => {});
}

/** Reads a device-local setting (Dexie `meta`) as stored; undefined when not set. */
export function getMeta(page: Page, key: string): Promise<string | undefined> {
  return page.evaluate(
    (key) =>
      new Promise<string | undefined>((resolve, reject) => {
        const req = indexedDB.open("liftlog");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const get = req.result.transaction("meta").objectStore("meta").get(key);
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            req.result.close();
            resolve((get.result as { value?: string } | undefined)?.value);
          };
        };
      }),
    key,
  );
}

/** Achievement ids this device has stored as already celebrated. */
export async function seenAchievementIds(page: Page): Promise<string[]> {
  const raw = await getMeta(page, "achievements.seen");
  return raw ? ((JSON.parse(raw) as { ids?: string[] }).ids ?? []) : [];
}

/** Opens the app's bottom sheet behind the button labelled `label` (in `scope`) and taps `option`. */
export async function choose(scope: Page | Locator, label: string, option: string) {
  await scope.getByLabel(label, { exact: true }).click();
  const page = "page" in scope ? scope.page() : scope;
  const sheet = page.getByRole("dialog", { name: label, exact: true });
  await sheet.getByRole("menuitemradio", { name: option, exact: true }).or(sheet.getByRole("menuitem", { name: option, exact: true })).click();
  await sheet.waitFor({ state: "detached" });
}

/** Tick or untick friends in the "With…" sheet and close it. */
export async function tagFriends(scope: Page | Locator, label: "Training with" | "Trained with", ...names: string[]) {
  await scope.getByLabel(label, { exact: true }).click();
  const page = "page" in scope ? scope.page() : scope;
  const sheet = page.getByRole("dialog", { name: label, exact: true });
  for (const name of names) await sheet.getByRole("checkbox", { name, exact: true }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached" });
}

/** Accepts the app's confirm/alert sheets (dialog.tsx) whenever one is in the way. */
export async function autoConfirm(page: Page) {
  await page.addLocatorHandler(page.getByRole("alertdialog"), (d) => d.locator('button[type="submit"]').click());
}

/** Writes a device-local setting (Dexie `meta`) behind the app's back; it shows after the next load. */
export function setMeta(page: Page, key: string, value: string): Promise<void> {
  return page.evaluate(
    (row) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("liftlog");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction("meta", "readwrite");
          tx.objectStore("meta").put(row);
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
        };
      }),
    { key, value },
  );
}
