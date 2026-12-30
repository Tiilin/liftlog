import { expect, test, type Page } from "@playwright/test";
import type { RaceGoal, TrainingProfile } from "@liftlog/shared";
import { programSlugs } from "../src/data/programs";
import { createSocialApi, createSyncStore, ex, signedIn } from "./helpers";

const RUN = { ...ex(20, "Running, Outdoor", "quadriceps", "other"), slug: "Running_Outdoor", category: "cardio", trackingType: "distance_duration" };
const library = [...programSlugs().map((slug, i) => ({ ...ex(100 + i, slug.replace(/_/g, " "), "chest", "body only"), slug, trackingType: "reps_only" })), RUN];
/** A Wednesday. */
const NOW = new Date("2027-01-13T08:00:00+01:00");
const stamp = "2026-12-20T08:00:00.000Z";
const row = { userId: "u1", createdAt: stamp, updatedAt: stamp, deletedAt: null };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Store = ReturnType<typeof createSyncStore>;
const add = (store: Store, table: string, r: { id: string } & Record<string, unknown>) => store.rows.set(r.id, { table, row: { ...row, ...r }, syncedAt: Date.parse("2026-02-01T00:00:00Z") });

const runner = (goals?: RaceGoal[]): TrainingProfile => ({ sports: ["running", "strength"], focus: "general", aim: "further", yogaAim: null, levels: { running: "intermediate", strength: "beginner" }, season: null, days: 4, routines: {}, placeId: "none", ...(goals ? { goals } : {}) });
const withProfile = (store: Store, profile: TrainingProfile) => add(store, "trainingProfiles", { id: id(1), profile });
function ran(store: Store, n: number, day: string, km: number) {
  const end = `${day}T09:00:00.000Z`;
  add(store, "workouts", { id: id(n), routineId: null, variant: null, startedAt: `${day}T08:00:00.000Z`, finishedAt: end, notes: null });
  add(store, "workoutExercises", { id: id(n + 1), workoutId: id(n), exerciseId: RUN.id, position: 0, notes: null, supersetGroup: null });
  add(store, "workoutSets", { id: id(n + 2), workoutExerciseId: id(n + 1), position: 0, setType: "normal", weightKg: null, reps: null, durationSeconds: km * 360, distanceM: km * 1000, rpe: null, completedAt: end });
}

async function open(page: Page, store: Store, now = NOW) {
  await page.clock.install({ time: now });
  await signedIn(page, store, createSocialApi());
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: library, version: "2026-12-17T20:56:00.000Z" } }));
  await page.goto("/");
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const title = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name }).click();
const saved = (store: Store) => ([...store.rows.values()].find((r) => r.table === "trainingProfiles")?.row as unknown as { profile: TrainingProfile } | undefined)?.profile;

test("train for a half marathon: the plan follows it, on another phone too, until the goal is removed", async ({ page, browser }) => {
  const store = createSyncStore();
  withProfile(store, runner());
  ran(store, 10, "2027-01-09", 8);
  await open(page, store);
  await button(page, "Your plan").click();
  // Without a goal the long run goes on from the longest lately, and no more than 10 % at a time.
  await expect(region(page, "Your week").getByRole("button", { name: /^Long run/ })).toContainText("52 min");
  await button(page, /^Train for something/).click();
  await button(page, /^Running/).click();
  await button(page, /^Half marathon/).click();
  await page.getByLabel("Date").fill("2027-05-22");
  await page.getByLabel("What is it called").fill("Spring half");
  await button(page, "Next").click();
  await button(page, /^A time/).click();
  await page.getByLabel("Hours").fill("2");
  await page.getByLabel("Minutes").fill("0");
  await page.getByLabel("Seconds").fill("0");
  await expect(page.getByText("5:41 /km")).toBeVisible();
  await button(page, "Next").click();
  await title(page, "Spring half");
  await expect(page.getByText(/Starts from your longest in the last month, 8 km/)).toBeVisible();
  await button(page, "Train for this").click();
  await expect(region(page, "Countdown")).toContainText("18 weeks left");
  await expect.poll(() => saved(store)?.goals).toMatchObject([{ sport: "running", distanceM: 21_098, name: "Spring half", date: "2027-05-22", targetSeconds: 7200, startM: 8000 }]);

  const other = await browser.newPage();
  await open(other, store);
  await expect(region(other, "Up next").getByRole("button", { name: "Goal: Spring half" })).toBeVisible();
  await other.close();

  await button(page, "Remove goal").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await title(page, "Your plan");
  await expect(button(page, /^Train for something/)).toBeVisible();
  await expect.poll(() => saved(store)?.goals).toEqual([]);
});

