import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, choose, createSyncStore, openExercises, signedIn, startEmptyWorkout } from "./helpers";

const editor = (page: Page) => page.getByRole("dialog", { name: /^(New|Edit) exercise$/ });
const nameField = (page: Page) => editor(page).getByLabel("Exercise name");

test("create an exercise in the library, find it on another phone, change and delete it", async ({ page, browser }) => {
  const server = createSyncStore();
  await autoConfirm(page);
  await signedIn(page, server);
  await page.goto("/");
  await openExercises(page);
  await expect(page.getByRole("button", { name: "Yours", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Create exercise" }).click();
  await expect(editor(page).getByRole("button", { name: "Save" })).toBeDisabled();
  await nameField(page).fill("Belt squat");
  await choose(editor(page), "Equipment", "Machine");
  await editor(page).getByRole("button", { name: /^Main muscles/ }).click();
  const muscles = page.getByRole("dialog", { name: "Main muscles" });
  await muscles.getByRole("button", { name: "Quadriceps" }).click();
  await muscles.getByRole("button", { name: "Done" }).click();
  // A muscle is main or also worked, never both.
  await editor(page).getByRole("button", { name: /^Also worked/ }).click();
  const also = page.getByRole("dialog", { name: "Also worked" });
  await also.getByRole("button", { name: "Glutes" }).click();
  await also.getByRole("button", { name: "Quadriceps" }).click();
  await also.getByRole("button", { name: "Quadriceps" }).click();
  await also.getByRole("button", { name: "Done" }).click();
  await expect(editor(page).getByRole("button", { name: /^Main muscles/ })).toContainText("Choose");
  await editor(page).getByLabel(/How to do it/).fill("Belt low on the hips\nHeels down");
  await editor(page).getByRole("button", { name: "Save" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Belt squat" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Heels down" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share exercise" })).toHaveCount(0);
  await expect.poll(() => [...server.rows.values()].filter((r) => r.table === "ownExercises").length).toBe(1);

  const other = await browser.newPage();
  await signedIn(other, server);
  await other.goto("/");
  await openExercises(other);
  await other.getByRole("button", { name: "Yours", exact: true }).click();
  await expect(other.getByRole("button", { name: /Belt squat.*Yours/ })).toBeVisible();
  await other.close();

  await page.getByRole("button", { name: "Edit exercise" }).click();
  await nameField(page).fill("Belt squat machine");
  await editor(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Belt squat machine" })).toBeVisible();
  await page.getByRole("button", { name: "Edit exercise" }).click();
  await editor(page).getByRole("button", { name: "Delete exercise" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Exercises" })).toBeVisible();
  await page.getByLabel("Search exercises").fill("belt");
  await expect(page.getByText(/No exercises match/)).toBeVisible();
});

test("create the exercise you searched for during a workout; a deleted one keeps its name there", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  const picker = page.getByRole("dialog", { name: "Add exercises" });
  await picker.getByLabel("Search exercises").fill("Copenhagen plank");
  await picker.getByRole("button", { name: /^\+ Create/ }).click();
  await expect(nameField(page)).toHaveValue("Copenhagen plank");
  await editor(page).getByLabel("Log as", { exact: true }).click();
  await page.getByRole("menuitemradio", { name: /^Time/ }).click();
  await editor(page).getByRole("button", { name: "Save" }).click();
  await expect(picker.getByRole("button", { name: /Copenhagen plank/, pressed: true }).first()).toBeVisible();

  // What is already there is suggested instead of a second one.
  await picker.getByRole("button", { name: "Create exercise" }).click();
  await nameField(page).fill("squat");
  await editor(page).getByRole("button", { name: /Barbell Squat.*Use this/ }).click();
  await picker.getByRole("button", { name: "Add 2 exercises" }).click();
  await expect(page.getByRole("table", { name: "Barbell Squat sets" })).toBeVisible();
  const table = page.getByRole("table", { name: "Copenhagen plank sets" });
  await expect(table.getByText("Time", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Copenhagen plank", exact: true }).click();
  await page.getByRole("button", { name: "Edit exercise" }).click();
  await editor(page).getByRole("button", { name: "Delete exercise" }).click();
  await expect(table).toBeVisible();
});
