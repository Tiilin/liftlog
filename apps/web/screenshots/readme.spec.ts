import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { choose, openActivity, openRoutines, openWods, setMeta } from "../e2e/helpers";
import { GEAR, type SharedTree, type TrainingProfile, type WodLevel } from "@liftlog/shared";
import { dailyWod } from "../src/data/daily-wod";
import { wodAt } from "../src/data/wod-levels";
import { buildDemoRows, FREE_EXERCISE_DB, loadLibrary, NOW } from "./demo-data";

const OUT = fileURLToPath(new URL("../../../docs/screenshots/", import.meta.url));
mkdirSync(OUT, { recursive: true });

const user = { id: "demo", email: "alex@example.com", name: "Alex", emailVerified: true, createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z" };

/** `shares`: routine shares for the demo user, built from the demo rows (routine ids are generated). */
async function demo(page: Page, opts: { shares?: (rows: ReturnType<typeof buildDemoRows>) => unknown[]; partner?: boolean; notifications?: boolean; wod?: boolean; noPlaces?: boolean; training?: Partial<TrainingProfile> | null; now?: Date; years?: boolean } = {}) {
  const library = await loadLibrary();
  const rows = buildDemoRows(library);
  if (opts.years) earlierYears(rows, library);
  if (!opts.noPlaces) trainAtTheGym(rows);
  if (opts.training !== null) {
    const profile: TrainingProfile = { sports: ["strength", "running"], focus: "general", aim: "further", yogaAim: null, levels: { strength: "advanced", running: "intermediate" }, season: null, days: 4, routines: {}, ...opts.training };
    rows.trainingProfiles!.push({ id: "00000000-0000-4000-8000-0000000b1001", userId: user.id, profile, createdAt: user.createdAt, updatedAt: user.createdAt, deletedAt: null });
  }
  if (opts.wod) await wodApi(page, rows);
  const shares = opts.shares?.(rows) ?? [];
  await page.clock.install({ time: opts.now ?? NOW });
  // Exercise images come from jsDelivr in the app; serve the same files from GitHub here.
  await page.route("https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/**", async (r) => {
    const path = new URL(r.request().url()).pathname.split("/exercises/")[1];
    const res = await fetch(`${FREE_EXERCISE_DB}/exercises/${path}`);
    await r.fulfill({ status: res.status, contentType: "image/jpeg", body: Buffer.from(await res.arrayBuffer()) });
  });
  await page.route("**/api/sync/push", (r) => r.fulfill({ json: { applied: 0, skipped: 0 } }));
  await page.route("**/api/sync/pull*", (r) => {
    const since = new URL(r.request().url()).searchParams.get("since");
    const changes = since ? Object.fromEntries(Object.keys(rows).map((k) => [k, []])) : rows;
    return r.fulfill({ json: { changes, cursor: NOW.toISOString(), more: false, shares: since ? [] : shares } });
  });
  await page.route("**/api/profile/settings", (r) => r.fulfill({ json: { weeklyGoal: 3, shareProfile: true, shareRecords: true } }));
  await page.route("**/api/profile/summary", (r) => r.fulfill({ status: 204 }));
  await page.route("**/api/friends/badge", (r) => r.fulfill({ json: { incoming: 0, highFives: 0, ...(opts.partner ? { partners: [{ userId: "f1", name: "Sam" }, { userId: "f2", name: "Robin" }] } : {}) } }));
  if (opts.partner) await partnerApi(page, library);
  await page.route("**/api/friends", (r) => r.fulfill({ json: friends(library, opts.notifications) }));
  await page.route("**/api/connected-apps", (r) => r.fulfill({ json: { apps: [] } }));
  await page.route("**/api/me", (r) => r.fulfill({ json: { id: user.id, email: user.email, name: user.name, isAdmin: false, avatarHash: AVATAR_HASH } }));
  // Made-up profile pictures (abstract shapes, no real people).
  await page.route("**/api/avatars/*/*", (r) => {
    const id = new URL(r.request().url()).pathname.split("/")[3]!;
    return r.fulfill({ contentType: "image/jpeg", body: readFileSync(new URL(`./avatars/${id}.jpg`, import.meta.url)) });
  });
  const session = { id: "s1", userId: user.id, token: "t", expiresAt: "2027-03-01T00:00:00Z", createdAt: user.createdAt, updatedAt: user.createdAt };
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: { session, user } }));
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: [{ id: "p1" }] }));
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: library, version: "2026-12-01T00:00:00.000Z" } }));
}

