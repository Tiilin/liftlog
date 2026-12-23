import { expect, test } from "@playwright/test";
import { autoConfirm, choose, openRoutines, signedIn } from "./helpers";

test("the finish page compares with the last workout of the same routine", async ({ page }) => {
  await autoConfirm(page);
  await page.clock.install({ time: new Date("2026-12-16T17:00:00") });
  await signedIn(page);
  await page.goto("/");
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  for (const set of [3, 2]) await choose(page, `Barbell Squat set ${set} type`, "Remove set");
  await page.getByLabel("Barbell Squat set 1: reps").fill("5");
  await page.getByLabel("Barbell Squat set 1: weight in kg").fill("100");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Legs", exact: true })).toBeVisible();

  const finish = page.getByRole("dialog", { name: "Workout complete" });
  async function doLegs(kg: string) {
    await openRoutines(page);
    await page.getByRole("button", { name: "Legs", exact: true }).click();
    await page.getByRole("button", { name: "Start workout" }).click();
    const table = page.getByRole("table", { name: "Barbell Squat sets" });
    await table.getByLabel("Weight in kg").first().fill(kg);
    await table.getByLabel("Reps").first().fill("5");
    await page.getByRole("button", { name: "Complete set 1" }).click();
    const timer = page.getByRole("timer", { name: "Rest timer" });
    if (await timer.count()) await timer.getByRole("button", { name: /Skip|Close/ }).click();
    await page.getByRole("button", { name: "Finish" }).click();
    await expect(finish).toBeVisible();
  }

  // First time: nothing to compare with.
  await doLegs("100");
  await expect(finish).toContainText("Legs · Workout 1");
  await expect(finish.getByLabel("Compared with last time")).toHaveCount(0);
  await expect(finish.getByLabel("Weekly goal")).toHaveText("1 of 3 this week");
  await expect(finish.getByRole("region", { name: "Muscles trained" })).toContainText("Quadriceps");
  await finish.getByRole("button", { name: "Done" }).click();
  await expect(finish).toHaveCount(0);

  // Heavier: the comparison shows the gain.
  await doLegs("110");
  await expect(finish.getByLabel("Compared with last time")).toHaveText("↑ +50 kg (+10 %) vs last time");
  await expect(finish.getByLabel("Weekly goal")).toHaveText("2 of 3 this week");
  await finish.getByRole("button", { name: "Done" }).click();

  // Lighter: no comparison at all, never a minus.
  await doLegs("90");
  await expect(finish).toBeVisible();
  await expect(finish.getByLabel("Compared with last time")).toHaveCount(0);
  await expect(finish.getByRole("heading", { level: 2 })).toHaveText("Weekly goal reached");
  await finish.getByRole("button", { name: "Done" }).click();
  await expect(finish).toHaveCount(0);
});
