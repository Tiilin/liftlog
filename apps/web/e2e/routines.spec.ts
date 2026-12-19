import { expect, test, type Page } from "@playwright/test";
import { choose, dismissCelebration, logSquatWorkout, signedIn } from "./helpers";

async function createLegs(page: Page, alternation: "weekly" | "per_session") {
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await page.getByLabel("Target sets").fill("5");
  await page.getByLabel("Target reps").fill("5");
  await page.getByLabel("Target weight in kg").fill("100");
  await page.getByLabel("Target weight in kg").blur();
  await page.getByRole("switch", { name: /Heavy and light days/ }).click();
  // Light targets suggested from heavy: same sets, more reps, ~75 % weight.
  await expect(page.getByLabel("Light reps")).toHaveValue("8");
  await expect(page.getByLabel("Light weight in kg")).toHaveValue("75");
  await choose(page, "Alternate", alternation === "weekly" ? "Every other week" : "Every other session");
  await page.getByRole("button", { name: "Save" }).click();
}

const table = (page: Page) => page.getByRole("table", { name: "Barbell Squat sets" });

test("heavy/light routine alternates per session and prefills per variant", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await signedIn(page);
  await page.goto("/");
  await createLegs(page, "per_session");

  // First session: heavy suggested, sets and previous come from heavy targets.
  await page.getByRole("button", { name: "Legs, suggested heavy" }).click();
  await expect(page.getByRole("radio", { name: /Heavy/ })).toHaveAttribute("aria-checked", "true");
  // Tapping an exercise shows its details; Back returns to the same sheet.
  await page.getByRole("dialog", { name: "Start Legs" }).getByRole("button", { name: /Barbell Squat/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Barbell Squat" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("radio", { name: /Heavy/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Start heavy workout" }).click();
  await expect(page.getByRole("heading", { name: /Legs.*Heavy/ })).toBeVisible();
  await expect(table(page).getByLabel("Reps")).toHaveCount(5);
  await expect(table(page)).toContainText("100 kg × 5");
  for (let i = 1; i <= 5; i++) await page.getByRole("button", { name: `Complete set ${i}` }).click();
  await page.getByRole("timer").getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);

  // Next: light suggested; previous shows light targets, not the heavy session.
  await page.getByRole("button", { name: "Legs, suggested light" }).click();
  await page.getByRole("button", { name: "Start light workout" }).click();
  await expect(page.getByRole("heading", { name: /Legs.*Light/ })).toBeVisible();
  await expect(table(page)).toContainText("75 kg × 8");
  await expect(table(page)).not.toContainText("100 kg");
  await table(page).getByLabel("Weight in kg").first().fill("77.5");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await page.getByRole("timer").getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);

  // Heavy again: previous is the last heavy session. One tap switches to light.
  await page.getByRole("button", { name: "Legs, suggested heavy" }).click();
  await page.getByRole("radio", { name: /Light/ }).click();
  await expect(page.getByRole("button", { name: "Start light workout" })).toBeVisible();
  await page.getByRole("radio", { name: /Heavy/ }).click();
  await page.getByRole("button", { name: "Start heavy workout" }).click();
  await expect(table(page)).toContainText("100 kg × 5");
  await page.getByRole("button", { name: "Discard workout" }).click();

  // History shows variant badges; exercise chart can filter by variant.
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("region", { name: "Dashboard" }).getByRole("button", { name: "History" }).click();
  await expect(page.getByRole("main")).toContainText("Heavy");
  await expect(page.getByRole("main")).toContainText("Light");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Exercises" }).click();
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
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
  page.on("dialog", (d) => d.accept());
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"], ["105", "5"], ["105", "5"]]);

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("region", { name: "Workouts" }).getByRole("button", { name: /1 exercise/ }).click();
  await page.getByRole("button", { name: "Save as routine" }).click();

  // Prefilled from what was done; name it and save.
  await expect(page.getByLabel("Target sets")).toHaveValue("3");
  await expect(page.getByLabel("Target reps")).toHaveValue("5");
  await expect(page.getByLabel("Target weight in kg")).toHaveValue("105");
  await page.getByPlaceholder("e.g. Legs").fill("Squat day");
  await page.getByRole("button", { name: "Save" }).click();

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await page.getByRole("button", { name: /^Squat day/ }).click();
  await expect(page.getByRole("dialog", { name: "Start Squat day" })).toContainText("3 × 5 · 105 kg");
});

test("an exercise can be used on heavy or light days only", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByLabel("Search exercises").fill("dumbbell bench");
  await page.getByRole("button", { name: /Dumbbell Bench Press/ }).click();
  await page.getByRole("button", { name: "Add 2 exercises" }).click();
  await page.getByRole("switch", { name: /Heavy and light days/ }).click();
  await choose(page, "Use Barbell Squat on", "Heavy days only");
  await choose(page, "Use Dumbbell Bench Press on", "Light days only");
  // Previewing a day shows only that day's exercises.
  await page.getByRole("radio", { name: "Light day" }).click();
  const list = page.getByRole("list", { name: "Routine exercises" });
  await expect(list).not.toContainText("Barbell Squat");
  await expect(list).toContainText("Dumbbell Bench Press");
  await page.getByRole("radio", { name: "All" }).click();
  await expect(list).toContainText("Barbell Squat");
  await choose(page, "Alternate", "Every other session");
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