/** Two years behind the usual weeks, for the trees: a year of running and yoga, then more and more lifting. */
function earlierYears(rows: ReturnType<typeof buildDemoRows>, library: Awaited<ReturnType<typeof loadLibrary>>) {
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${`e${++n}`.padStart(12, "0")}`;
  const add = (start: Date, slug: string, variant: "heavy" | "light" | null, set: Record<string, unknown>) => {
    const at = new Date(start.getTime() + 45 * 60_000).toISOString();
    const own = { createdAt: at, updatedAt: at, deletedAt: null, userId: user.id };
    const [workoutId, workoutExerciseId] = [id(), id()];
    rows.workouts!.push({ id: workoutId, routineId: null, variant, startedAt: start.toISOString(), finishedAt: at, notes: null, ...own });
    rows.workoutExercises!.push({ id: workoutExerciseId, workoutId, exerciseId: library.find((e) => e.slug === slug)!.id, position: 0, notes: null, supersetGroup: null, ...own });
    rows.workoutSets!.push({ id: id(), workoutExerciseId, position: 0, setType: "normal", weightKg: null, reps: null, durationSeconds: null, distanceM: null, rpe: null, completedAt: at, ...own, ...set });
  };
  for (let week = 1; week <= 95; week++) {
    if (week % 11 === 0) continue; // a week off
    const day = (d: number) => new Date(2026, 8, 14 + d - week * 7, 18);
    const lifts = day(0).getFullYear() === 2026 ? 2 + (week % 2) : week % 3 === 0 ? 1 : 0;
    for (let i = 0; i < lifts; i++) add(day(i * 2), "Barbell_Squat", week % 2 ? "heavy" : "light", { weightKg: 60, reps: 5 });
    for (let i = 0; i < (lifts > 1 ? week % 2 : 2); i++) add(day(1 + i * 4), "Running_Outdoor", null, { distanceM: 6000, durationSeconds: 2100 });
    if (week % 4 === 0) add(day(6), "Yoga_Childs_Pose", null, { durationSeconds: 60 });
  }
}

/** A made-up tree for a friend: a year from some week on, and what every week of it had. */
const friendTree = (year: number, weeks: number, week: (i: number) => SharedTree["rings"][number]): SharedTree => ({ year, rings: Array.from({ length: weeks }, (_, i) => (i % 14 === 9 ? {} : week(i))) });

/** A made-up gym, where all the workouts were. */
function trainAtTheGym(rows: ReturnType<typeof buildDemoRows>) {
  const id = "00000000-0000-4000-8000-0000000a1001";
  const at = user.createdAt;
  rows.places!.push({ id, userId: user.id, name: "Nordic Gym", kind: "gym", gear: [...GEAR], dumbbells: null, kettlebells: null, barKg: 20, platesKg: [25, 20, 15, 10, 5, 2.5, 1.25], maxBarKg: null, createdAt: at, updatedAt: at, deletedAt: null });
  for (const w of rows.workouts!) w.placeId = id;
}

/** Training with Sam and Robin: made-up sets and total from a workout done together. */
async function partnerApi(page: Page, library: Awaited<ReturnType<typeof loadLibrary>>) {
  const last: Record<string, Record<string, [number, number][]>> = {
    f1: {
      "Barbell_Bench_Press_-_Medium_Grip": [[72.5, 5], [72.5, 5], [72.5, 5], [72.5, 5]],
      Bent_Over_Barbell_Row: [[65, 8], [65, 8], [65, 6]],
    },
    f2: { "Barbell_Bench_Press_-_Medium_Grip": [[50, 8], [50, 8], [50, 7], [50, 7]] },
  };
  await page.route("**/api/partners/*/last-sets*", (r) =>
    r.fulfill({
      json: {
        exercises: Object.entries(last[new URL(r.request().url()).pathname.split("/")[3]!]!).map(([slug, sets]) => ({
          exerciseId: library.find((e) => e.slug === slug)!.id,
          tracking: "weight_reps",
          sets: sets.map(([weightKg, reps]) => ({ setType: "normal", weightKg, reps, durationSeconds: null, distanceM: null })),
        })),
      },
    }),
  );
  const bench = library.find((e) => e.slug === "Barbell_Bench_Press_-_Medium_Grip")!;
  const row = library.find((e) => e.slug === "Bent_Over_Barbell_Row")!;
  const completedAt = "2026-12-17T07:10:00.000Z";
  const suggested = (e: typeof bench, sets: [number, number][]) => ({
    exerciseId: e.id, name: e.name, tracking: "weight_reps", supersetGroup: null,
    sets: sets.map(([weightKg, reps]) => ({ setType: "normal", weightKg, reps, durationSeconds: null, distanceM: null, completedAt })),
  });
  await page.route("**/api/partners/invites/*", (r) =>
    r.fulfill({
      json: {
        id: "00000000-0000-4000-8000-0000000f0003", fromName: "Sam", from: { userId: "f1", name: "Sam" }, startedAt: "2026-12-17T07:00:00.000Z", finishedAt: "2026-12-17T08:00:00.000Z",
        variant: null, routineId: null, theirs: { exercises: 2, sets: 7 }, mine: null,
        exercises: [suggested(bench, [[72.5, 5], [72.5, 5], [72.5, 5], [72.5, 5]]), suggested(row, [[65, 8], [65, 8], [65, 8]])],
      },
    }),
  );
  await page.route("**/api/partners/session*", (r) => r.fulfill({ json: { linked: { userId: "f1", name: "Sam", volumeKg: 4870 }, suggestion: null } }));
}

/** The day's WOD the last two days, and what Sam and Robin did today: all made up. */
async function wodApi(page: Page, rows: ReturnType<typeof buildDemoRows>) {
  const done = (day: string, level: WodLevel, seconds: number, reps = 0) => {
    const w = wodAt(dailyWod(day), level);
    const timed = w.format === "time";
    return { ...w, day, result: { seconds: timed ? seconds : w.minutes! * 60, rounds: timed ? 0 : w.format === "emom" ? w.minutes! : 7, reps: timed ? 0 : reps, parts: null, splits: [] } };
  };
  for (const [i, day] of ["2026-12-15", "2026-12-16"].entries()) {
    const at = `${day}T11:00:00.000Z`;
    rows.workouts!.push({ id: `00000000-0000-4000-8000-0000000d000${i}`, userId: user.id, routineId: null, variant: null, startedAt: at, finishedAt: `${day}T11:12:00.000Z`, notes: null, wod: done(day, "rx", 640), createdAt: at, updatedAt: at, deletedAt: null });
  }
  await page.route("**/api/wods/days/*", (r) =>
    r.fulfill({ json: { friends: [
      { userId: "f1", name: "Sam", avatarHash: AVATAR_HASH, wod: done("2026-12-17", "rx", 551, 24), streak: 5 },
      { userId: "f2", name: "Robin", avatarHash: AVATAR_HASH, wod: done("2026-12-17", "intermediate", 604, 9), streak: 2 },
    ] } }),
  );
}

const AVATAR_HASH = "0a1b2c3d4e5f6a7b";

const friends = (library: Awaited<ReturnType<typeof loadLibrary>>, notifications = false) => ({
  friends: [
    { userId: "f1", name: "Sam", avatarHash: AVATAR_HASH, updatedAt: "2026-12-17T07:00:00.000Z", givenHighFives: [], summary: {
      weekStart: "2026-12-14", weeklyGoal: 4, thisWeek: 3, streak: 9, workoutsThisMonth: 11, totalWorkouts: 164,
      lastWorkout: { id: "00000000-0000-4000-8000-0000000f0001", day: "2026-12-17", label: "Push" },
      achievements: { unlocked: 18, total: 40, recent: [] }, records: [],
      trees: [
        friendTree(2024, 34, (i) => ({ swimming: 2, ...(i % 3 ? {} : { light: 1 }) })),
        friendTree(2025, 52, (i) => (i % 2 ? { cycling: 2, light: 1 } : { cycling: 1, running: 1 })),
        friendTree(2026, 51, (i) => (i === 50 ? { heavy: 3 } : i % 2 ? { heavy: 3 } : { light: 3, ...(i % 4 ? {} : { crossfit: 1 }) })),
      ] }, workoutsTogether: 6, lastWorkoutWith: "Robin" },
    { userId: "f2", name: "Robin", avatarHash: AVATAR_HASH, updatedAt: "2026-12-16T19:00:00.000Z", givenHighFives: [], summary: {
      weekStart: "2026-12-14", weeklyGoal: 3, thisWeek: 1, streak: 4, workoutsThisMonth: 6, totalWorkouts: 58,
      lastWorkout: { id: "00000000-0000-4000-8000-0000000f0002", day: "2026-12-16", label: "Legs" },
      achievements: { unlocked: 9, total: 40, recent: [] }, records: [],
      trees: [friendTree(2026, 51, (i) => (i === 50 ? { running: 1 } : { running: 2, ...(i % 3 ? {} : { yoga: 1 }) }))] } },
  ],
  incoming: notifications ? [{ id: "00000000-0000-4000-8000-0000000c0001", name: "Kim", email: "kim@example.com", createdAt: "2026-12-17T06:00:00.000Z" }] : [],
  outgoing: [],
  highFives: notifications ? [{ id: "00000000-0000-4000-8000-0000000c0002", fromName: "Sam", kind: "streak", createdAt: "2026-12-17T07:30:00.000Z" }] : [],
  cheers: notifications ? [{ id: "00000000-0000-4000-8000-0000000c0003", fromName: "Robin", cheer: "together", createdAt: "2026-12-17T07:40:00.000Z" }] : [],
  routineInvites: notifications ? [LEG_DAY] : [],
  feed: feed(library),
});

const LEG_DAY = {
  id: "00000000-0000-4000-8000-0000000a0002", routineId: "00000000-0000-4000-8000-0000000e0001", routineName: "Leg day", ownerId: "f2", ownerName: "Robin", friendId: user.id, friendName: user.name,
  createdAt: "2026-12-16T19:00:00.000Z", acceptedAt: null, endedAt: null, updatedAt: "2026-12-16T19:00:00.000Z",
};

/** Two days of made-up news from Sam and Robin. */
function feed(library: Awaited<ReturnType<typeof loadLibrary>>) {
  const exercise = (slug: string) => {
    const e = library.find((x) => x.slug === slug)!;
    return { exerciseId: e.id, name: e.name };
  };
  const done = (slug: string, i: number) => ({ ...exercise(slug), sets: i < 2 ? 4 : 3 });
  return [
    { kind: "workout", time: "06:45", place: { name: "Nordic Gym", kind: "gym" }, highFives: [{ userId: "f2", name: "Robin", avatarHash: AVATAR_HASH }, { userId: "f4", name: "Noa" }], id: "00000000-0000-4000-8000-0000000f0001", userId: "f1", day: "2026-12-17", label: "Push", minutes: 58, trainedWith: "Robin", exercises: ["Barbell_Bench_Press_-_Medium_Grip", "Standing_Military_Press", "Incline_Dumbbell_Press", "Side_Lateral_Raise", "Triceps_Pushdown"].map(done) },
    { kind: "workout", time: "18:30", place: { name: "Home", kind: "home" }, id: "00000000-0000-4000-8000-0000000f0002", userId: "f2", day: "2026-12-16", label: "Legs", minutes: 64, exercises: ["Barbell_Squat", "Romanian_Deadlift", "Leg_Press", "Standing_Calf_Raises"].map(done) },
    { kind: "record", id: "r1", userId: "f2", day: "2026-12-16", ...exercise("Barbell_Squat"), weightKg: 95, reps: 5 },
  ];
}

const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}${name}.png` });

