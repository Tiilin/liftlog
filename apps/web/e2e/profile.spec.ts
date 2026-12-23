import { expect, test } from "@playwright/test";
import { autoConfirm, logSquatWorkout, signedIn } from "./helpers";

test("profile shows stats, weekly chart, dashboard and recent workouts", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T17:00:00") });
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/profile");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tim");
  await expect(page.getByText("No data yet")).toBeVisible();

  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"], ["100", "5"]]);
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();

  const overview = page.getByRole("region", { name: "Overview" });
  await expect(overview).toContainText("Workouts1");
  await expect(overview).toContainText("This week1/3");
  await expect(overview).toContainText("Week streak0");
  await expect(page.getByRole("region", { name: "Weekly goal" })).toContainText("2 more workouts this week to start a streak");

  await page.getByRole("radio", { name: "Volume" }).click();
  await expect(page.getByRole("status", { name: "Selected week" })).toContainText("1,000 kg");
  await expect(page.getByRole("status", { name: "Selected week" })).toContainText("This week");
  await page.getByRole("radio", { name: "Reps" }).click();
  await expect(page.getByRole("status", { name: "Selected week" })).toContainText("10 reps");

  await expect(page.getByRole("region", { name: "Workouts" })).toContainText("1 exercise · 2 sets");

  await page.getByRole("button", { name: "Statistics" }).click();
  const distribution = page.getByRole("region", { name: "Muscle distribution" });
  const groups = page.getByRole("region", { name: "Sets per muscle group" });
  await expect(groups.getByRole("listitem").first()).toContainText("Legs2");
  // The first workout has no earlier period to compare with.
  await expect(distribution).not.toContainText("30 days before");
  // Tapping a group in the chart opens it in the list, and the other way round.
  await distribution.getByRole("button", { name: "Legs, 2 sets" }).click();
  await expect(groups.getByRole("button", { name: /^Legs/ })).toHaveAttribute("aria-expanded", "true");
  await expect(groups).toContainText("Barbell Squat");
  await groups.getByRole("button", { name: /^Legs/ }).click();
  await expect(distribution.getByRole("button", { name: "Legs, 2 sets" })).toHaveAttribute("aria-pressed", "false");
  await expect(groups).not.toContainText("Barbell Squat");
  await page.getByRole("button", { name: "Back", exact: true }).click();

  await page.getByRole("button", { name: "Calendar" }).click();
  await expect(page.getByRole("button", { name: /December 16, workout/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Selected day" })).toContainText("1,000 kg");
  await page.getByRole("button", { name: "Back" }).click();

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
});
