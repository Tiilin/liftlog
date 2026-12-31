import { expect, test, type Page } from "@playwright/test";
import type { Meet, TrainingProfile } from "@liftlog/shared";
import { LIFT_SLUG, SPOTS } from "../src/data/powerlifting";
import { programSlugs } from "../src/data/programs";
import { autoConfirm, createSocialApi, createSyncStore, ex, signedIn } from "./helpers";

const slugs = [...new Set([...Object.values(LIFT_SLUG), ...Object.values(SPOTS).flatMap((s) => s.map((x) => x.slug)), ...programSlugs()])];
const library = slugs.map((slug, i) => ({ ...ex(i + 1, slug.replace(/_/g, " "), "quadriceps", "barbell"), slug }));
/** A Wednesday. */
const NOW = new Date("2027-01-13T08:00:00+01:00");
const stamp = "2026-12-20T08:00:00.000Z";
const row = { userId: "u1", createdAt: stamp, updatedAt: stamp, deletedAt: null };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Store = ReturnType<typeof createSyncStore>;
const add = (store: Store, table: string, r: { id: string } & Record<string, unknown>) => store.rows.set(r.id, { table, row: { ...row, ...r }, syncedAt: Date.parse("2026-02-01T00:00:00Z") });
const lifter = (more: Partial<TrainingProfile> = {}): TrainingProfile => ({ sports: ["strength"], focus: "powerlifting", aim: null, yogaAim: null, levels: { strength: "intermediate" }, season: null, days: 4, routines: {}, ...more });
const withProfile = (store: Store, profile: TrainingProfile) => add(store, "trainingProfiles", { id: id(1), profile });
const meet = (more: Partial<Meet> = {}): Meet => ({ id: id(2), name: "Spring Open", date: "2027-03-13", lifts: "all", first: false, createdOn: "2027-01-04", ...more });
/** A heavy single with one rep left, which makes the max about 207 kg from 200. */
function lifted(store: Store, n: number, slug: string, weightKg: number) {
  const end = "2027-01-06T09:00:00.000Z";
  add(store, "workouts", { id: id(n), routineId: null, variant: null, startedAt: "2027-01-06T08:00:00.000Z", finishedAt: end, notes: null });
  add(store, "workoutExercises", { id: id(n + 1), workoutId: id(n), exerciseId: library.find((e) => e.slug === slug)!.id, position: 0, notes: null, supersetGroup: null });
  add(store, "workoutSets", { id: id(n + 2), workoutExerciseId: id(n + 1), position: 0, setType: "normal", weightKg, reps: 1, durationSeconds: null, distanceM: null, rpe: 9, completedAt: end });
}
async function open(page: Page, store: Store) {
  await page.clock.install({ time: NOW });
  await autoConfirm(page);
  await signedIn(page, store, createSocialApi());
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: library, version: "2026-12-17T20:56:00.000Z" } }));
  await page.goto("/");
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const saved = (store: Store) => ([...store.rows.values()].find((r) => r.table === "trainingProfiles")!.row as unknown as { profile: TrainingProfile }).profile;

test("train in blocks: the heavy set follows the week, until the blocks are stopped", async ({ page }) => {
  const store = createSyncStore();
  withProfile(store, lifter());
  await open(page, store);
  await button(page, /^Your plan/).click();
  await button(page, /^Train in blocks/).click();
  await page.getByRole("radio", { name: "4", exact: true }).click();
  await button(page, "Start this week").click();
  await expect(region(page, "This week")).toContainText("Week 1 of 4");
  await expect.poll(() => saved(store).block).toEqual({ weeks: 4, from: "2027-01-11" });

  await page.goto("/");
  await expect(region(page, "Up next").getByRole("button", { name: "Your block" })).toContainText("Fives");
  await region(page, "Up next").getByRole("button", { name: "See and start" }).click();
  await expect(page.getByRole("dialog").first()).toContainText(/5 reps|× 5/);
  // Two weeks later the same day is about a single.
  await page.clock.setFixedTime(new Date("2027-01-27T08:00:00+01:00"));
  await page.reload();
  await expect(region(page, "Up next").getByRole("button", { name: "Your block" })).toContainText("Singles");

  await region(page, "Up next").getByRole("button", { name: "Your block" }).click();
  await button(page, "Stop training in blocks").click();
  await expect(button(page, /^Train in blocks/)).toBeVisible();
  await expect.poll(() => saved(store).block).toBeUndefined();
});