async function open(page: Page, path = "/", opts: Parameters<typeof demo>[1] = {}) {
  await demo(page, opts);
  // Wait on the Workout tab for the first sync to land in Dexie, then open the page.
  await page.goto("/");
  await page.getByRole("button", { name: /Yesterday/ }).first().waitFor();
  if (path !== "/") await page.goto(path);
  await page.getByRole("navigation", { name: "Main" }).waitFor();
  await page.waitForLoadState("networkidle");
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
}

test("workout tab and starting a heavy/light routine", async ({ page }) => {
  await open(page);
  await settle(page);
  await shot(page, "workout");
  await page.getByRole("button", { name: "Start workout", exact: true }).click();
  await page.getByRole("dialog", { name: "Start workout", exact: true }).getByRole("button", { name: /^Sessions/ }).waitFor();
  await settle(page);
  await shot(page, "start-workout");
  await page.keyboard.press("Escape");
  await openRoutines(page);
  await page.getByRole("button", { name: /^Upper, suggested/ }).click();
  await settle(page);
  await page.waitForTimeout(1000);
  await shot(page, "start-routine");
});

test("logging a workout: rewards, rest timer and plate calculator", async ({ page }) => {
  await open(page);
  await openRoutines(page);
  await page.getByRole("button", { name: /^Upper, suggested/ }).click();
  await page.getByRole("button", { name: /^Start (heavy|light) workout/ }).click();
  const bench = page.getByRole("table", { name: "Barbell Bench Press - Medium Grip sets" });
  await bench.waitFor();
  await page.clock.fastForward("14:12");
  await bench.getByRole("button", { name: /^Complete set/ }).first().click();
  await page.getByRole("button", { name: "Barbell Bench Press - Medium Grip: today's goal" }).click();
  await settle(page);
  await shot(page, "next-step");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await bench.getByLabel("Weight in kg").nth(1).fill("100");
  await bench.getByRole("button", { name: "Plates for set 1" }).click();
  await page.getByRole("dialog", { name: "Plates" }).waitFor();
  await settle(page);
  await shot(page, "plates");
  await page.getByRole("dialog", { name: "Plates" }).getByRole("button", { name: "Done" }).click();
  await bench.getByLabel("Reps").nth(1).fill("5");
  await bench.getByRole("button", { name: "Complete set 1" }).click();
  await bench.getByLabel("Reps").nth(2).fill("6");
  await bench.getByRole("button", { name: "Complete set 2" }).click();
  await page.clock.fastForward("00:41");
  await settle(page);
  await shot(page, "logging");
  await page.getByRole("timer", { name: "Rest timer" }).getByRole("button", { name: /Skip|Close/ }).click();
  await page.getByLabel("Barbell Bench Press - Medium Grip options").click();
  await page.getByRole("dialog", { name: "Barbell Bench Press - Medium Grip options" }).waitFor();
  await settle(page);
  await shot(page, "exercise-menu");
});

