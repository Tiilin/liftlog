import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, choose, dismissCelebration, logSquatWorkout, openExercises, openRoutines, signedIn } from "./helpers";

/** A field of a planned squat set in the editor. */
const planned = (page: Page, set: number, field: string) => page.getByLabel(`Barbell Squat set ${set}: ${field}`, { exact: true });

/** Turns on heavy and light days in the editor. */
async function alternate(page: Page, how: string) {
  await page.getByRole("button", { name: /^Heavy and light days/ }).click();
  const sheet = page.getByRole("dialog", { name: "Heavy and light days" });
  await sheet.getByRole("switch", { name: /heavy and light days/ }).click();
  await choose(page, "Alternate", how);
  await sheet.getByRole("button", { name: "Done" }).click();
}

async function createLegs(page: Page, alternation: "weekly" | "per_session") {
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  // Starts as three equal sets; values given to the first are used for the sets after it.
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Add set to Barbell Squat" }).click();
  await planned(page, 1, "reps").fill("5");
  await planned(page, 1, "weight in kg").fill("100");
  await planned(page, 1, "weight in kg").blur();
  await expect(planned(page, 5, "reps")).toHaveValue("5");
  await expect(planned(page, 5, "weight in kg")).toHaveValue("100");
  await alternate(page, alternation === "weekly" ? "Every other week" : "Every other session");
  // Light targets suggested from heavy: same sets, more reps, ~75 % weight.
  await page.getByRole("radio", { name: "Light day" }).click();
  await expect(planned(page, 5, "reps")).toHaveValue("8");
  await expect(planned(page, 5, "weight in kg")).toHaveValue("75");
  await page.getByRole("button", { name: "Save" }).click();
}

const table = (page: Page) => page.getByRole("table", { name: "Barbell Squat sets" });
const today = (page: Page) => page.getByRole("button", { name: "Barbell Squat: today's goal" });

test("heavy/light routine alternates per session and prefills per variant", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await createLegs(page, "per_session");

  // First session: heavy suggested, sets come from heavy targets.
  await page.getByRole("button", { name: "Legs, suggested heavy" }).click();
  await expect(page.getByRole("radio", { name: /Heavy/ })).toHaveAttribute("aria-checked", "true");
  // Tapping an exercise shows its details; Back returns to the same sheet.
  await page.getByRole("dialog", { name: "Start Legs" }).getByRole("button", { name: /Barbell Squat/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Barbell Squat" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).last().click();
  await expect(page.getByRole("radio", { name: /Heavy/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Start heavy workout" }).click();
  await expect(page.getByRole("heading", { name: /Legs.*Heavy/ })).toBeVisible();
  await expect(table(page).getByLabel("Reps")).toHaveCount(5);
  await expect(table(page).getByLabel("Weight in kg").first()).toHaveAttribute("placeholder", "100");
  await expect(table(page).getByLabel("Reps").first()).toHaveAttribute("placeholder", "5");
  for (let i = 1; i <= 5; i++) await page.getByRole("button", { name: `Complete set ${i}` }).click();
  await page.getByRole("timer").getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);

  // Next: light suggested, with numbers for a light day, not the heavy session.
  await openRoutines(page);
  await page.getByRole("button", { name: "Legs, suggested light" }).click();
  await page.getByRole("button", { name: "Start light workout" }).click();
  await expect(page.getByRole("heading", { name: /Legs.*Light/ })).toBeVisible();
  await expect(today(page)).toContainText("75 kg × 8");
  await expect(today(page)).not.toContainText("100 kg");
  await table(page).getByLabel("Weight in kg").first().fill("77.5");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await page.getByRole("timer").getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);

  // Heavy again: built on the last heavy session. One tap switches to light.
  await openRoutines(page);
  await page.getByRole("button", { name: "Legs, suggested heavy" }).click();
  await page.getByRole("radio", { name: /Light/ }).click();
  await expect(page.getByRole("button", { name: "Start light workout" })).toBeVisible();
  await page.getByRole("radio", { name: /Heavy/ }).click();
  await page.getByRole("button", { name: "Start heavy workout" }).click();
  await expect(today(page)).toContainText("100 kg × 5");
  await page.getByRole("button", { name: "Discard workout" }).click();

  // History shows variant badges; exercise chart can filter by variant.
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("tab", { name: "Activities" }).click();
  await expect(page.getByRole("main")).toContainText("Heavy");
  await expect(page.getByRole("main")).toContainText("Light");
  await openExercises(page);
  await page.getByRole("region", { name: "Recent Exercises" }).getByRole("button", { name: /Barbell Squat/ }).click();
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByRole("img", { name: /over 2 sessions/ })).toBeVisible();
  await history.getByRole("radio", { name: "Light days" }).click();
  await expect(history.getByRole("img", { name: /over 1 session$/ })).toBeVisible();
  await expect(history).toContainText("Best 98.2 kg");
});

test("weekly alternation follows ISO week parity", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-17T18:00:00") }); // week 51 (odd)
  await signedIn(page);
  await page.goto("/");
  await createLegs(page, "weekly");
  await expect(page.getByRole("button", { name: "Legs, suggested light" })).toBeVisible();
  await page.getByRole("button", { name: "Legs, suggested light" }).click();
  await expect(page.getByText("Week 51 · heavy in even weeks")).toBeVisible();
});