test("a routine of one's own on a heavy day says what the block is about", async ({ page }) => {
  const store = createSyncStore();
  withProfile(store, lifter({ block: { weeks: 6, from: "2026-12-28" } }));
  await open(page, store);
  await region(page, "Up next").getByRole("button", { name: "See and start" }).click();
  await page.getByRole("button", { name: "Save as routine" }).click();
  await expect(page.getByText("Threes this week.")).toBeVisible();
});

test("train for a meet: attempts from the heavy sets, and a race after it waits", async ({ page }) => {
  const store = createSyncStore();
  withProfile(store, lifter({ goals: [{ id: id(3), sport: "running", distanceM: 10_000, name: "Summer 10K", date: "2027-06-05", targetSeconds: null, createdOn: "2027-01-04", startM: 5000 }] }));
  lifted(store, 10, LIFT_SLUG.squat, 200);
  lifted(store, 20, LIFT_SLUG.bench, 120);
  lifted(store, 30, LIFT_SLUG.deadlift, 220);
  await open(page, store);
  await page.goto("/goals/new/sport");
  await button(page, /^Powerlifting meet/).click();
  await button(page, /^Squat, bench press and deadlift/).click();
  await page.getByLabel("Date").fill("2027-03-13");
  await page.getByLabel("What is it called").fill("Spring Open");
  await button(page, "Next").click();
  await expect(page.getByRole("heading", { level: 1, name: "Spring Open" })).toBeVisible();
  await button(page, "Train for this").click();
  await expect(region(page, "Countdown")).toContainText("8 weeks left");

  const squat = region(page, "Your attempts").getByRole("button", { name: /^Squat:/ });
  const plan = (await squat.getAttribute("aria-label"))!.match(/[\d.]+/g)!.map(Number);
  expect(plan[0]! / plan[2]!).toBeCloseTo(0.91, 1);
  await squat.click();
  await button(page, "2.5 kg less").click();
  await button(page, "Done").click();
  await expect.poll(() => saved(store).meets?.[0]).toMatchObject({ name: "Spring Open", date: "2027-03-13", lifts: "all", openers: { squat: plan[0]! - 2.5 } });

  await page.goto(`/goals/${id(3)}`);
  await expect(region(page, "Countdown")).toContainText("Your plan is for Spring Open now.");
  await expect(button(page, "Train for this one instead")).toHaveCount(0);
});

test("the day of the meet: one attempt at a time, and the good lifts become a workout", async ({ page }) => {
  const store = createSyncStore();
  withProfile(store, lifter({ meets: [meet({ date: "2027-01-13", lifts: "bench", openers: { bench: 100 } })] }));
  lifted(store, 20, LIFT_SLUG.bench, 110);
  await open(page, store);
  await region(page, "The meet").getByRole("button", { name: "Open your attempts" }).click();
  const next = region(page, "Next attempt");
  const weight = next.getByRole("group", { name: "Weight on the bar" });
  await expect(weight).toContainText("100kg");
  await button(page, "Good lift").click();
  await expect(next).toContainText("Attempt 2 of 3");
  const second = parseFloat((await weight.innerText()).match(/[\d.]+/)![0]);
  await next.getByRole("radio", { name: "Easy" }).click();
  await expect(weight).toContainText(`${second + 2.5}`);
  await button(page, "No lift").click();
  // A missed weight can be tried again, never a lighter one.
  await expect(weight).toContainText(`${second + 2.5}`);
  await expect(button(page, "2.5 kg less")).toBeDisabled();
  await button(page, "Good lift").click();
  await button(page, "Save the meet").click();
  await expect(region(page, "Result")).toContainText(`${second + 2.5} kg`);
  await expect.poll(() => saved(store).meets?.[0]?.done).toBe(true);
  await expect.poll(() => [...store.rows.values()].filter((r) => r.table === "workoutSets" && r.row.id !== id(22)).map((r) => (r.row as unknown as { weightKg: number }).weightKg).sort((a, b) => a - b)).toEqual([100, second + 2.5]);
});