test("a workout of the day", async ({ page }) => {
  await open(page, "/", { wod: true });
  await openWods(page);
  await page.getByText("Robin").waitFor();
  await settle(page);
  await shot(page, "wod");
  await page.getByRole("button", { name: /^Fran/ }).click();
  await page.getByRole("radio", { name: "Intermediate" }).click();
  await settle(page);
  await shot(page, "wod-level");
  await page.goBack();
  await page.getByRole("button", { name: /^Cindy/ }).last().click();
  await page.getByRole("radio", { name: "Rx" }).click();
  await page.getByRole("button", { name: "Start Cindy" }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  for (let i = 1; i <= 9; i++) {
    await page.clock.fastForward(70_000 + i * 1500);
    await page.getByRole("button", { name: `Round ${i} done` }).click();
  }
  await page.clock.fastForward(24_000);
  await settle(page);
  await shot(page, "wod-clock");
});

test("a run against the clock", async ({ page }) => {
  await demo(page);
  await page.goto("/");
  await openActivity(page, "Run");
  await page.getByRole("button", { name: "Start clock" }).click();
  await page.getByRole("timer", { name: "Elapsed time" }).waitFor();
  await page.clock.fastForward("48:30");
  await page.getByText(/^48:3\d$/).waitFor();
  await shot(page, "activity-clock");
  await page.getByRole("button", { name: "Stop" }).click();
  const sheet = page.getByRole("dialog", { name: "Run done" });
  await sheet.getByLabel("Seconds").fill("30");
  await sheet.getByLabel("Distance (km)").fill("9.2");
  await sheet.getByText("5:16 /km").waitFor();
  await shot(page, "activity-result");
});

test("a pool swim counted in lengths", async ({ page }) => {
  await demo(page);
  await page.goto("/");
  await openActivity(page, "Pool swim");
  await page.getByRole("button", { name: "Start clock" }).click();
  await page.getByRole("timer", { name: "Elapsed time" }).waitFor();
  await page.clock.fastForward("38:05");
  await page.getByRole("button", { name: "Stop" }).click();
  const sheet = page.getByRole("dialog", { name: "Pool swim done" });
  await sheet.getByRole("radio", { name: "Lengths" }).click();
  await sheet.getByLabel("Seconds").fill("5");
  await sheet.getByRole("textbox", { name: "Lengths" }).fill("70");
  await sheet.getByText("2:11 /100 m").waitFor();
  await shot(page, "swim-result");
});

test("activities from a Garmin watch", async ({ page }) => {
  await demo(page);
  const activity = (id: string, slug: string, startedAt: string, durationSeconds: number, distanceM: number) => ({ id, slug, startedAt, durationSeconds, distanceM, avgHeartRate: 150, climbM: 60 });
  const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
  const activities = [activity("1", "Running_Outdoor", day(1), 2710, 8240), activity("2", "Bicycling", day(3), 4320, 31200), activity("3", "Trail_Running_Walking", day(6), 3480, 9100)];
  await page.route("**/api/garmin", (r) => r.fulfill({ json: { status: "on", auto: true, started: false, activities } }));
  await page.goto("/settings/garmin");
  await page.getByRole("button", { name: "Add 3 activities" }).waitFor();
  await settle(page);
  await shot(page, "garmin");
});

test("finish page after a workout", async ({ page }) => {
  await open(page);
  await openRoutines(page);
  await page.getByRole("button", { name: /^Upper, suggested/ }).click();
  await page.getByRole("button", { name: /^Start (heavy|light) workout/ }).click();
  await page.getByRole("table", { name: "Barbell Bench Press - Medium Grip sets" }).waitFor();
  await page.clock.fastForward("52:00");
  // The first two exercises a little heavier than last time; the rest are left out.
  const timer = page.getByRole("timer", { name: "Rest timer" });
  for (const name of ["Barbell Bench Press - Medium Grip", "Bent Over Barbell Row"]) {
    const table = page.getByRole("table", { name: `${name} sets` });
    const weights = table.getByLabel("Weight in kg");
    for (let i = 0; i < (await weights.count()); i++) {
      const kg = Number((await weights.nth(i).inputValue()) || (await weights.nth(i).getAttribute("placeholder")));
      if (kg) await weights.nth(i).fill(String(kg + 2.5));
    }
    const labels = await table.getByRole("button", { name: /^Complete set/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!));
    for (const label of labels) {
      await table.getByRole("button", { name: label, exact: true }).click();
      await table.getByRole("button", { name: label.replace("Complete", "Undo"), exact: true }).waitFor();
      if (await timer.count()) await timer.getByRole("button", { name: /Skip|Close/ }).click();
    }
  }
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "Finish workout" }).click();
  await page.getByRole("dialog", { name: "Workout complete" }).waitFor();
  await page.waitForTimeout(1800);
  await shot(page, "finish");
  await page.getByRole("dialog", { name: "Workout complete" }).getByRole("region", { name: "Muscles trained" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await settle(page);
  await shot(page, "muscle-map");
  await page.getByRole("button", { name: "Done", exact: true }).evaluate((el) => el.scrollIntoView({ block: "end" }));
  await settle(page);
  await shot(page, "stretch-offer");
});

test("routine editor with heavy and light days", async ({ page }) => {
  await open(page);
  await openRoutines(page);
  await page.getByRole("button", { name: /^Lower, suggested/ }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await settle(page);
  await page.mouse.wheel(0, 250);
  await settle(page);
  await shot(page, "routine-editor");
});

test("a week from a few answers", async ({ page }) => {
  await open(page, "/", { training: null });
  await page.getByRole("button", { name: /^Get a training plan/ }).click();
  for (const sport of [/^Strength/, /^Running/]) await page.getByRole("checkbox", { name: sport }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  await shot(page, "training-questions");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /^Strength/ }).click();
  await page.getByRole("button", { name: /^Build muscle/ }).click();
  await page.getByRole("button", { name: /^Get faster/ }).click();
  await page.getByRole("radiogroup", { name: "Strength" }).getByRole("radio", { name: "A lot" }).click();
  await page.getByRole("radiogroup", { name: "Running" }).getByRole("radio", { name: "Some" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /gym/i }).first().click();
  await page.getByRole("radio", { name: "4 days" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("heading", { level: 1, name: "Your plan is ready" }).waitFor();
  await settle(page);
  await shot(page, "training");
});

test("a skier's year", async ({ page }) => {
  await demo(page, { now: new Date("2026-10-14T18:00:00+02:00"), training: { sports: ["skiing"], focus: null, aim: "faster", levels: { skiing: "advanced" }, days: 5 } });
  await page.goto("/");
  await page.getByRole("button", { name: "Nice!" }).click();
  await page.getByRole("region", { name: "Up next" }).getByRole("button", { name: "Your plan" }).click();
  await page.getByRole("region", { name: "Your year" }).waitFor();
  await settle(page);
  await shot(page, "training-year");
});

test("training for a race, and what the plan is based on", async ({ page }) => {
  const id = "00000000-0000-4000-8000-0000000c1001";
  await open(page, `/goals/${id}`, { training: { sports: ["running", "strength"], goals: [{ id, sport: "running", distanceM: 21_098, name: "Spring half", date: "2027-05-15", targetSeconds: 7200, createdOn: "2026-12-14", startM: 6000 }] } });
  await page.getByRole("region", { name: "Countdown" }).waitFor();
  await settle(page);
  await shot(page, "race-goal");
  await page.goto("/training");
  await page.getByRole("button", { name: /^What the plan is based on/ }).click();
  await settle(page);
  await page.waitForTimeout(500);
  await shot(page, "plan-evidence");
});

test("a strength plan at home", async ({ page }) => {
  await open(page, "/", { noPlaces: true, training: null });
  await page.getByRole("button", { name: /^Get a training plan/ }).click();
  await page.getByRole("checkbox", { name: /^Strength/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /^Build muscle/ }).click();
  await page.getByRole("radio", { name: "Some" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: /^Home/ }).click();
  await page.getByRole("switch", { name: /^Bench/ }).click();
  await page.getByRole("switch", { name: /^Dumbbells/ }).click();
  const weights = page.getByRole("group", { name: "Dumbbells in kg" });
  for (const kg of [6, 10, 16]) await weights.getByRole("button", { name: `${kg} kg`, exact: true }).click();
  await weights.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await settle(page);
  await shot(page, "place");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("radio", { name: "3 days" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("region", { name: "Your week" }).getByRole("listitem").first().getByRole("button").click();
  await page.waitForTimeout(800);
  await shot(page, "program-day");
  await page.getByRole("button", { name: /^Swap / }).nth(1).click();
  await settle(page);
  await page.waitForTimeout(500);
  await shot(page, "program-swap");
});

test("guided yoga", async ({ page }) => {
  await open(page);
  await page.route("https://cdn.jsdelivr.net/gh/Tiilin/liftlog@*/apps/web/voice/*", (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: readFileSync(new URL(`../voice/${r.request().url().split("/").at(-1)}`, import.meta.url)) }));
  await openRoutines(page);
  await page.getByRole("button", { name: /^Guided yoga/ }).click();
  await page.getByRole("button", { name: "Start yoga" }).waitFor();
  await settle(page);
  await page.waitForTimeout(500);
  await shot(page, "yoga-options");
  await page.getByRole("button", { name: "Start yoga" }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  const pose = page.getByRole("heading", { level: 1, name: "Triangle Pose" });
  for (let i = 0; i < 40 && !(await pose.isVisible()); i++) {
    await page.getByRole("button", { name: "Skip this pose" }).click();
    await page.waitForTimeout(100);
  }
  await pose.waitFor();
  // Past the way in, and settled in the pose.
  await page.clock.runFor(30_000);
  await shot(page, "guided-yoga");
});

test("stretching after a workout", async ({ page }) => {
  await open(page);
  await page.route("https://cdn.jsdelivr.net/gh/Tiilin/liftlog@*/apps/web/voice/*", (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: readFileSync(new URL(`../voice/${r.request().url().split("/").at(-1)}`, import.meta.url)) }));
  await openRoutines(page);
  await page.getByRole("button", { name: /^Lower, suggested/ }).click();
  await page.getByRole("button", { name: /^Start (heavy|light) workout/ }).click();
  await page.getByRole("table", { name: "Barbell Squat sets" }).waitFor();
  const timer = page.getByRole("timer", { name: "Rest timer" });
  for (let i = 0; i < 40 && (await page.getByRole("button", { name: /^Complete set/ }).count()); i++) {
    await page.getByRole("button", { name: /^Complete set/ }).first().click();
    await page.waitForTimeout(100);
    if (await timer.count()) await timer.getByRole("button", { name: /Skip|Close/ }).click();
  }
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("dialog", { name: "Workout complete" }).waitFor();
  await page.getByRole("button", { name: "See the stretches" }).click();
  await page.getByRole("button", { name: "Start stretching" }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  await page.getByRole("heading", { level: 1, name: "Calf stretch" }).waitFor();
  await page.clock.runFor(20_000);
  await shot(page, "stretching");
});

test("a powerlifting session", async ({ page }) => {
  await open(page);
  await page.getByRole("main").getByRole("button", { name: "Sessions", exact: true }).click();
  await page.getByRole("button", { name: /^Powerlifting/ }).click();
  const start = page.getByRole("dialog").first();
  await start.getByRole("radio", { name: "Squat" }).click();
  await start.getByRole("radio", { name: "3 reps" }).click();
  await start.getByRole("region", { name: "Today" }).getByText(/kg × 3/).waitFor();
  await settle(page);
  await page.waitForTimeout(500);
  await shot(page, "powerlifting");
  await start.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "Done, next: Squat" }).click();
  const sets = page.getByRole("table", { name: "Barbell Squat sets" });
  for (let left = 4; left > 0; left--) {
    await sets.getByRole("button", { name: "Complete set W" }).first().click();
    await expect(sets.getByRole("button", { name: "Complete set W" })).toHaveCount(left - 1);
  }
  await sets.getByRole("button", { name: "Complete set 1", exact: true }).click();
  const effort = page.getByRole("radiogroup", { name: "How many more could you have done?" });
  await effort.getByRole("radio", { name: "2" }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await effort.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await settle(page);
  await page.waitForTimeout(500);
  await shot(page, "back-off-sets");
});

const MEET = { id: "00000000-0000-4000-8000-0000000c2001", name: "Spring Open", lifts: "all" as const, first: false };
const LIFTER = { sports: ["strength" as const], focus: "powerlifting" as const, levels: { strength: "advanced" as const } };

test("training for a powerlifting meet", async ({ page }) => {
  await open(page, `/goals/meet/${MEET.id}`, { training: { ...LIFTER, meets: [{ ...MEET, date: "2027-03-06", createdOn: "2026-12-07" }] } });
  await page.getByRole("region", { name: "Your attempts" }).waitFor();
  await settle(page);
  await page.waitForTimeout(500);
  await shot(page, "meet");
});

test("the day of a powerlifting meet", async ({ page }) => {
  await open(page, `/goals/meet/${MEET.id}`, { training: { ...LIFTER, meets: [{ ...MEET, date: "2026-12-17", createdOn: "2026-10-05", tries: { squat: [{ kg: 140, good: true, feel: "right" }, { kg: 147.5, good: true, feel: "right" }] } }] } });
  await page.getByRole("region", { name: "Next attempt" }).waitFor();
  await settle(page);
  await shot(page, "meet-day");
});

test("a session around the WOD, and a circuit", async ({ page }) => {
  await open(page);
  const openSessions = () => page.getByRole("main").getByRole("button", { name: "Sessions", exact: true }).click();
  await openSessions();
  await page.getByRole("button", { name: /^Functional fitness/ }).click();
  const start = page.getByRole("dialog", { name: "Start Functional fitness" });
  await start.getByRole("radio", { name: "60 min" }).click();
  await settle(page);
  await page.waitForTimeout(500);
  await shot(page, "session-start");
  await start.getByRole("button", { name: "Start workout" }).click();
  await page.clock.fastForward("08:00");
  for (let i = 0; i < 4 && !(await page.getByRole("table").count()); i++) {
    await page.getByRole("button", { name: /^Done, next/ }).click();
    await page.waitForTimeout(400);
  }
  await settle(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await shot(page, "session");
  await page.getByRole("button", { name: "Discard workout" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard workout" }).click();

  await openRoutines(page);
  await page.getByRole("button", { name: /^Core in ten minutes/ }).click();
  await page.getByRole("dialog", { name: /^Start Core/ }).getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "Start circuit" }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.clock.fastForward(9000);
  await page.waitForTimeout(500);
  await shot(page, "circuit");
});

test("sharing a routine with friends", async ({ page }) => {
  await open(page, "/", {
    shares: (rows) => {
      const lower = rows.routines!.find((r) => r.name === "Lower")!;
      const base = { routineId: lower.id, routineName: "Lower", ownerId: user.id, ownerName: user.name, createdAt: "2026-12-10T18:00:00.000Z", endedAt: null, updatedAt: "2026-12-10T18:00:00.000Z" };
      return [{ ...base, id: "00000000-0000-4000-8000-0000000a0001", friendId: "f1", friendName: "Sam", acceptedAt: "2026-12-10T19:00:00.000Z" }];
    },
  });
  await openRoutines(page);
  await page.getByRole("button", { name: /^Lower, suggested/ }).click();
  await page.getByRole("button", { name: "Share with friends" }).click();
  await page.getByRole("dialog", { name: "Share Lower" }).getByText("Following this routine").waitFor();
  await settle(page);
  await shot(page, "share-routine");
});

test("training together", async ({ page }) => {
  await open(page, "/", { partner: true });
  await openRoutines(page);
  await page.getByRole("button", { name: /^Upper, suggested/ }).click();
  await page.getByLabel("Training with", { exact: true }).click();
  await page.getByRole("dialog", { name: "Training with" }).getByRole("checkbox", { name: "Sam" }).click();
  await page.getByRole("dialog", { name: "Training with" }).getByRole("checkbox", { name: "Robin" }).click();
  await page.getByRole("dialog", { name: "Training with" }).getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: /^Start (heavy|light) workout/ }).click();
  await page.getByText("Sam last time").first().waitFor();
  await page.getByText("Robin last time").first().waitFor();
  await page.getByRole("button", { name: /: today's goal$/ }).first().waitFor();
  await page.clock.fastForward("04:12");
  await settle(page);
  await shot(page, "train-together");

  await page.getByRole("switch", { name: "Log Sam's sets too" }).click();
  await page.getByRole("switch", { name: "Log Robin's sets too" }).click();
  const bench = page.getByRole("table", { name: /Bench Press.* sets/ }).first();
  await bench.getByLabel("Robin's reps").first().waitFor();
  await bench.getByLabel("Sam's reps").nth(1).fill("6");
  await bench.getByRole("button", { name: "Complete set 1" }).click();
  await bench.getByRole("button", { name: "Complete set 2" }).click();
  await settle(page);
  await shot(page, "log-for-friend");

  await page.getByRole("timer", { name: "Rest timer" }).getByRole("button", { name: "Skip" }).click();
  await page.goto("/friends/workouts/00000000-0000-4000-8000-0000000f0003");
  await page.getByRole("button", { name: "Add to my history" }).waitFor();
  await settle(page);
  await shot(page, "review-workout");
});

test("exercise library and progress", async ({ page }) => {
  await open(page, "/exercises");
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "library");
  await page.getByRole("button", { name: "Create exercise" }).click();
  const editor = page.getByRole("dialog", { name: "New exercise" });
  await editor.getByLabel("Exercise name").fill("Belt squat");
  await choose(editor, "Equipment", "Machine");
  for (const [row, muscles] of [["Main muscles", ["Quadriceps", "Glutes"]], ["Also worked", ["Adductors"]]] as const) {
    await editor.getByRole("button", { name: new RegExp(`^${row}`) }).click();
    const sheet = page.getByRole("dialog", { name: row });
    for (const m of muscles) await sheet.getByRole("button", { name: m, exact: true }).click();
    await sheet.getByRole("button", { name: "Done" }).click();
  }
  await settle(page);
  await shot(page, "create-exercise");
  await editor.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "Calisthenics" }).click();
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "library-calisthenics");
  // Paused in the hold, so the picture is the same every time.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: /^Front Lever Lats/ }).click();
  await settle(page);
  await shot(page, "exercise-animation");
  await page.emulateMedia({ reducedMotion: null });
  await page.getByRole("button", { name: "Exercises" }).first().click();
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "Pregnancy" }).click();
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "library-pregnancy");
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "Yoga" }).click();
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "library-yoga");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByPlaceholder("Search exercise").fill("tree pose");
  await page.getByRole("button", { name: /^Tree Pose/ }).click();
  await settle(page);
  await shot(page, "yoga-animation");
  await page.emulateMedia({ reducedMotion: null });
  await page.getByRole("button", { name: "Exercises" }).first().click();
  await page.getByPlaceholder("Search exercise").fill("");
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "All" }).click();
  await page.getByPlaceholder("Search exercise").fill("squat");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: /^Barbell Squat/ }).first().click();
  await settle(page);
  await shot(page, "exercise");
  await page.emulateMedia({ reducedMotion: null });
  await page.getByRole("region", { name: "History" }).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70));
  await settle(page);
  await shot(page, "progress");
});

