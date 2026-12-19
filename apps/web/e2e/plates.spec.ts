import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

async function startWith(page: import("@playwright/test").Page, search: string, name: RegExp) {
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill(search);
  await page.getByRole("button", { name }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
}

test("plate calculator opens from a barbell set and follows the settings", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await startWith(page, "squat", /Barbell Squat/);

  const sets = page.getByRole("table", { name: "Barbell Squat sets" });
  await expect(sets.getByRole("button", { name: "Plates for set 1" })).toHaveCount(0);
  await sets.getByLabel("Weight in kg").first().fill("100");
  await sets.getByLabel("Reps").first().click();
  await sets.getByRole("button", { name: "Plates for set 1" }).click();

  const sheet = page.getByRole("dialog", { name: "Plates" });
  await expect(sheet.getByRole("heading", { name: "Plate calculator" })).toBeVisible();
  await expect(sheet).toContainText("20 kg bar + 40 kg each side");
  await expect(sheet.getByTestId("bar-drawing")).toBeVisible();
  await expect(sheet.getByRole("list", { name: "Plates per side" }).getByRole("listitem")).toHaveText(["1 × 25", "1 × 15"]);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toHaveCount(0);

  // A weight that can't be made shows the closest lower one.
  await sets.getByLabel("Weight in kg").first().fill("101");
  await sets.getByLabel("Reps").first().click();
  await sets.getByRole("button", { name: "Plates for set 1" }).click();
  await expect(sheet.getByRole("status")).toContainText("Closest below: 100 kg");
  await sheet.getByRole("button", { name: "Done" }).click();

  // Dumbbell exercises get no plate button.
  await startWith(page, "dumbbell bench", /Dumbbell Bench Press/);
  const db = page.getByRole("table", { name: "Dumbbell Bench Press sets" });
  await db.getByLabel("Weight in kg").first().fill("30");
  await db.getByLabel("Reps").first().click();
  await expect(db.getByRole("button", { name: /Plates for set/ })).toHaveCount(0);

  // Settings: 15 kg bar, no 15 kg plates.
  await page.goto("/settings/workouts");
  await page.getByLabel("Bar weight in kg").fill("15");
  await page.getByLabel("Bar weight in kg").press("Enter");
  await page.getByRole("button", { name: "15 kg plate" }).click();
  await expect(page.getByRole("button", { name: "15 kg plate" })).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await page.getByRole("table", { name: "Barbell Squat sets" }).getByRole("button", { name: "Plates for set 1" }).click();
  await expect(sheet).toContainText("15 kg bar");
  // 101 on a 15 kg bar: 43 per side → fewest plates for 42.5 is 20 + 20 + 2.5, so 100 kg.
  await expect(sheet.getByRole("listitem")).toHaveText(["2 × 20", "1 × 2.5"]);

  // The sheet edits the same settings in place: back to a 20 kg bar, turn off the 20s.
  await sheet.getByRole("group", { name: "Bar" }).getByRole("button", { name: /Standard 20 kg/ }).click();
  await expect(sheet).toContainText("20 kg bar + 40 kg each side");
  await sheet.getByRole("button", { name: "20 kg plate" }).click();
  await expect(sheet.getByRole("listitem")).toHaveText(["1 × 25", "1 × 10", "1 × 5"]);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.goto("/settings/workouts");
  await expect(page.getByLabel("Bar weight in kg")).toHaveValue("20");
  await expect(page.getByRole("button", { name: "20 kg plate" })).toHaveAttribute("aria-pressed", "false");
});

test("turning the plate calculator off hides the plate button and its options", async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings/workouts");
  const toggle = page.getByRole("switch", { name: "Plate calculator" });
  await expect(toggle).toBeChecked();
  await expect(page.getByLabel("Bar weight in kg")).toBeVisible();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByLabel("Bar weight in kg")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "20 kg plate" })).toHaveCount(0);

  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await startWith(page, "squat", /Barbell Squat/);
  const sets = page.getByRole("table", { name: "Barbell Squat sets" });
  await sets.getByLabel("Weight in kg").first().fill("100");
  await sets.getByLabel("Reps").first().click();
  await expect(sets.getByRole("button", { name: /Plates for set/ })).toHaveCount(0);

  // Back on: the button returns. Navigate in the app: a reload here could drop the set's weight
  // before its write lands, and then there is no weight to show plates for.
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: /^Workouts/ }).click();
  // Wait for the stored "off" to load before toggling (the switch renders on by default first).
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await expect(page.getByRole("table", { name: "Barbell Squat sets" }).getByRole("button", { name: "Plates for set 1" })).toBeVisible();
});
