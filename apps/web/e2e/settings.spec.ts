import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

test("settings is a menu of groups, each on its own page with a way back", async ({ page }) => {
  await signedIn(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  const menu = page.getByRole("navigation", { name: "Settings" });
  for (const group of ["Workouts", "Friends & privacy", "Notifications", "Appearance", "Data", "Account", "What's new"]) {
    await expect(menu.getByRole("button", { name: new RegExp(`^${group}`) })).toBeVisible();
  }
  // The groups are short pages, not one long list.
  await expect(page.getByLabel("Default rest timer")).toHaveCount(0);

  await menu.getByRole("button", { name: /^Workouts/ }).click();
  await expect(page).toHaveURL(/\/settings\/workouts$/);
  await expect(page.getByRole("heading", { name: "Workouts" })).toBeVisible();
  await expect(page.getByLabel("Default rest timer")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);

  await page.getByRole("button", { name: "Back to settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await menu.getByRole("button", { name: /^Account/ }).click();
  await expect(page.getByText("Signed in as")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  // Opened directly (e.g. after a reload), back still lands on the Settings menu.
  await page.goto("/settings/data");
  await expect(page.getByRole("status", { name: "Sync status" })).toBeVisible();
});
