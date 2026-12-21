import { expect, test } from "@playwright/test";
import { autoConfirm, logSquatWorkout, signedIn } from "./helpers";

test("beat last time chip, live PR badge and the finish summary", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"], ["90", "5"]]);

  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const table = page.getByRole("table", { name: "Barbell Squat sets" });

  // Repeating last time earns nothing.
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await expect(page.getByRole("button", { name: "Undo set 1" })).toBeVisible();
  await expect(table.getByRole("status")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo set 1" }).click();

  // Set 2: more weight than last time, below the all-time best → "beat last time".
  await table.getByLabel("Weight in kg").nth(1).fill("92,5");
  await table.getByLabel("Reps").nth(1).fill("5");
  await page.getByRole("button", { name: "Complete set 2" }).click();
  await expect(table.getByRole("status", { name: "Set 2 beat last time: +2.5 kg" })).toBeVisible();

  // Un-completing removes the chip.
  await page.getByRole("button", { name: "Undo set 2" }).click();
  await expect(table.getByRole("status")).toHaveCount(0);
  await page.getByRole("button", { name: "Complete set 2" }).click();

  // Set 1: heavier than ever → PR badge instead of the smaller chip.
  await table.getByLabel("Weight in kg").first().fill("105");
  await table.getByLabel("Reps").first().fill("5");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await expect(table.getByRole("status", { name: /Set 1 new personal record: .*Heaviest/ })).toBeVisible();
  await expect(table.getByRole("status", { name: /Set 1 beat last time/ })).toHaveCount(0);

  const timer = page.getByRole("timer", { name: "Rest timer" });
  if (await timer.count()) await timer.getByRole("button", { name: /Skip|Close/ }).click();
  await page.getByRole("button", { name: "Finish" }).click();

  // The finish page leads with the PR and lists what improved.
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByRole("heading", { level: 2 })).toHaveText("1 new PR");
  await expect(finish).toContainText("Workout 2");
  const list = finish.getByRole("region", { name: "Records and progress" });
  await expect(list).toContainText(/Barbell Squat · PR .*Heaviest/);
  await expect(list).toContainText("Barbell Squat · +2.5 kg");
  // 105 × 5 + 92.5 × 5 = 987.5 kg → grand piano.
  await expect(finish).toContainText("988 kg");
  await expect(finish).toContainText("That's about a grand piano");
  await expect(finish.getByLabel("Weekly goal")).toHaveText("2 of 3 this week");
  // An empty workout has no routine to compare with.
  await expect(finish.getByLabel("Compared with last time")).toHaveCount(0);
  await finish.getByRole("button", { name: "Done" }).click();
  await expect(finish).toHaveCount(0);
  // Shown once: gone after a reload too.
  await page.reload();
  await expect(page.getByRole("button", { name: "Start empty workout" })).toBeVisible();
  await expect(finish).toHaveCount(0);
});

test("the Rewards setting turns chips and badges off", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/settings/workouts");
  const toggle = page.getByRole("switch", { name: /Rewards/ });
  await expect(toggle).toBeChecked(); // on by default
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);

  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const table = page.getByRole("table", { name: "Barbell Squat sets" });
  await table.getByLabel("Weight in kg").first().fill("110");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await expect(page.getByRole("button", { name: "Undo set 1" })).toBeVisible();
  await expect(table.getByRole("status")).toHaveCount(0);
  // No finish page either.
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("button", { name: "Start empty workout" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog", { name: "Workout complete" })).toHaveCount(0);
});

test("a heavy workout without PRs still shows what it lifted, and not as an achievement", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "10"], ["100", "10"], ["100", "10"]], { keepFinishPage: true });
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish).toContainText("3,000 kg");
  await expect(finish).toContainText("That's about a hippo");
  await finish.getByRole("button", { name: "Done" }).click();
  await page.goto("/achievements");
  await expect(page.getByText("Hippo")).toHaveCount(0);
});
