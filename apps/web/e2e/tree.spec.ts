import { expect, test } from "@playwright/test";
import { autoConfirm, logSquatWorkout, signedIn } from "./helpers";

const ANNA = "user-anna";

test("a workout grows this week's ring, and the tree opens from the Profile", { tag: "@android" }, async ({ page }) => {
  await autoConfirm(page);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Achievement unlocked" }), async (d) => {
    await d.getByRole("button", { name: "Nice!" }).click();
  });
  await page.clock.install({ time: new Date("2026-12-16T12:00:00") });
  await signedIn(page);
  await page.goto("/profile");
  await expect(page.getByRole("region", { name: "Your tree" })).toContainText("A new ring starts with your next workout");

  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]], { keepFinishPage: true });
  const grown = page.getByRole("region", { name: "Your tree" });
  await expect(grown.getByRole("heading")).toHaveText("Your ring grew");
  await expect(grown).toContainText("1 of 3 this week · week 51 of 53");
  await page.getByRole("button", { name: "Done", exact: true }).click();

  await page.goto("/profile");
  await page.getByRole("button", { name: "Open your tree" }).click();
  await expect(page).toHaveURL(/\/tree$/);
  await expect(page.getByRole("heading", { name: "2026", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Week", exact: true })).toContainText("1 lifting day");
  await expect(page.getByRole("region", { name: "What it is made of" })).toContainText("Oak");
});

test("a friend's trees are on their profile, earlier years too", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T12:00:00") });
  await signedIn(page);
  const summary = {
    weekStart: "2026-12-14", weeklyGoal: 3, thisWeek: 2, streak: 5, workoutsThisMonth: 9, totalWorkouts: 120, lastWorkout: null, achievements: { unlocked: 0, total: 30, recent: [] },
    trees: [{ year: 2025, rings: Array.from({ length: 30 }, () => ({ yoga: 2 })) }, { year: 2026, rings: [...Array.from({ length: 50 }, () => ({ running: 2, heavy: 1 })), { running: 2 }] }],
  };
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [{ userId: ANNA, name: "Anna", summary, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: [] }], incoming: [], outgoing: [], highFives: [], feed: [] } }),
  );
  await page.goto(`/friends/${ANNA}`);
  const trees = page.getByRole("region", { name: "Anna's trees" });
  await expect(trees).toContainText("Week 51 of 53");

  await trees.getByRole("button", { name: "Open Anna's 2025" }).click();
  await expect(page).toHaveURL(new RegExp(`/friends/${ANNA}/tree/2025$`));
  await expect(page.getByRole("heading", { name: "2025", exact: true })).toBeVisible();
  const made = page.getByRole("region", { name: "What it is made of" });
  await expect(made).toContainText("60 yoga sessions");

  await page.getByRole("button", { name: "Year after" }).click();
  await expect(made).toContainText("102 runs");
  await expect(page.getByRole("region", { name: "Week", exact: true })).toContainText("2 runs");
  await page.getByRole("slider", { name: "Week" }).fill("0");
  await expect(page.getByRole("region", { name: "Week", exact: true })).toContainText("1 heavy day");
});
