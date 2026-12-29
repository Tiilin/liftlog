import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, dismissCelebration, signedIn, startButton, startEmptyWorkout } from "./helpers";

const squatSets = (page: Page) => page.getByRole("table", { name: "Barbell Squat sets" });

test("log a workout, then see previous values next time", { tag: "@android" }, async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");

  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();

  // Set 1: type values and tap ✓ straight away (blur must commit first).
  await squatSets(page).getByLabel("Weight in kg").first().fill("100");
  await squatSets(page).getByLabel("Reps").first().fill("5");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await expect(page.getByRole("button", { name: "Undo set 1" })).toBeVisible();

  // Set 2 with a Swedish decimal comma.
  await page.getByRole("button", { name: "+ Add set" }).click();
  await squatSets(page).getByLabel("Weight in kg").nth(1).fill("102,5");
  await squatSets(page).getByLabel("Reps").nth(1).fill("3");
  await page.getByRole("button", { name: "Complete set 2" }).click();

  // An extra, unfinished set is dropped on finish.
  await page.getByRole("button", { name: "+ Add set" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);

  await expect(startButton(page)).toBeVisible();
  await expect(page.getByLabel("Recent workouts")).toContainText("1 exercise · 2 sets · 808 kg");

  // Next workout: two sets pre-created, with last time on one line above them.
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.getByText("Last time 100 kg × 5, 102.5 kg × 3")).toBeVisible();
  await expect(squatSets(page).getByLabel("Weight in kg").first()).toHaveAttribute("placeholder", "100");

  // Tapping ✓ on an empty set repeats last time.
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await expect(squatSets(page).getByLabel("Weight in kg").first()).toHaveValue("100");
  await expect(squatSets(page).getByLabel("Reps").first()).toHaveValue("5");

  // Survives a reload (IndexedDB), then discard.
  await page.reload();
  await expect(page.getByRole("button", { name: "Undo set 1" })).toBeVisible();
  await page.getByRole("button", { name: "Discard workout" }).click();
  await expect(startButton(page)).toBeVisible();
});

test("RPE column appears only when enabled", async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings/workouts");
  await page.getByRole("switch", { name: /Track RPE/ }).click();
  await expect(page.getByRole("switch", { name: /Track RPE/ })).toBeChecked();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("bench");
  await page.getByRole("button", { name: /Dumbbell Bench Press/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.getByLabel("RPE")).toBeVisible();
});

test("a tap at the very edge of a set's check counts, though the check shrinks under the finger", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await page.getByLabel("Weight in kg").first().fill("100");
  await page.getByLabel("Reps").first().fill("5");
  const check = page.getByRole("button", { name: "Complete set 1" });
  const box = (await check.boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await expect(check).toHaveCSS("scale", "0.82");
  await page.mouse.up();
  await expect(page.getByRole("timer", { name: "Rest timer" })).toBeVisible();
});
