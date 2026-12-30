import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, createSyncStore, ex, newStrengthRoutine, openRoutines, signedIn, startEmptyWorkout } from "./helpers";

const library = [
  ex(1, "Barbell Bench Press - Medium Grip", "chest", "barbell"),
  ex(3, "Barbell Squat", "quadriceps", "barbell"),
  { ...ex(4, "Plank", "abdominals", null), trackingType: "duration" },
  { ...ex(5, "Pushups", "chest", "body only"), trackingType: "reps_only" },
  { ...ex(6, "Dead Bug", "abdominals", "body only"), trackingType: "reps_only" },
  { ...ex(7, "Side Bridge", "abdominals", "body only"), trackingType: "duration" },
];

async function open(page: Page, store = createSyncStore()) {
  await autoConfirm(page);
  await signedIn(page, store);
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: library, version: "2026-12-17T20:56:00.000Z" } }));
  await page.goto("/");
  return store;
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name }).click();
const rowsOf = (store: ReturnType<typeof createSyncStore>, table: string) => [...store.rows.values()].filter((r) => r.table === table).map((r) => r.row as unknown as Record<string, unknown>);

async function openSessions(page: Page) {
  await tab(page, "Workout");
  await page.getByRole("main").getByRole("button", { name: "Sessions", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sessions" })).toBeVisible();
}
async function addExercise(page: Page, name: RegExp) {
  await button(page, "+ Add exercises").click();
  const picker = page.getByRole("dialog", { name: "Add exercises" });
  await picker.getByRole("button", { name }).first().click();
  await button(page, "Add 1 exercise").click();
}
/** A new part of a kind, from the sheet behind the button. */
async function addPart(page: Page, name: RegExp) {
  await button(page, /^\+ Add (a|another) part/).click();
  await page.getByRole("dialog", { name: "Add a part" }).getByRole("button", { name }).click();
}

test("a session follows its routines: build it, change a routine, do it and see it on another phone", async ({ page, browser }) => {
  const store = await open(page);
  await openRoutines(page);
  await newStrengthRoutine(page);
  await page.getByPlaceholder("e.g. Legs").fill("Upper");
  await addExercise(page, /^Barbell Bench Press/);
  await button(page, "Save").click();

  await openSessions(page);
  await button(page, "+ New session").click();
  await expect(button(page, "Save")).toBeDisabled();
  await page.getByLabel("Session name").fill("Tuesday mix");
  await addPart(page, /^Upper/);
  await addPart(page, /^Circuit/);
  await addExercise(page, /^Pushups/);
  await page.getByRole("radio", { name: "By reps" }).click();
  await button(page, "Done").click();
  await addPart(page, /^Cool-down/);
  const parts = page.getByRole("list", { name: "Parts" }).getByRole("listitem");
  await expect(parts).toHaveText([/^Upper/, /^Circuit/, /^Cool-down/]);
  await button(page, "Save").click();

  // Another name on the routine is another name in the session.
  await openRoutines(page);
  await button(page, /^Upper/).click();
  await page.getByRole("dialog", { name: "Start Upper" }).getByRole("button", { name: "Edit" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Bench day");
  await button(page, "Save").click();
  await openSessions(page);
  await button(page, /^Tuesday mix/).click();
  const start = page.getByRole("dialog", { name: "Start Tuesday mix" });
  await start.getByRole("checkbox", { name: "Cool-down" }).click();
  await expect(start).toContainText("2 parts");
  await expect(start.getByRole("checkbox", { name: "Bench day" })).toBeChecked();
  await start.getByRole("button", { name: "Start workout" }).click();

  await page.getByLabel("Weight in kg").first().fill("80");
  await page.getByLabel("Reps", { exact: true }).first().fill("5");
  await page.getByLabel("Reps", { exact: true }).nth(1).fill("6");
  await button(page, /^Done, next: Circuit/).click();
  // Done ticks what was left, with the numbers in the fields.
  await expect.poll(() => rowsOf(store, "workoutSets").filter((s) => s.completedAt && !s.deletedAt).map((s) => s.reps)).toEqual(expect.arrayContaining([5, 6]));
  await button(page, "Start circuit").click();
  await button(page, /Tap when done/).click();
  await button(page, "Stop circuit").click();
  await button(page, "Finish").click();
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByRole("region", { name: "What you did" })).toContainText("Bench day");
  await finish.getByRole("button", { name: "Done" }).click();

  await expect.poll(() => (rowsOf(store, "workouts")[0]?.session as { name: string } | undefined)?.name).toBe("Tuesday mix");
  await expect.poll(() => rowsOf(store, "workouts")[0]?.finishedAt).toBeTruthy();
  const other = await (await browser.newContext()).newPage();
  await open(other, store);
  await other.getByRole("region", { name: "Recent workouts" }).getByRole("button", { name: /Tuesday mix/ }).click();
  await expect(other.getByRole("region", { name: "Bench day" })).toContainText("80");
  await expect(other.getByRole("region", { name: "Circuit" })).toContainText("Pushups");
  await other.context().close();
});

test("a part is swiped or removed out of a session, and brought back in its place", async ({ page }) => {
  await open(page);
  await openSessions(page);
  await button(page, "+ New session").click();
  await addPart(page, /^Warm-up/);
  await addPart(page, /^Cool-down/);
  await addPart(page, /^WOD/);
  const parts = page.getByRole("list", { name: "Parts" }).getByRole("listitem");
  await expect(parts).toHaveCount(3);

  const box = (await button(page, "Edit Warm-up").boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const y = box.y + box.height / 2;
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  await touch("touchStart", 330);
  for (let x = 300; x >= 30; x -= 30) await touch("touchMove", x);
  await touch("touchEnd");
  await expect(button(page, "Edit Warm-up")).toHaveCount(0);
  await button(page, "Undo delete warm-up").click();
  await expect(parts.first()).toContainText("Warm-up");
});

test("a circuit on the clock beeps through its rounds and is saved as sets", { tag: "@android" }, async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-27T12:00:00") });
  const store = await open(page);
  await openRoutines(page);
  await button(page, /^Core in ten minutes/).click();
  await page.getByRole("dialog", { name: /^Start Core/ }).getByRole("button", { name: "Start workout" }).click();
  await button(page, "Start circuit").click();
  const now = page.getByRole("region", { name: "Now" });
  await button(page, "Skip").click(); // the countdown
  await expect(now).toContainText("Plank");
  // A reload in the middle keeps the place.
  await button(page, "Pause").click();
  await expect(button(page, "Go on")).toBeVisible(); // saved, so a reload can't be ahead of it
  await page.reload();
  await expect(now).toContainText("Plank");
  await button(page, "Go on").click();
  await page.clock.fastForward(20 * 60_000);
  await expect(page.getByRole("region", { name: "All parts done" })).toBeVisible();
  await button(page, "Finish").click();
  await page.getByRole("dialog", { name: "Workout complete" }).getByRole("button", { name: "Done" }).click();
  // Three rounds of the moves the library has.
  await expect.poll(() => rowsOf(store, "workoutSets").filter((s) => s.completedAt && !s.deletedAt).length).toBeGreaterThanOrEqual(9);
});

test("a ready-made session: choose the time, open every part, and do its WOD", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-27T12:00:00") });
  const store = await open(page);
  await openSessions(page);
  await button(page, /^Functional fitness/).click();
  const start = page.getByRole("dialog", { name: "Start Functional fitness" });
  await start.getByRole("radio", { name: "45 min" }).click();
  await start.getByRole("checkbox", { name: "Warm-up" }).click();
  await start.getByRole("button", { name: "Start workout" }).click();

  const open_ = page.getByRole("main").getByRole("button", { expanded: true });
  await expect(open_).toHaveCount(1);
  await button(page, "Open all").click();
  await expect(open_).not.toHaveCount(1);
  await button(page, "Close all").click();
  await expect(open_).toHaveCount(0);
  await button(page, "Open all").click();
  await button(page, "Change").click();
  await page.getByRole("menuitemradio", { name: /^Grace/ }).click();
  await button(page, "Start Grace").click();
  await button(page, "Start now").click();
  await page.clock.fastForward(200_000);
  await button(page, /Tap to finish/).click();
  await page.getByRole("dialog", { name: "Grace done" }).getByRole("button", { name: "Save" }).click();
  await button(page, "Finish").click();
  await expect(page.getByRole("dialog", { name: "Workout complete" }).getByRole("region", { name: "What you did" })).toContainText("Grace");
  await expect.poll(() => (rowsOf(store, "workouts")[0]?.wod as { name: string } | null)?.name).toBe("Grace");
});

test("an empty workout becomes strength, takes another part and can be kept as a session", async ({ page }) => {
  await open(page);
  await startEmptyWorkout(page);
  await addExercise(page, /^Barbell Squat/);
  await expect(page.getByRole("heading", { name: "Strength" })).toBeVisible();
  await button(page, "Complete set 1").click();
  await addPart(page, /^Skill/);
  await button(page, "Choose a skill").click();
  await page.getByRole("menuitemradio", { name: "Handstand" }).click();
  await button(page, "Done").click();
  await expect(page.getByRole("heading", { level: 1, name: "Strength + Handstand" })).toBeVisible();
  // Exercises are added inside a part, so there is nothing to add them with while all are closed.
  const strength = page.getByRole("region", { name: "Strength", exact: true });
  await button(page, "Open all").click();
  await button(page, "Close all").click();
  await expect(button(page, "+ Add a part")).toBeVisible();
  await expect(button(page, "+ Add exercises")).toHaveCount(0);
  await strength.getByRole("button", { expanded: false }).click();
  await addExercise(page, /^Barbell Bench Press/);
  await expect(strength).toContainText("Barbell Bench Press");
  await button(page, "Finish").click();
  await page.getByRole("dialog", { name: "Workout complete" }).getByRole("button", { name: "Done" }).click();
  await page.getByRole("region", { name: "Recent workouts" }).getByRole("button", { name: /Strength \+ Handstand/ }).click();
  await button(page, "Save as session").click();
  await page.getByLabel("Session name").fill("Squat and balance");
  await button(page, "Save").click();
  await expect(page.getByRole("region", { name: "Your sessions" })).toContainText("Squat and balance");
});

test("a friend's session comes with the routines it is made of", async ({ page }) => {
  const at = "2026-12-10T10:00:00.000Z";
  const own = { userId: "u2", notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", createdAt: at, updatedAt: at, deletedAt: null };
  const id = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
  const routines = [
    { ...own, id: id(1), name: "Anna's Tuesday", type: "session", parts: [{ id: id(3), kind: "strength", name: "Squats", minutes: null, routineId: id(2) }] },
    { ...own, id: id(2), name: "Squats", type: null, parts: null },
  ];
  const routineExercises = [{ id: id(4), userId: "u2", routineId: id(2), exerciseId: library[1]!.id, position: 0, restSeconds: 120, notes: null, supersetGroup: null, variant: null, partId: null, createdAt: at, updatedAt: at, deletedAt: null }];
  const share = { id: id(5), routineId: id(1), routineName: "Anna's Tuesday", ownerId: "u2", ownerName: "Anna", friendId: "u1", friendName: "Tim", createdAt: at, acceptedAt: at, endedAt: null, updatedAt: at };
  await signedIn(page);
  await page.route("**/api/sync/pull*", (r) => r.fulfill({ json: { changes: { routines, routineExercises, routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [], exerciseGoals: [], places: [] }, cursor: at, more: false, shares: [share], sharedExercises: [] } }));
  await page.goto("/");
  await openSessions(page);
  await button(page, /^Anna's Tuesday/).click();
  const start = page.getByRole("dialog", { name: "Start Anna's Tuesday" });
  await expect(start).toContainText("Shared by Anna");
  await start.getByRole("button", { name: "Start workout" }).click();
  await expect(page.getByRole("main")).toContainText("Barbell Squat");
});