test("save a logged workout as a routine", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"], ["105", "5"], ["105", "5"]]);

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("tab", { name: "Activities" }).click();
  await page.getByRole("article", { name: "Quadriceps" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Save as routine" }).click();

  // Prefilled from what was done; name it and save.
  await expect(planned(page, 3, "reps")).toHaveValue("5");
  await expect(planned(page, 3, "weight in kg")).toHaveValue("105");
  await expect(planned(page, 4, "reps")).toHaveCount(0);
  await page.getByPlaceholder("e.g. Legs").fill("Squat day");
  await page.getByRole("button", { name: "Save" }).click();

  await openRoutines(page);
  await page.getByRole("button", { name: /^Squat day/ }).click();
  await expect(page.getByRole("dialog", { name: "Start Squat day" })).toContainText("3 sets 5 reps 105 kg");
});

test("an exercise can be used on heavy or light days only", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByLabel("Search exercises").fill("dumbbell bench");
  await page.getByRole("button", { name: /Dumbbell Bench Press/ }).click();
  await page.getByRole("button", { name: "Add 2 exercises" }).click();
  await alternate(page, "Every other session");
  await choose(page, "Barbell Squat options", "Heavy days only");
  await choose(page, "Dumbbell Bench Press options", "Light days only");
  // Each day has the sets of its own exercises; the other's is folded to a line.
  await page.getByRole("radio", { name: "Light day" }).click();
  await expect(page.getByRole("table", { name: "Dumbbell Bench Press sets" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Barbell Squat sets" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Barbell Squat" })).toContainText("Heavy days only");
  await page.getByRole("radio", { name: "Heavy day" }).click();
  await expect(page.getByRole("table", { name: "Barbell Squat sets" })).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();

  await page.getByRole("button", { name: "Legs, suggested heavy" }).click();
  const sheet = page.getByRole("dialog", { name: "Start Legs" });
  await expect(sheet).toContainText("Barbell Squat");
  await expect(sheet).not.toContainText("Dumbbell Bench Press");
  await sheet.getByRole("radio", { name: /Light/ }).click();
  await expect(sheet).not.toContainText("Barbell Squat");
  await sheet.getByRole("button", { name: "Start light workout" }).click();
  await expect(page.getByRole("heading", { name: /Legs.*Light/ })).toBeVisible();
  await expect(page.getByRole("table", { name: "Dumbbell Bench Press sets" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Barbell Squat sets" })).toHaveCount(0);
});

test("plan warm-ups and a rep range, reorder by dragging, and start with those sets", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  // Cancel and Save instead of the tab bar while editing.
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByLabel("Search exercises").fill("dumbbell bench");
  await page.getByRole("button", { name: /Dumbbell Bench Press/ }).click();
  await page.getByRole("button", { name: "Add 2 exercises" }).click();

  await planned(page, 1, "weight in kg").fill("100");
  await planned(page, 1, "weight in kg").blur();
  await choose(page, "Barbell Squat set 1 type", "Warm-up");
  // A warm-up's weight is its own.
  await planned(page, 1, "weight in kg").fill("50");
  await planned(page, 1, "weight in kg").blur();
  await expect(planned(page, 2, "weight in kg")).toHaveValue("100");
  await page.getByLabel("Barbell Squat reps as", { exact: true }).click();
  await page.getByRole("menuitemradio", { name: /^Rep range/ }).click();
  await planned(page, 2, "most reps").fill("12");
  await planned(page, 2, "most reps").blur();
  await expect(planned(page, 3, "most reps")).toHaveValue("12");

  await choose(page, "Barbell Squat options", "Reorder exercises");
  const reorder = page.getByRole("dialog", { name: "Reorder exercises" });
  // Let the sheet slide in before measuring.
  await page.waitForTimeout(400);
  const grip = (await reorder.getByRole("button", { name: "Move Barbell Squat, 1 of 2" }).boundingBox())!;
  const [x, y] = [grip.x + grip.width / 2, grip.y + grip.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(reorder.getByRole("button", { name: "Move Barbell Squat, 2 of 2" })).toBeVisible();
  await reorder.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save" }).click();

  await page.getByRole("button", { name: "Legs", exact: true }).click();
  const start = page.getByRole("dialog", { name: "Start Legs" });
  await expect(start.getByRole("listitem").nth(1)).toContainText("Barbell Squat2 sets 8–12 reps 100 kg +1 warm-up");
  await start.getByRole("button", { name: "Start workout" }).click();
  await expect(table(page).getByLabel("Reps")).toHaveCount(3);
  await expect(table(page).getByRole("button", { name: "Set W type" })).toHaveCount(1);
  for (const [row, kg] of [[1, "50"], [2, "100"], [3, "100"]] as const) {
    await expect(table(page).getByRole("row").nth(row).getByLabel("Weight in kg")).toHaveAttribute("placeholder", kg);
    await expect(table(page).getByRole("row").nth(row).getByLabel("Reps")).toHaveAttribute("placeholder", "8");
  }
});
