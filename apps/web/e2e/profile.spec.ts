import { expect, test } from "@playwright/test";
import { autoConfirm, logSquatWorkout, signedIn, startEmptyWorkout } from "./helpers";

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
  await expect(page.getByRole("region", { name: "Your tree" })).toContainText("1 of 3 this week. 2 more make the ring whole.");

  await page.getByRole("radio", { name: "Volume" }).click();
  await expect(page.getByRole("status", { name: "Selected week" })).toContainText("1,000 kg");
  await expect(page.getByRole("status", { name: "Selected week" })).toContainText("This week");
  await page.getByRole("radio", { name: "Reps" }).click();
  await expect(page.getByRole("status", { name: "Selected week" })).toContainText("10 reps");

  // Everything done, as cards.
  await page.getByRole("tab", { name: "Activities" }).click();
  await expect(page).toHaveURL(/\/profile\/activities$/);
  const card = page.getByRole("region", { name: "December 2026" }).getByRole("article");
  await expect(card).toContainText("Today, 05:00 PM");
  await expect(card).toContainText("1,000 kg");
  await expect(card.getByRole("listitem")).toHaveText("2 ×Barbell Squat");
  await page.getByRole("tab", { name: "Overview" }).click();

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
  const week = page.getByRole("region", { name: "Week", exact: true });
  await expect(week.getByRole("heading")).toContainText("Week 51");
  await expect(week).toContainText("1,000 kg");
  await page.getByRole("button", { name: "Back", exact: true }).click();

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
});

test("say where you trained, and the next workout starts there", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);
  await page.getByRole("region", { name: "Recent workouts" }).getByRole("button").first().click();

  const place = page.getByRole("button", { name: "Where you trained", exact: true });
  await expect(place).toHaveText("Where did you train?");
  await place.click();
  await page.getByRole("menuitem", { name: "Add a gym" }).click();
  await page.getByRole("textbox").fill("Nordic Gym");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(place).toHaveText("Nordic Gym");

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("tab", { name: "Activities" }).click();
  await expect(page.getByRole("article")).toContainText("Nordic Gym");

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await startEmptyWorkout(page);
  await expect(place).toHaveText("Nordic Gym");
  await place.click();
  await page.getByRole("menuitem", { name: "Don't say where" }).click();
  await expect(place).toHaveText("Where…");
});
