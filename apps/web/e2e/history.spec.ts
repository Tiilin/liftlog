import { expect, test } from "@playwright/test";
import { autoConfirm, logSquatWorkout, signedIn } from "./helpers";

test("history list, workout detail and exercise progress chart", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-03T17:00:00Z") });
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");

  await logSquatWorkout(page, [["100", "5"], ["100", "5"]]);
  await page.clock.setSystemTime(new Date("2026-11-10T17:00:00Z"));
  await logSquatWorkout(page, [["102.5", "5"], ["102.5", "5"]]);
  await page.clock.setSystemTime(new Date("2026-12-08T17:00:00Z"));
  await logSquatWorkout(page, [["105", "5"], ["90", "8"]]);

  // Workout tab shows recent and links to all.
  await page.getByRole("button", { name: "See all workouts" }).click();
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.getByRole("region", { name: /December 2026/ })).toContainText("1 workout");
  await expect(page.getByRole("region", { name: /November 2026/ })).toContainText("2 workouts");

  // Workout detail.
  await page.getByRole("region", { name: /December 2026/ }).getByRole("button").first().click();
  const squat = page.getByRole("region", { name: "Exercises" }).getByRole("listitem");
  await expect(squat).toContainText("2 sets 5–8 reps 90–105 kg");
  await expect(page.getByText("1,245 kg")).toBeVisible();
  // Total lifted in this workout, compared with a real object; not an achievement.
  const badge = page.getByRole("region", { name: "Total lifted in this workout" });
  await expect(badge).toContainText("Bison");
  await expect(badge).toContainText("You lifted about a bison in this workout");

  // Muscle map: names match the exercise's muscles.
  await expect(page.getByRole("region", { name: "Muscles trained" })).toContainText("Quadriceps");

  // Records: heavier than before (105), and a bigger set (90 × 8). Closed, the exercise shows them together.
  await expect(squat.getByRole("button", { name: /^Barbell Squat/ })).toContainText("New records:WeightVolume1RM");

  // Exercise detail → history with chart and metric toggle.
  await squat.getByRole("button", { name: /^Barbell Squat/ }).click();
  await expect(squat.getByRole("row").nth(1)).toHaveText("11055New records:Weight1RM"); // set 1: 105 kg, 5 reps
  await expect(squat.getByRole("row").nth(2)).toHaveText("2908New records:Volume");
  await squat.getByRole("button", { name: "Exercise history" }).click();
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByRole("img", { name: "Est. 1RM over 3 sessions" })).toBeVisible();
  await expect(history).toContainText("Best 122.5 kg");
  await history.getByRole("radio", { name: "Heaviest" }).click();
  await expect(history).toContainText("Best 105 kg");
  await history.getByRole("radio", { name: "Volume" }).click();
  await expect(history).toContainText("Best 1,245 kg");

  // Tapping the chart snaps the crosshair to a session and shows its value.
  const chart = history.getByRole("img", { name: /Volume over 3 sessions/ });
  const box = (await chart.boundingBox())!;
  await chart.tap({ position: { x: 50, y: box.height / 2 } });
  await expect(history.getByRole("status")).toContainText("1,000 kg");

  // Delete a workout from its detail page.
  await history.getByRole("list", { name: "Sessions" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Delete workout" }).click();
  await expect(history.getByRole("img", { name: /over 2 sessions/ })).toBeVisible();
});
