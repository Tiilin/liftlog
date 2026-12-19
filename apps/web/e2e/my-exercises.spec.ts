import { expect, test } from "@playwright/test";
import { dismissCelebration, logSquatWorkout, signedIn } from "./helpers";

test("profile → My exercises → exercise progress", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-03T17:00:00Z") });
  page.on("dialog", (d) => d.accept());
  await signedIn(page);
  // An achievement popup can appear late and cover the page.
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Achievement unlocked" }), (d) => d.getByRole("button", { name: "Nice!" }).click());

  // Empty state links to starting a workout.
  await page.goto("/profile");
  await dismissCelebration(page);
  await page.getByRole("region", { name: "Dashboard" }).getByRole("button", { name: "Exercises" }).click();
  await expect(page.getByRole("heading", { name: "My exercises" })).toBeVisible();
  await page.getByRole("button", { name: "Start a workout" }).click();
  await expect(page.getByRole("button", { name: "Start empty workout" })).toBeVisible();

  await logSquatWorkout(page, [["100", "5"], ["100", "5"]]);
  await page.clock.setSystemTime(new Date("2026-11-10T17:00:00Z"));
  await logSquatWorkout(page, [["105", "5"]]);

  await page.goto("/profile");
  await dismissCelebration(page);
  await page.getByRole("region", { name: "Dashboard" }).getByRole("button", { name: "Exercises" }).click();
  const list = page.getByRole("list", { name: "My exercises" });
  const row = list.getByRole("button", { name: /Barbell Squat/ });
  await expect(row).toContainText("2 sessions");
  await expect(row).toContainText(/Nov 10|10 Nov/);
  await expect(row).toContainText("122.5 kg");
  await expect(row).toContainText("Est. 1RM");

  // Search narrows the list; sort options are there.
  await page.getByLabel("Search my exercises").fill("bench");
  await expect(page.getByText("No matches.")).toBeVisible();
  await page.getByLabel("Search my exercises").fill("squat");
  await page.getByRole("radio", { name: "Sessions" }).click();
  await expect(page.getByRole("radio", { name: "Sessions" })).toHaveAttribute("aria-checked", "true");

  // Tapping a row opens the exercise with its progress; back returns to the list.
  await row.click();
  await expect(page.getByRole("region", { name: "History" }).getByRole("img", { name: "Est. 1RM over 2 sessions" })).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Exercises" }).click();
  await expect(page.getByRole("heading", { name: "My exercises" })).toBeVisible();
  await expect(page.getByLabel("Search my exercises")).toHaveValue("squat");
});
