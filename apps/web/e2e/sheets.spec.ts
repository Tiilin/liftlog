import { expect, test } from "@playwright/test";
import { choose, signedIn } from "./helpers";

// Menus open the app's own bottom sheet instead of the native iOS picker (issue #79).
test("exercise and set menus open app-styled sheets", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.locator("select")).toHaveCount(0);

  // The ⋯ menu: the current log type is checked; Escape closes without a change.
  await page.getByLabel("Barbell Squat options").click();
  const options = page.getByRole("dialog", { name: "Barbell Squat options" });
  await expect(options.getByRole("menuitemradio", { name: "Weight & reps" })).toHaveAttribute("aria-checked", "true");
  await expect(options.getByRole("menuitem", { name: "Remove exercise" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(options).toHaveCount(0);

  // Tapping the backdrop closes it too.
  await page.getByLabel("Barbell Squat options").click();
  await page.mouse.click(10, 10);
  await expect(options).toHaveCount(0);

  // Set type: warm-up shows W; Delete set removes the row.
  await page.getByRole("button", { name: "+ Add set" }).click();
  await choose(page, "Set 1 type", "Warm-up");
  await expect(page.getByLabel("Set W type")).toHaveText("W");
  await choose(page, "Set W type", "Delete set");
  await expect(page.getByRole("table", { name: "Barbell Squat sets" }).getByLabel("Reps")).toHaveCount(1);

  await choose(page, "Barbell Squat options", "Remove exercise");
  await expect(page.getByRole("region", { name: "Barbell Squat" })).toHaveCount(0);
});
