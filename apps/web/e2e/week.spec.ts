import { expect, test } from "@playwright/test";
import { autoConfirm, logSquatWorkout, signedIn, startButton } from "./helpers";

test("your week: workouts, totals and new PRs, reached from Profile; earlier weeks can be browsed", async ({ page }) => {
  await autoConfirm(page);
  // A late achievement celebration can cover buttons (see export.spec.ts).
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Achievement unlocked" }), async (d) => {
    await d.getByRole("button", { name: "Nice!" }).click();
  });
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);
  await logSquatWorkout(page, [["110", "3"]]);

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("region", { name: "Weekly goal" }).getByRole("button", { name: "Your week" }).click();
  await expect(page).toHaveURL(/\/week$/);

  const highlight = page.getByRole("region", { name: "Highlight" });
  await expect(highlight.getByRole("heading")).toHaveText("2 workouts this week");
  await expect(highlight.getByRole("listitem", { name: /, trained$/ })).toHaveCount(1);
  await expect(page.getByLabel("Totals")).toContainText("830 kg");
  const prs = page.getByRole("region", { name: "Personal records" });
  await expect(prs.getByRole("heading")).toHaveText("1 new personal record");
  await expect(prs).toContainText("Barbell Squat");
  await expect(prs).toContainText("110 kg × 3");
  await expect(prs).toContainText("+10 kg");
  await expect(page.getByRole("region", { name: "Muscles trained" })).toContainText("Legs2");
  await expect(page.getByRole("region", { name: "Workouts" }).getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Next week" })).toBeDisabled();

  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(highlight.getByRole("heading")).toHaveText("A rest week");
  await expect(page.getByRole("region", { name: "Workouts" })).toHaveCount(0);
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(highlight.getByRole("heading")).toHaveText("2 workouts this week");
});

test("your week: an empty week is a warm invitation, never a reproach", async ({ page }) => {
  await signedIn(page);
  await page.goto("/week");
  await expect(page.getByRole("region", { name: "Highlight" }).getByRole("heading")).toHaveText("A fresh week ahead");
  await page.getByRole("button", { name: "Start a workout" }).click();
  await expect(startButton(page)).toBeVisible();
});
