import { expect, test } from "@playwright/test";
import { autoConfirm, createSyncStore, logSquatWorkout, signedIn } from "./helpers";

test("a workout logged on one device appears on another after sync", async ({ browser }) => {
  const server = createSyncStore();
  const phone = await browser.newPage();
  const laptop = await browser.newPage();
  await autoConfirm(phone);

  await signedIn(phone, server);
  await phone.goto("/");
  await logSquatWorkout(phone, [["100", "5"], ["105", "3"]]);

  // Finishing triggers a sync; Profile reports it.
  await phone.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await phone.getByRole("button", { name: "Settings" }).click();
  await phone.getByRole("button", { name: /^Data/ }).click();
  await expect(phone.getByRole("status", { name: "Sync status" })).toContainText("Up to date");
  expect([...server.rows.values()].filter((r) => r.table === "workoutSets")).toHaveLength(2);

  // A fresh device pulls everything on start.
  await signedIn(laptop, server);
  await laptop.goto("/history");
  await expect(laptop.getByRole("main")).toContainText("1 exercise · 2 sets · 815 kg");
  // Old history arriving by sync is not celebrated on the new device.
  await expect(laptop.getByRole("dialog", { name: "Achievement unlocked" })).toHaveCount(0);
  await laptop.getByRole("main").getByRole("button", { name: /1 exercise/ }).click();
  await expect(laptop.getByRole("region", { name: "Exercises" })).toContainText("2 sets 3–5 reps 100–105 kg");
});

test("changes made offline sync when back online", async ({ page, context }) => {
  const server = createSyncStore();
  await autoConfirm(page);
  await signedIn(page, server);
  await page.goto("/");
  await context.setOffline(true);
  await logSquatWorkout(page, [["80", "8"]]);
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Data/ }).click();
  await expect(page.getByRole("status", { name: "Sync status" })).not.toContainText("Up to date");
  expect(server.rows.size).toBe(0);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("status", { name: "Sync status" })).toContainText("Up to date");
  const live = [...server.rows.values()].filter((r) => !(r.row as { deletedAt?: string | null }).deletedAt);
  expect(live.map((r) => r.table).sort()).toEqual(["workoutExercises", "workoutSets", "workouts"]);
});