test("profile, statistics, calendar and achievements", async ({ page }) => {
  await open(page, "/profile");
  await settle(page);
  await shot(page, "profile");
  const goals = page.getByRole("region", { name: "Goals" });
  await goals.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70));
  await settle(page);
  await shot(page, "goals");
  await page.getByRole("tab", { name: "Activities" }).click();
  await settle(page);
  await shot(page, "activities");
  await page.goto("/my-exercises");
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "my-exercises");
  await page.goto("/body-weight");
  await page.getByRole("radio", { name: "Year" }).click();
  await settle(page);
  await shot(page, "body-weight");
  await page.goto("/statistics");
  await settle(page);
  await shot(page, "statistics");
  await page.goto("/achievements");
  await settle(page);
  await shot(page, "achievements");
  await page.goto("/friends");
  await settle(page);
  await shot(page, "friends");
  await page.getByRole("article", { name: "Sam: Push" }).getByRole("button", { name: "Push", exact: true }).click();
  await settle(page);
  await shot(page, "friend-workout");
  await page.goto("/friends");
  await page.getByRole("button", { name: /^Robin: / }).click({ delay: 700 });
  await page.getByRole("radio", { name: "I'm rooting for you" }).click();
  await settle(page);
  await shot(page, "cheer");
});

test("trees: one's own, and a friend's with earlier years", async ({ page }) => {
  await open(page, "/tree", { years: true });
  await page.waitForTimeout(1600);
  await shot(page, "tree");
  await page.goto("/calendar");
  await page.waitForTimeout(1500);
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Week before" }).click();
    await page.waitForTimeout(500);
  }
  await shot(page, "tree-weeks");
  await page.getByRole("button", { name: "Show the whole week" }).press("Enter");
  await page.waitForTimeout(500);
  await shot(page, "tree-week");
  await page.goto("/friends/f1");
  await page.getByRole("region", { name: "Sam's trees" }).waitFor();
  await settle(page);
  await shot(page, "friend-tree");
});

