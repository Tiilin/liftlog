import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

test("rest timer starts on a completed set, adjusts, ends and is configurable", async ({ page }) => {
  await page.clock.install();
  page.on("dialog", (d) => d.accept());
  await signedIn(page);

  await page.goto("/settings");
  await page.getByLabel("Default rest timer").selectOption("30");

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.getByText("Rest 30", { exact: true })).toBeVisible();

  const sets = page.getByRole("table", { name: "Barbell Squat sets" });
  await sets.getByLabel("Weight in kg").first().fill("100");
  await sets.getByLabel("Reps").first().fill("5");
  await page.getByRole("button", { name: "Complete set 1" }).click();

  const timer = page.getByRole("timer", { name: "Rest timer" });
  await expect(timer).toContainText("0:30");
  await timer.getByRole("button", { name: "Add 15 seconds" }).click();
  await expect(timer).toContainText("0:45");

  // Timer is based on an end time: jumping ahead (screen asleep) lands on "Go!".
  await page.clock.fastForward(46_000);
  await expect(timer).toContainText("Go!");
  await page.clock.fastForward(5_000);
  await expect(timer).toHaveCount(0);

  // Turn rest off for this exercise; completing a set starts no timer.
  await page.getByLabel("Barbell Squat options").selectOption("rest:0");
  await expect(page.getByText("Rest timer off", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "+ Add set" }).click();
  await sets.getByLabel("Reps").nth(1).fill("5");
  await page.getByRole("button", { name: "Complete set 2" }).click();
  await expect(page.getByRole("button", { name: "Undo set 2" })).toBeVisible();
  await expect(timer).toHaveCount(0);
});

test("rest timer survives a reload and shows across tabs", async ({ page }) => {
  await page.clock.install();
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("plank");
  await page.getByRole("button", { name: /Plank/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await page.getByLabel("Time (m:ss)").fill("1:00");
  await page.getByRole("button", { name: "Complete set 1" }).click();

  const timer = page.getByRole("timer", { name: "Rest timer" });
  await expect(timer).toContainText("2:00");
  await page.clock.fastForward(30_000);
  await page.reload();
  await expect(timer).toContainText("1:30");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Exercises" }).click();
  await expect(timer).toBeVisible();
  await timer.getByRole("button", { name: "Skip" }).click();
  await expect(timer).toHaveCount(0);
});
