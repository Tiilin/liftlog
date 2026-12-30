import { expect, test, type Page } from "@playwright/test";
import { LIFT_SLUG, SPOTS } from "../src/data/powerlifting";
import { autoConfirm, createSyncStore, ex, newStrengthRoutine, openRoutines, signedIn } from "./helpers";

const slugs = [...new Set([...Object.values(LIFT_SLUG), ...Object.values(SPOTS).flatMap((s) => s.map((x) => x.slug)), "Leg_Press", "Plank"])];
const library = slugs.map((slug, i) => ({ ...ex(i + 1, slug.replace(/_/g, " "), "quadriceps", "barbell"), slug }));

async function open(page: Page) {
  const store = createSyncStore();
  await autoConfirm(page);
  await signedIn(page, store);
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: library, version: "2026-12-17T20:56:00.000Z" } }));
  await page.goto("/");
  return store;
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const sets = (page: Page) => page.getByRole("table", { name: "Barbell Squat sets" });
const kg = (page: Page) => sets(page).getByRole("textbox", { name: "Weight in kg" });
const shown = (page: Page) => kg(page).evaluateAll((all) => all.map((x) => (x as HTMLInputElement).value || (x as HTMLInputElement).placeholder));

async function openPowerlifting(page: Page) {
  await page.getByRole("main").getByRole("button", { name: "Sessions", exact: true }).click();
  await button(page, /^Powerlifting/).click();
  const start = page.getByRole("dialog").first();
  await start.getByRole("radio", { name: "Squat" }).click();
  await start.getByRole("radio", { name: "3 reps" }).click();
  return start;
}

test("the back-off sets follow the heavy set, and next time builds on it", async ({ page }) => {
  const store = await open(page);
  const start = await openPowerlifting(page);
  await expect(start.getByRole("region", { name: "Today" })).toContainText("A heavy set of 3");
  await start.getByRole("button", { name: /^Where it gets hard/ }).click();
  await page.getByRole("menuitemradio", { name: /^Halfway up/ }).click();
  await start.getByRole("button", { name: "Start workout" }).click();
  await button(page, "Done, next: Squat").click();

  // Four warm-up sets, the heavy one and three back-off sets, all from the weight that is typed in.
  await kg(page).nth(4).fill("100");
  await kg(page).nth(4).press("Enter");
  await expect.poll(() => shown(page)).toEqual(["40", "55", "70", "85", "100", "90", "90", "90"]);
  await sets(page).getByRole("button", { name: "Complete set 1", exact: true }).click();
  const effort = page.getByRole("radiogroup", { name: "How many more could you have done?" });
  await effort.getByRole("radio", { name: "0" }).click();
  await expect.poll(async () => (await shown(page)).slice(5)).toEqual(["87.5", "87.5", "87.5"]);
  await effort.getByRole("radio", { name: "2" }).click();
  await expect.poll(async () => (await shown(page)).slice(5)).toEqual(["90", "90", "90"]);

  await button(page, "Done, next: Variation").click();
  await expect(page.getByRole("region", { name: "Variation" })).toContainText("Box Squat");
  await button(page, "Finish").click();
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByRole("region", { name: "What you did" })).toContainText("4 sets");
  await finish.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => [...store.rows.values()].filter((r) => r.table === "workoutSets").map((r) => r.row as unknown as { weightKg: number; rpe: number | null; completedAt: string | null }).filter((s) => s.completedAt).map((s) => s.weightKg).sort((a, b) => a - b)).toEqual([40, 55, 70, 85, 90, 90, 90, 100]);

  await expect((await openPowerlifting(page)).getByRole("region", { name: "Today" })).toContainText(/10[25](\.5)? kg × 3/);
});

test("an exercise in a routine can have a heavy set and back-off sets", async ({ page }) => {
  await open(page);
  await openRoutines(page);
  await newStrengthRoutine(page);
  await page.getByPlaceholder("e.g. Legs").fill("Squats");
  await button(page, "+ Add exercises").click();
  await page.getByRole("dialog", { name: "Add exercises" }).getByRole("button", { name: /^Barbell Squat/ }).first().click();
  await button(page, "Add 1 exercise").click();
  await button(page, "Barbell Squat options").click();
  await page.getByRole("menuitem", { name: "Heavy set and back-off sets" }).click();
  const plan = page.getByRole("group", { name: "Barbell Squat heavy set" });
  await expect(plan).toContainText("Of the heavy weight");
  await button(page, "Save").click();
  await button(page, /^Squats/).click();
  await expect(page.getByRole("dialog", { name: "Start Squats" })).toContainText(/heavy.*back-off/s);
});
