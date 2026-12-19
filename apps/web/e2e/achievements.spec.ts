import { expect, test } from "@playwright/test";
import { logSquatWorkout, seenAchievementIds, signedIn } from "./helpers";

test("finishing a first workout celebrates once; profile and achievements page show progress", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await page.clock.install({ time: new Date("2026-12-16T17:00:00") });
  await signedIn(page);
  await page.goto("/profile");
  await expect(page.getByRole("region", { name: "Achievements" })).toContainText("0 of");
  await expect(page.getByRole("region", { name: "Achievements" })).toContainText("Finish your first workout");

  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const table = page.getByRole("table", { name: "Barbell Squat sets" });
  await table.getByLabel("Weight in kg").first().fill("100");
  await table.getByLabel("Reps").first().fill("10");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await page.getByRole("button", { name: "Finish" }).click();

  const party = page.getByRole("dialog", { name: "Achievement unlocked" });
  await expect(party).toContainText("First rep");
  await expect(party).toContainText("Small car"); // 1,000 kg
  // Tapping outside the card closes it too (and it stays closed).
  await page.mouse.click(10, 10);
  await expect(party).toHaveCount(0);
  // Dismissing saves "seen" in the background; a full page load could cut that write off (#21).
  await expect.poll(() => seenAchievementIds(page)).toContain("workouts-1");
  await page.goto("/achievements");
  await expect(party).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Achievements" })).toBeVisible();
  await expect(page.getByRole("listitem", { name: "First rep, unlocked" })).toContainText("Unlocked");
  await expect(page.getByRole("listitem", { name: "Getting started, locked" })).toContainText("1 / 10");
  // Badges are illustrated SVG medallions (no emoji); locked ones are marked by more than colour.
  await expect(page.getByRole("listitem", { name: "First rep, unlocked" }).locator('svg[data-art="party"]:not([data-locked])')).toBeVisible();
  await expect(page.getByRole("listitem", { name: "Getting started, locked" }).locator('svg[data-art="kettlebell"][data-locked]')).toBeVisible();

  // Seen once means seen: no repeat after a reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Achievements" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(party).toHaveCount(0);

  // A weekly goal of 1 turns this week into a streak.
  await page.goto("/settings/workouts");
  await page.getByRole("combobox", { name: /^Weekly goal/ }).selectOption("1");
  await expect(page.getByRole("combobox", { name: /^Weekly goal/ })).toHaveValue("1");
  await page.goto("/profile");
  await expect(page.getByRole("region", { name: "Overview" })).toContainText("Week streak1");
  await expect(page.getByRole("region", { name: "Weekly goal" })).toContainText("Weekly goal reached");
  await expect(page.getByRole("region", { name: "Achievements" })).toContainText("2 of");
});

test("no celebration for achievements earned before the feature was first opened on this device", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]); // the helper dismisses the first party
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
  await expect(page.getByRole("button", { name: "Start empty workout" })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByRole("dialog", { name: "Achievement unlocked" })).toHaveCount(0);
});
