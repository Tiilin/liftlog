import { expect, test } from "@playwright/test";
import { autoConfirm, choose, openRoutines, signedIn } from "./helpers";

test("routine notes, exercise notes and supersets carry into the workout", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");

  // Build a routine: two exercises in a superset, with notes.
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Push");
  await page.getByLabel("Routine notes").fill("Warm up: row 5 min");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("bench");
  await page.getByRole("button", { name: /Dumbbell Bench Press/ }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 2 exercises" }).click();
  await choose(page, "Dumbbell Bench Press set 3 type", "Remove set");
  await choose(page, "Barbell Squat set 3 type", "Remove set");
  // The note field opens from the Note chip.
  await expect(page.getByLabel("Dumbbell Bench Press notes")).toHaveCount(0);
  await page.getByRole("button", { name: "Add Dumbbell Bench Press note" }).click();
  await expect(page.getByLabel("Dumbbell Bench Press notes")).toBeFocused();
  await page.getByLabel("Dumbbell Bench Press notes").fill("Total weight, one per hand");
  await choose(page, "Dumbbell Bench Press options", "Superset with next");
  await expect(page.getByText("Superset A")).toHaveCount(2);
  // Each exercise shows a thumbnail, here a still of its animation.
  const editorList = page.getByRole("list", { name: "Routine exercises" });
  await expect(editorList.getByTestId("exercise-thumb")).toHaveCount(2);
  await expect(editorList.getByTestId("exercise-thumb").first().locator("canvas")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();

  // Reopen: everything was saved.
  await page.getByRole("button", { name: "Push" }).click();
  await page.getByRole("dialog", { name: "Start Push" }).getByRole("button", { name: "Start workout" }).click();

  // In the workout: routine note, exercise note and superset are shown.
  await expect(page.getByLabel("Routine notes")).toContainText("Warm up: row 5 min");
  const bench = page.getByRole("region", { name: "Dumbbell Bench Press" });
  const squat = page.getByRole("region", { name: "Barbell Squat" });
  await expect(bench.getByLabel("Dumbbell Bench Press notes")).toHaveValue("Total weight, one per hand");
  await expect(bench).toContainText("Superset A");
  await expect(bench.getByTestId("exercise-thumb")).toBeVisible();
  await expect(squat.getByTestId("exercise-thumb").locator("canvas")).toBeVisible();
  await expect(bench).toContainText("Rest after the last exercise in the superset");

  // Completing a set in the first exercise goes straight on – no rest timer.
  await bench.getByRole("button", { name: "Complete set 1" }).click();
  await expect(bench.getByRole("button", { name: "Undo set 1" })).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  // The last exercise in the superset starts the rest timer.
  await squat.getByRole("button", { name: "Complete set 1" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("timer").getByRole("button", { name: "Skip" }).click();

  // Notes can be added during the workout.
  await expect(bench.getByRole("button", { name: "Add Dumbbell Bench Press note" })).toHaveCount(0);
  await squat.getByRole("button", { name: "Add Barbell Squat note" }).click();
  await squat.getByLabel("Barbell Squat notes").fill("Belt on");
  await squat.getByLabel("Barbell Squat notes").blur();
  await expect(squat.getByLabel("Barbell Squat notes")).toHaveValue("Belt on");

  // Unlink from the exercise menu: rest timer applies to both again.
  await choose(bench, "Dumbbell Bench Press options", "Unlink superset with next");
  await expect(bench).not.toContainText("Superset A");
  await bench.getByRole("button", { name: "Complete set 2" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
});
