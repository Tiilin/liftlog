import { expect, test } from "@playwright/test";
import { createSyncStore, signedIn } from "./helpers";

const CSV = [
  "title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe",
  `Push,"8 Dec 2026, 18:00","8 Dec 2026, 19:05",,Bench Press (Barbell),,,0,warmup,60,10,,,`,
  `Push,"8 Dec 2026, 18:00","8 Dec 2026, 19:05",,Bench Press (Barbell),,,1,normal,100,5,,,`,
  `Push,"8 Dec 2026, 18:00","8 Dec 2026, 19:05",,Landmine Twist,,,0,normal,20,12,,,`,
  `Legs,"10 Dec 2026, 17:30","10 Dec 2026, 18:40",,Squat (Barbell),,,0,normal,120,5,,,`,
  `Legs,"10 Dec 2026, 17:30","10 Dec 2026, 18:40",,Squat (Barbell),,,1,normal,120,5,,,`,
  `Legs,"10 Dec 2026, 17:30","10 Dec 2026, 18:40",,Plank,,,0,normal,,,,60,`,
].join("\n");

const file = { name: "hevy_workouts.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) };

test("import a Hevy export: review matches, fix one, import, and re-import safely", async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings/data");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Import from Hevy" })).toBeVisible();

  await page.getByLabel("Hevy export file").setInputFiles(file);
  await expect(page.getByRole("region", { name: "Summary" })).toContainText("2 workouts");

  // The unknown exercise is flagged; the obvious ones are matched automatically.
  const check = page.getByRole("region", { name: "Check these" });
  await expect(check.getByRole("article")).toHaveCount(1);
  const twist = check.getByRole("article", { name: "Landmine Twist" });
  await twist.getByRole("button", { name: "Change" }).click();
  const picker = page.getByRole("dialog", { name: "Choose exercise" });
  await picker.getByLabel("Search exercises").fill("dumbbell bench");
  await picker.getByRole("button", { name: /^Dumbbell Bench Press/ }).click();
  await expect(twist.getByLabel("Imports as")).toHaveText("Dumbbell Bench Press");

  await page.getByText("Matched automatically (3)").click();
  await expect(page.getByRole("article", { name: "Squat (Barbell)" }).getByLabel("Imports as")).toHaveText("Barbell Squat");

  await page.getByRole("button", { name: "Import 2 workouts" }).click();
  await expect(page.getByRole("heading", { name: "Imported 2 workouts" })).toBeVisible();
  await expect(page.getByText("6 sets")).toBeVisible();

  await page.getByRole("button", { name: "See history" }).click();
  await expect(page.getByRole("main")).toContainText("2 exercises · 3 sets");
  await expect(page.getByRole("main")).toContainText("2 exercises · 3 sets");

  // Imported history is not celebrated as fresh achievements.
  await expect(page.getByRole("dialog", { name: "Achievement unlocked" })).toHaveCount(0);

  // Same file again: nothing duplicated, and the earlier choice is remembered.
  await page.goto("/import");
  await page.getByLabel("Hevy export file").setInputFiles(file);
  await expect(page.getByRole("region", { name: "Check these" })).toHaveCount(0);
  await page.getByRole("button", { name: "Import 2 workouts" }).click();
  await expect(page.getByRole("heading", { name: "Imported 0 workouts" })).toBeVisible();
  await expect(page.getByText("2 already in Crosscut, skipped")).toBeVisible();
});

test("re-importing a Crosscut export restores routine and heavy/light variant", async ({ page }) => {
  // The account already has a routine called "Push" (synced down from the server).
  const store = createSyncStore();
  const routine = {
    id: "00000000-0000-4000-8000-000000000200",
    userId: "u1",
    name: "Push",
    notes: null,
    variantsEnabled: true,
    alternation: "weekly",
    heavyWeekParity: "even",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    deletedAt: null,
  };
  store.rows.set(routine.id, { table: "routines", row: routine, syncedAt: Date.parse("2026-01-01T00:00:00Z") });
  await signedIn(page, store);
  await page.goto("/routines");
  await expect(page.getByRole("main")).toContainText("Push"); // pulled into Dexie

  const header = "title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe,routine_name,variant,tracking_type";
  const liftlog = [
    header,
    `Push,"8 Dec 2026, 18:00","8 Dec 2026, 19:05",,Barbell Squat,,,0,normal,100,5,,,,Push,heavy,weight_reps`,
    `Upper A,"10 Dec 2026, 17:30","10 Dec 2026, 18:40",,Barbell Squat,,,0,normal,80,5,,,,Upper A,light,weight_reps`,
  ].join("\r\n");
  await page.goto("/import");
  await page.getByLabel("Hevy export file").setInputFiles({ name: "liftlog-workouts.csv", mimeType: "text/csv", buffer: Buffer.from(liftlog) });
  await page.getByRole("button", { name: "Import 2 workouts" }).click();
  await expect(page.getByRole("heading", { name: "Imported 2 workouts" })).toBeVisible();
  await expect(page.getByText("1 linked to a routine · 1 without a matching routine")).toBeVisible();

  await page.getByRole("button", { name: "See history" }).click();
  const cards = page.getByRole("main").getByRole("button", { name: /Dec/ });
  await expect(cards.filter({ hasText: "Push" })).toContainText(/heavy/i);
  await expect(cards.filter({ hasText: /light/i })).not.toContainText("Push");
});

test("a file that isn't a Hevy export gets a clear message", async ({ page }) => {
  await signedIn(page);
  await page.goto("/import");
  await page.getByLabel("Hevy export file").setInputFiles({ name: "strong.csv", mimeType: "text/csv", buffer: Buffer.from("Date,Workout Name,Exercise Name\n") });
  await expect(page.getByRole("alert")).toContainText("doesn't look like a Hevy workout export");
});
