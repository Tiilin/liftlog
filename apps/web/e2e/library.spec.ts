import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

test("browse, search and filter the exercise library", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Exercises" }).click();

  await expect(page.getByText("4 exercises")).toBeVisible();
  await page.getByPlaceholder("Search exercise").fill("db bench");
  await expect(page.getByText("1 exercise", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Dumbbell Bench Press/ })).toBeVisible();

  await page.getByPlaceholder("Search exercise").fill("");
  await page.getByLabel("Muscle").selectOption("chest");
  await page.getByLabel("Equipment").selectOption("barbell");
  await expect(page.getByText("1 exercise", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Barbell Bench Press/ })).toBeVisible();
});

test("open an exercise and go back", async ({ page }) => {
  await signedIn(page);
  await page.goto("/exercises");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await expect(page.getByRole("heading", { name: "Barbell Squat" })).toBeVisible();
  await expect(page.getByText("Lower the bar to your chest.")).toBeVisible();
  await page.getByRole("button", { name: "Exercises" }).first().click();
  await expect(page.getByText("4 exercises")).toBeVisible();
});

test("library works offline after the first load", async ({ page, context }) => {
  await signedIn(page);
  await page.goto("/exercises");
  await expect(page.getByText("4 exercises")).toBeVisible();
  await page.unroute("**/api/exercises*");
  await page.route("**/api/exercises*", (r) => r.abort());
  await page.reload();
  await expect(page.getByText("4 exercises")).toBeVisible();
  void context;
});