test("friends' notifications", async ({ page }) => {
  await open(page, "/friends/notifications", { notifications: true });
  await page.getByRole("button", { name: "Accept Leg day" }).waitFor();
  await settle(page);
  await shot(page, "friends-notifications");
});

test("dark theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "/profile");
  await settle(page);
  await shot(page, "profile-dark");
  await page.goto("/history");
  await settle(page);
  await page.getByRole("button", { name: /Yesterday/ }).first().click();
  const exercises = page.getByRole("region", { name: "Exercises" });
  await exercises.getByRole("button", { name: /^Barbell Squat/ }).click();
  await exercises.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 24));
  await settle(page);
  await shot(page, "workout-detail-dark");
});

test("notifications in Settings", async ({ page }) => {
  // Service workers are blocked here, so stand in for an installed Home Screen app with push turned on.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    Object.defineProperty(Notification, "permission", { get: () => "granted", configurable: true });
    const sub = { endpoint: "https://web.push.apple.com/demo" };
    Object.defineProperty(ServiceWorkerContainer.prototype, "ready", {
      get: () => Promise.resolve({ pushManager: { getSubscription: async () => sub } }),
      configurable: true,
    });
  });
  await page.route("**/api/notifications/config", (r) => r.fulfill({ json: { publicKey: "BDemoKey" } }));
  await page.route("**/api/notifications/settings", (r) =>
    r.fulfill({ json: { friends: true, nudges: true, summary: true, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } }),
  );
  await open(page, "/settings/notifications");
  await page.getByRole("switch", { name: "Friday summary" }).waitFor();
  await settle(page);
  await shot(page, "notifications");
});

