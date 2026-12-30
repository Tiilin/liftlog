import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, dismissCelebration, newStrengthRoutine, openRoutines, signedIn, startButton } from "./helpers";

const goals = (page: Page) => page.getByRole("region", { name: "Goals" });
const openProfile = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();

async function createRoutine(page: Page) {
  await openRoutines(page);
  await newStrengthRoutine(page);
  await page.getByPlaceholder("e.g. Legs").fill("Full body");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("barbell");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: /Barbell Bench Press/ }).click();
  await page.getByRole("button", { name: "Add 2 exercises" }).click();
  for (const [name, kg] of [["Barbell Squat", "100"], ["Barbell Bench Press - Medium Grip", "60"]] as const) {
    await page.getByLabel(`${name} set 1: reps`, { exact: true }).fill("5");
    await page.getByLabel(`${name} set 1: weight in kg`, { exact: true }).fill(kg);
    await page.getByLabel(`${name} set 1: weight in kg`, { exact: true }).blur();
  }
  await page.getByRole("button", { name: "Save" }).click();
}

async function start(page: Page) {
  await openRoutines(page);
  await page.getByRole("button", { name: "Full body", exact: true }).click();
  await page.getByRole("dialog", { name: "Start Full body" }).getByRole("button", { name: "Start workout" }).click();
}

test("set goals on the profile, follow one in a workout, repeat last time instead, and turn it off", { tag: "@android" }, async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await openProfile(page);
  await expect(goals(page)).toContainText("Something to train for");

  // One rep more than planned on every set: ready for more next time.
  await createRoutine(page);
  await start(page);
  for (const name of ["Barbell Squat", "Barbell Bench Press - Medium Grip"]) {
    const table = page.getByRole("table", { name: `${name} sets` });
    for (let i = 0; i < 3; i++) {
      await table.getByLabel("Reps").nth(i).fill("6");
      await table.getByRole("button", { name: `Complete set ${i + 1}` }).click();
      await expect(table.getByRole("button", { name: `Undo set ${i + 1}` })).toBeVisible();
    }
  }
  await page.getByRole("timer").getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);

  // Two goals in one go.
  await openProfile(page);
  await goals(page).getByRole("button", { name: "Set a goal" }).click();
  await page.getByRole("dialog", { name: "New goal" }).getByRole("button", { name: /^A weight in an exercise/ }).click();
  const choose = page.getByRole("dialog", { name: "Set a goal" });
  await choose.getByRole("button", { name: /Barbell Squat/ }).click();
  await choose.getByRole("button", { name: /Barbell Bench Press/ }).click();
  await choose.getByRole("button", { name: "Continue with 2 exercises" }).click();
  const sheet = page.getByRole("dialog", { name: "Goal" });
  await sheet.getByRole("button", { name: "Higher goal for Barbell Squat" }).click();
  const squatGoal = await sheet.getByLabel("Goal weight for Barbell Squat").innerText();
  await sheet.getByRole("radio", { name: /^Faster/ }).click();
  await sheet.getByRole("button", { name: "Save 2 goals" }).click();
  await expect(goals(page).getByRole("listitem")).toHaveCount(2);
  await expect(goals(page)).toContainText(`100 / ${squatGoal}`);

  // The next workout suggests more, with the goal next to it.
  await start(page);
  const table = page.getByRole("table", { name: "Barbell Squat sets" });
  const today = page.getByRole("button", { name: "Barbell Squat: today's goal" });
  await expect(today).toContainText("Last time 100 kg × 6");
  await expect(today).toContainText(squatGoal);
  const more = (await table.getByLabel("Weight in kg").first().getAttribute("placeholder"))!;
  expect(Number(more)).toBeGreaterThan(100);
  await expect(today).toContainText(`${more} kg × 5`);

  // One tap goes back to last time, and it stays that way after a reload.
  await today.click();
  await page.getByRole("dialog", { name: "Barbell Squat: today's goal" }).getByRole("radio", { name: /Same as last time/ }).click();
  await expect(today).toContainText("Same as last time");
  await expect(table.getByLabel("Weight in kg").first()).toHaveAttribute("placeholder", "100");
  await page.reload();
  await expect(today).toContainText("Same as last time");
  await table.getByRole("button", { name: "Complete set 1" }).click();
  await expect(table.getByLabel("Weight in kg").first()).toHaveValue("100");
  await page.getByRole("button", { name: "Discard workout" }).click();
  await expect(startButton(page)).toBeVisible();

  // Off: no suggestion and no goals, and the previous column is back.
  await page.goto("/settings/workouts");
  const setting = page.getByRole("switch", { name: /Smart progression/ });
  await setting.click();
  await expect(setting).not.toBeChecked();
  await page.goto("/");
  await start(page);
  await expect(table).toContainText("100 kg × 6");
  await expect(today).toHaveCount(0);
  await page.getByRole("button", { name: "Discard workout" }).click();
  await openProfile(page);
  await expect(page.getByRole("region", { name: "Dashboard" })).toBeVisible();
  // Races and distances can still be set there.
  await expect(goals(page)).toContainText("Something to train for");
  await expect(goals(page).getByRole("listitem")).toHaveCount(0);
});

test("the suggestion box is left out when nothing changes, and stays in the menu", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await createRoutine(page);
  await start(page);
  // The squat falls short, so the same weight again. The bench press goes well.
  for (const [name, reps] of [["Barbell Squat", "4"], ["Barbell Bench Press - Medium Grip", "6"]] as const) {
    const table = page.getByRole("table", { name: `${name} sets` });
    for (let i = 0; i < 3; i++) {
      await table.getByLabel("Reps").nth(i).fill(reps);
      await table.getByRole("button", { name: `Complete set ${i + 1}` }).click();
      await expect(table.getByRole("button", { name: `Undo set ${i + 1}` })).toBeVisible();
    }
  }
  await page.getByRole("timer").getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await dismissCelebration(page);

  await start(page);
  await expect(page.getByRole("button", { name: "Barbell Bench Press - Medium Grip: today's goal" })).toContainText("+2.5 kg");
  await expect(page.getByRole("button", { name: "Barbell Squat: today's goal" })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Barbell Squat sets" }).getByLabel("Weight in kg").first()).toHaveAttribute("placeholder", "100");
  await page.getByRole("button", { name: "Barbell Squat options" }).click();
  await page.getByRole("menuitem", { name: "Today's goal" }).click();
  await expect(page.getByRole("dialog", { name: "Barbell Squat: today's goal" })).toContainText("Same weight again");
});
