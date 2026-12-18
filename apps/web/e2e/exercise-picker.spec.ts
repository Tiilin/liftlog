import { expect, test } from "@playwright/test";
import { logSquatWorkout, signedIn } from "./helpers";

test("picker: filters, multi-select with check badges, details keep the selection, recent exercises", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  const picker = page.getByRole("dialog", { name: "Add exercises" });
  await expect(picker.getByRole("heading", { name: "Add Exercise" })).toBeVisible();
  await expect(picker.getByText("Recent Exercises")).toHaveCount(0);

  await picker.getByLabel("Equipment").selectOption("barbell");
  await picker.getByLabel("Muscle").selectOption("chest");
  await picker.getByLabel("Search exercises").fill("bench");
  await picker.getByRole("button", { name: /^Barbell Bench Press/ }).first().click();
  await expect(picker.getByRole("button", { name: /^Barbell Bench Press/ }).first()).toHaveAttribute("aria-pressed", "true");

  // ⓘ opens details on top; the pick survives going back.
  await picker.getByRole("button", { name: "Details" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: /Barbell Bench Press/ })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(picker.getByRole("button", { name: /^Barbell Bench Press/ }).first()).toHaveAttribute("aria-pressed", "true");

  await picker.getByLabel("Equipment").selectOption("");
  await picker.getByLabel("Muscle").selectOption("");
  await picker.getByLabel("Search exercises").fill("squat");
  await picker.getByRole("button", { name: /^Barbell Squat/ }).click();
  await picker.getByRole("button", { name: "Add 2 exercises" }).click();

  await expect(page.getByRole("table", { name: "Barbell Squat sets" })).toBeVisible();
  const names = page.getByRole("table").evaluateAll((ts) => ts.map((t) => t.getAttribute("aria-label")));
  expect((await names)[0]).toMatch(/^Barbell Bench Press/);
  expect((await names)[1]).toBe("Barbell Squat sets");
});

test("picker shows recently used exercises first", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  const picker = page.getByRole("dialog", { name: "Add exercises" });
  await expect(picker.getByText("Recent Exercises")).toBeVisible();
  const rows = picker.getByRole("list", { name: "Exercises" }).getByRole("button", { pressed: false });
  await expect(rows.first()).toContainText("Barbell Squat");
});
