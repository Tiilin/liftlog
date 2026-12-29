import { expect, test } from "@playwright/test";
import { autoConfirm, choose, logSquatWorkout, seenAchievementIds, setMeta, signedIn, startButton, startEmptyWorkout } from "./helpers";

test("finishing a first workout celebrates once; profile and achievements page show progress", async ({ page }) => {
  await autoConfirm(page);
  await page.clock.install({ time: new Date("2026-12-16T17:00:00") });
  await signedIn(page);
  await page.goto("/profile");
  await expect(page.getByRole("region", { name: "Achievements" })).toContainText("0 of");
  await expect(page.getByRole("region", { name: "Achievements" })).toContainText("Finish your first workout");

  await page.goto("/");
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const table = page.getByRole("table", { name: "Barbell Squat sets" });
  await table.getByLabel("Weight in kg").first().fill("100");
  await table.getByLabel("Reps").first().fill("10");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await page.getByRole("button", { name: "Finish" }).click();

  // The finish page shows what this workout unlocked, so the popup doesn't repeat it.
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByRole("heading", { level: 2 })).toHaveText("First workout done");
  const unlocked = finish.getByRole("region", { name: "Achievements unlocked" });
  await expect(unlocked).toContainText("First rep");
  await expect(unlocked).toContainText("Small car"); // 1,000 kg
  await expect(unlocked.locator('svg[data-art="party"]')).toBeVisible();
  const party = page.getByRole("dialog", { name: "Achievement unlocked" });
  await expect(party).toHaveCount(0);
  await finish.getByRole("button", { name: "Done" }).click();
  await expect(finish).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(party).toHaveCount(0);
  // Done saves "seen"; wait for it before a full page load (#21).
  await expect.poll(() => seenAchievementIds(page)).toContain("workouts-1");
  await page.goto("/achievements");
  await expect(party).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Achievements" })).toBeVisible();
  // One card per group; tapping it opens the whole list.
  await page.getByRole("button", { name: /^Training/ }).click();
  await expect(page.getByRole("heading", { name: "Training", level: 1 })).toBeVisible();
  await expect(page.getByRole("listitem", { name: "First rep, unlocked" })).toContainText("Unlocked");
  await expect(page.getByRole("listitem", { name: "Getting started, locked" })).toContainText("1 / 10");
  // Badges are illustrated SVG medallions (no emoji); locked ones are marked by more than colour.
  await expect(page.getByRole("listitem", { name: "First rep, unlocked" }).locator('svg[data-art="party"]:not([data-locked])')).toBeVisible();
  await expect(page.getByRole("listitem", { name: "Getting started, locked" }).locator('svg[data-art="kettlebell"][data-locked]')).toBeVisible();

  // Seen once means seen: no repeat after a reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Training", level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(party).toHaveCount(0);

  // A weekly goal of 1 turns this week into a streak.
  await page.goto("/settings/workouts");
  await choose(page, "Weekly goal", "1 / week");
  await expect(page.getByLabel("Weekly goal", { exact: true })).toHaveText("1 / week");
  await page.goto("/profile");
  await expect(page.getByRole("region", { name: "Overview" })).toContainText("Week streak1");
  await expect(page.getByRole("region", { name: "Your tree" })).toContainText("This week's ring is whole");
  await expect(page.getByRole("region", { name: "Achievements" })).toContainText("2 of");
});

test("with Rewards off, new achievements get the popup instead", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/settings/workouts");
  await page.getByRole("switch", { name: /Rewards/ }).click();
  // No full page load here: it could drop the setting before it is saved. The helper opens Workout in the app.
  await logSquatWorkout(page, [["100", "10"]], { keepFinishPage: true });
  const party = page.getByRole("dialog", { name: "Achievement unlocked" });
  await expect(party).toContainText("First rep");
  await expect(page.getByRole("dialog", { name: "Workout complete" })).toHaveCount(0);
  // Tapping outside the card closes it too (and it stays closed).
  await page.mouse.click(10, 10);
  await expect(party).toHaveCount(0);
  await expect.poll(() => seenAchievementIds(page)).toContain("workouts-1");
});

test("no celebration for achievements earned before the feature was first opened on this device", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]); // the helper closes the finish page
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const req = indexedDB.open("liftlog");
        req.onsuccess = () => {
          const tx = req.result.transaction("meta", "readwrite");
          tx.objectStore("meta").delete("achievements.seen");
          tx.oncomplete = () => resolve();
        };
      }),
  );
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByRole("dialog", { name: "Achievement unlocked" })).toHaveCount(0);
});

test("a 10 km run unlocks achievements, biggest first, and moves the next step along", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await startButton(page).click();
  await page.getByRole("button", { name: /^Activity/ }).click();
  await page.getByRole("dialog", { name: "Start activity" }).getByRole("button", { name: /^Run/ }).click();
  await page.getByRole("button", { name: "Start clock" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  const sheet = page.getByRole("dialog", { name: "Run done" });
  await sheet.getByLabel("Distance (km)").fill("10");
  await sheet.getByLabel("Minutes").fill("55");
  await sheet.getByRole("button", { name: "Save" }).click();
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  const unlocked = finish.getByRole("region", { name: /chievements unlocked/ });
  await expect(unlocked).toContainText(/Ten K.*Five K/);
  await finish.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => seenAchievementIds(page)).toContain("run-10");

  await page.goto("/achievements");
  await page.getByRole("button", { name: /^Distance, \d+ of \d+ unlocked/ }).click();
  await expect(page.getByRole("listitem", { name: "Ten K, unlocked" })).toBeVisible();
  // Only the next step has a progress bar.
  await expect(page.getByRole("listitem", { name: "Half marathon, locked" })).toContainText("10 / 21.1 km");
  await expect(page.getByRole("listitem", { name: "Marathon, locked", exact: true })).not.toContainText("/ 42.2 km");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Achievements", level: 1 })).toBeVisible();
});

test("achievements added in an update unlock quietly for old workouts", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);
  // As stored by the app before the update: watching for long, and without the badge it has now earned.
  await setMeta(page, "achievements.seen", JSON.stringify({ since: "2020-01-01T00:00:00.000Z", ids: [] }));
  await page.reload();
  await expect.poll(() => seenAchievementIds(page)).toContain("workouts-1");
  await expect(page.getByRole("dialog", { name: "Achievement unlocked" })).toHaveCount(0);
});
