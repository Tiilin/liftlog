import { expect, test } from "@playwright/test";
import { autoConfirm, choose, createSyncStore, dismissCelebration, openRoutines, signedIn, startEmptyWorkout } from "./helpers";

test("timed exercise: routine target in seconds, timer counts down and fills in the set", async ({ page }) => {
  await autoConfirm(page);
  await page.clock.install({ time: new Date("2026-12-18T10:00:00") });
  await signedIn(page);
  await page.goto("/");

  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Core");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("plank");
  await page.getByRole("button", { name: /^Plank/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  // Starts as 3 × 45 s, with a time field instead of reps/kg.
  await expect(page.getByLabel(/^Plank set \d: time/)).toHaveCount(3);
  await expect(page.getByLabel(/^Plank set 3: time/)).toHaveValue("0:45");
  await expect(page.getByLabel(/^Plank set \d: reps/)).toHaveCount(0);
  await choose(page, "Plank set 3 type", "Remove set");
  await page.getByLabel(/^Plank set 1: time/).fill("0:30");
  await page.getByLabel(/^Plank set 1: time/).blur();
  await page.getByRole("button", { name: "Save" }).click();

  await page.getByRole("button", { name: /^Core/ }).click();
  await expect(page.getByRole("dialog", { name: "Start Core" })).toContainText("2 sets 30 s");
  await page.getByRole("dialog", { name: "Start Core" }).getByRole("button", { name: /Start .*workout/ }).click();

  const table = page.getByRole("table", { name: "Plank sets" });
  await expect(table.getByLabel("Time (m:ss)").first()).toHaveAttribute("placeholder", "0:30");
  await table.getByRole("button", { name: "Start set 1 timer" }).click();
  await page.clock.runFor(10_000);
  await expect(page.getByRole("timer", { name: "Set 1 timer" })).toHaveText("0:20");
  await page.clock.runFor(21_000);
  await expect(page.getByRole("timer", { name: "Set 1 timer" })).toHaveCount(0);
  await expect(table.getByRole("button", { name: "Undo set 1" })).toBeVisible();
  await expect(table.getByLabel("Time (m:ss)").first()).toHaveValue("0:30");

  // Stopwatch-style stop: second set stopped early records the time so far.
  // Pause the clock so the real time the clicks take (rounded to seconds on stop) can't add a second.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
  await table.getByRole("button", { name: "Start set 2 timer" }).click();
  // Dexie tells live queries about a write with setTimeout(0), which a paused clock only runs when
  // the test advances it. If the timer write commits after runFor (CI load), the button stays on
  // Start for good (#65). So wait for the timer to show first; runFor(0) fires due timers without
  // moving time, and startedAt was already taken from the paused clock at the click.
  const stop = table.getByRole("button", { name: "Stop set 2 timer" });
  await expect(async () => {
    await page.clock.runFor(0);
    await expect(stop).toBeVisible({ timeout: 250 });
  }).toPass();
  await page.clock.runFor(12_000);
  await stop.click();
  await page.clock.resume();
  await expect(table.getByLabel("Time (m:ss)").nth(1)).toHaveValue("0:12");
  await expect(table.getByRole("button", { name: "Undo set 2" })).toBeVisible();

  const timer = page.getByRole("timer", { name: "Rest timer" });
  if (await timer.count()) await timer.getByRole("button", { name: /Skip|Close/ }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);
});

test("'Log as' changes how an exercise is logged, everywhere, and syncs", async ({ page }) => {
  await autoConfirm(page);
  const store = createSyncStore();
  await signedIn(page, store);
  await page.goto("/");
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("plank");
  await page.getByRole("button", { name: /^Plank/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();

  const table = page.getByRole("table", { name: "Plank sets" });
  await expect(table.getByLabel("Time (m:ss)")).toHaveCount(1);
  await choose(page, "Plank options", "Weight & reps");
  await expect(table.getByLabel("Weight in kg")).toHaveCount(1);
  await expect(table.getByLabel("Reps")).toHaveCount(1);
  await expect(table.getByLabel("Time (m:ss)")).toHaveCount(0);
  await page.getByLabel("Plank options").click();
  await expect(page.getByRole("menuitemradio", { name: "Weight & reps" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");

  // Picking the library's own type again resets the override.
  await choose(page, "Plank options", "Time");
  await expect(table.getByLabel("Time (m:ss)")).toHaveCount(1);

  await choose(page, "Plank options", "Reps");
  await page.getByRole("button", { name: "Discard workout" }).click().catch(() => undefined);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => [...store.rows.values()].filter((r) => r.table === "exercisePrefs").map((r) => (r.row as { trackingType?: string }).trackingType)).toContain("reps_only");
});

test("weight & distance: carry targets in metres, logged as kg × m, with a distance PR", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");

  // Log the squat as a carry, the way Farmer's Walk and sled work default to it.
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await choose(page, "Barbell Squat options", "Weight & distance");

  const table = page.getByRole("table", { name: "Barbell Squat sets" });
  await expect(table.getByText("m", { exact: true })).toBeVisible();
  await expect(table.getByLabel("Reps")).toHaveCount(0);
  await expect(table.getByLabel("Time (m:ss)")).toHaveCount(0);
  await table.getByLabel("Weight in kg").first().fill("60");
  await table.getByLabel("Distance in metres").first().fill("20");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await expect(page.getByRole("button", { name: "Undo set 1" })).toBeVisible();
  const timer = page.getByRole("timer", { name: "Rest timer" });
  if (await timer.count()) await timer.getByRole("button", { name: /Skip|Close/ }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);
  // Carries aren't kg × reps, so they don't add to the volume.
  await expect(page.getByLabel("Recent workouts")).toContainText("1 exercise · 1 set");
  await expect(page.getByLabel("Recent workouts")).not.toContainText(" kg");

  // Next time: last time shows kg × m, and going further at the same load is a PR.
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.getByText("Last time 60 kg × 20 m")).toBeVisible();
  await expect(table.getByLabel("Distance in metres").first()).toHaveAttribute("placeholder", "20");
  await table.getByLabel("Distance in metres").first().fill("30");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  // Further at the same load: a Longest distance PR (which replaces the beat-last-time chip).
  await expect(table).toContainText("New PR");
  await page.getByRole("button", { name: "Discard workout" }).click();

  // Routine targets: sets × metres @ kg.
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Carries");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.getByLabel("Barbell Squat set 1: distance in metres")).toHaveValue("20");
  await page.getByLabel("Barbell Squat set 1: weight in kg").fill("70");
  await page.getByLabel("Barbell Squat set 1: weight in kg").blur();
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: /^Carries/ }).click();
  await expect(page.getByRole("dialog", { name: "Start Carries" })).toContainText("3 sets 20 m 70 kg");
});