test("a day that is too close offers a shorter distance", async ({ page }) => {
  const store = createSyncStore();
  withProfile(store, runner());
  await open(page, store);
  await tab(page, "Profile");
  await region(page, "Goals").getByRole("button", { name: "Set a goal" }).click();
  await button(page, /^Running/).click();
  await button(page, /^Marathon/).click();
  await page.getByLabel("Date").fill("2027-04-03");
  await button(page, "Next").click();
  await button(page, "Next").click();
  await expect(region(page, "A kinder plan")).toBeVisible();
  // Longer runs that aren't logged here can be told, and count.
  await page.getByLabel(/^Longest in the last month/).fill("26");
  await expect(region(page, "A kinder plan")).toHaveCount(0);
  await page.getByLabel(/^Longest in the last month/).fill("");
  await region(page, "A kinder plan").getByRole("button", { name: /on the same day$/ }).click();
  await expect(region(page, "A kinder plan")).toHaveCount(0);
  await button(page, "Train for this").click();
  await expect(region(page, "Countdown")).toBeVisible();
  await expect.poll(() => saved(store)?.goals?.[0]?.distanceM).toBeLessThan(42_195);
});

test("after the day: the logged run is the result", async ({ page }) => {
  const store = createSyncStore();
  withProfile(store, runner([{ id: id(2), sport: "running", distanceM: 10_000, name: "City 10K", date: "2027-01-12", targetSeconds: 3900, createdOn: "2026-11-02", startM: 6000 }]));
  ran(store, 10, "2027-01-12", 10);
  await open(page, store);
  await region(page, "How did it go").getByRole("button", { name: "I did it" }).click();
  await expect(page.getByLabel("Hours")).toHaveValue("1");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(region(page, "Result")).toContainText("1:00:00");
  await expect(region(page, "Result")).toContainText("was the goal");
  await expect.poll(() => saved(store)?.goals?.[0]?.result).toEqual({ seconds: 3600 });
});

test("a goal comes first for someone without a plan, and brings the questions after it", async ({ page }) => {
  const store = createSyncStore();
  await open(page, store);
  await tab(page, "Profile");
  await region(page, "Goals").getByRole("button", { name: "Set a goal" }).click();
  await button(page, /^Running/).click();
  await button(page, /^10 km/).click();
  await page.getByLabel("Date").fill("2027-04-10");
  await button(page, "Next").click();
  await button(page, "Next").click();
  await button(page, /^Next, the rest/).click();
  await title(page, "What do you train?");
  await expect(page.getByRole("checkbox", { name: /^Running/ })).toBeChecked();
  await button(page, "Next").click();
  await button(page, /^Train for something/).waitFor();
});

test("another main sport in the summer, and what the plan is based on", async ({ page }) => {
  const store = createSyncStore();
  withProfile(store, runner());
  await open(page, store);
  await button(page, "Your plan").click();
  await button(page, /^Through the year/).click();
  await title(page, "What comes first, month by month?");
  await page.getByRole("radio", { name: "Strength" }).click();
  await button(page, "January: Running").click();
  await button(page, "Save").click();
  await expect.poll(() => saved(store)?.mainByMonth).toEqual(["strength", ...Array.from({ length: 11 }, () => "running")]);
  await expect(region(page, "Your week").getByRole("button", { name: /^Full body/ })).toHaveCount(3);

  await button(page, /^What the plan is based on/).click();
  const sheet = page.getByRole("dialog", { name: "What the plan is based on" });
  await expect(sheet.getByRole("heading", { name: "Every big muscle group twice a week" })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Frandsen 2025" })).toHaveAttribute("href", /PMC12421110/);
  await expect(sheet.getByText("Not studied").first()).toBeVisible();
});