test("settings menu and workout settings", async ({ page }) => {
  await open(page, "/settings");
  await page.getByRole("navigation", { name: "Settings" }).waitFor();
  await settle(page);
  await shot(page, "settings");
  await page.getByRole("button", { name: /^Workouts/ }).click();
  await page.getByLabel("Default rest timer").waitFor();
  await settle(page);
  await shot(page, "settings-workouts");
});

test("what's new after an update", async ({ page }) => {
  await open(page);
  // Service workers are blocked here: play the first install and then a new build taking over.
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) navigator.serviceWorker.dispatchEvent(new Event("controllerchange"));
  });
  await page.getByRole("button", { name: "Update", exact: true }).waitFor();
  await settle(page);
  await shot(page, "update");
  await setMeta(page, "news.seen", JSON.stringify(["set-by-set", "friends-feed", "workout-page", "muscle-map", "finish-page"]));
  await page.reload();
  await page.getByRole("dialog", { name: "What's new" }).waitFor();
  await settle(page);
  await shot(page, "whats-new");
});

test("your week", async ({ page }) => {
  await open(page, "/week");
  await page.getByRole("region", { name: "Highlight" }).waitFor();
  await settle(page);
  await shot(page, "week");
});

test("signing in with a code, invites and the account", async ({ page }) => {
  const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`;
  await page.route("**/api/invites", (r) =>
    r.fulfill({
      json: {
        canInvite: true,
        maxPending: 5,
        invites: [
          { id: "00000000-0000-4000-8000-0000000000a1", email: "robin@example.com", createdAt: at(17), joinedAt: null },
          { id: "00000000-0000-4000-8000-0000000000a2", email: "kim@example.com", createdAt: at(15), joinedAt: null },
          { id: "00000000-0000-4000-8000-0000000000a3", email: "sam@example.com", createdAt: at(10), joinedAt: at(11) },
        ],
      },
    }),
  );
  await open(page, "/settings/friends");
  await page.getByRole("region", { name: "Invite friends" }).waitFor();
  await settle(page);
  await shot(page, "invite-friends");

  const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  const device = (id: string, userAgent: string, day: number) => ({ id, userAgent, signedInAt: at(1), lastActiveAt: at(day), current: id === "d1" });
  await page.route("**/api/me/devices", (r) =>
    r.fulfill({ json: { devices: [device("d1", `${iPhone} Mobile/15E148`, 17), device("d2", `${iPhone} Version/26.0 Mobile/15E148 Safari/604.1`, 12), device("d3", `${iPhone} Mobile/15E148`, 3)] } }),
  );
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: [{ id: "p1", name: "iPhone · liftlog.lindb.se", createdAt: at(1) }] }));
  await page.goto("/settings/account");
  await page.getByRole("list", { name: "Devices" }).waitFor();
  await settle(page);
  await shot(page, "account");

  await page.goto("/settings/account/delete");
  await page.getByRole("button", { name: "Delete my account" }).waitFor();
  await settle(page);
  await shot(page, "delete-account");

  await page.route("**/api/auth/get-session", (r) => r.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.route("**/api/auth/email-otp/send-verification-otp", (r) => r.fulfill({ json: { success: true } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Email me a code instead" }).click();
  await page.getByPlaceholder("you@example.com").fill("alex@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from the email").fill("4829");
  await settle(page);
  await shot(page, "sign-in-code");

  await page.route("**/api/auth/invitation?*", (r) => r.fulfill({ json: { email: "robin@example.com", inviterName: "Alex" } }));
  await page.goto(`/join/${"a".repeat(43)}`);
  await page.getByRole("heading", { name: "Alex invited you" }).waitFor();
  await settle(page);
  await shot(page, "join");
});
