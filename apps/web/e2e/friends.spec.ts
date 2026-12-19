import { expect, test } from "@playwright/test";
import { createSocialApi, createSyncStore, logSquatWorkout, signedIn } from "./helpers";

const ANNA = "user-anna";
const annaSummary = {
  weekStart: "2026-12-14",
  weeklyGoal: 3,
  thisWeek: 3,
  streak: 5,
  workoutsThisMonth: 9,
  totalWorkouts: 120,
  lastWorkout: { id: "00000000-0000-4000-8000-0000000000aa", day: "2026-12-15", label: "Legs" },
  achievements: { unlocked: 12, total: 30, recent: [{ id: "workouts-100", icon: "🥈", title: "Centurion", day: "2026-12-15" }] },
  records: [{ exerciseId: "00000000-0000-4000-8000-0000000000bb", name: "Barbell Squat", weightKg: 140, reps: 3, day: "2026-12-10" }],
};

test("friends: see a high-five, accept a request, view a friend and high-five their streak", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T12:00:00") });
  await signedIn(page);
  let accepted = false;
  const given: { kind: string; ref: string }[] = [];
  const posts: string[] = [];
  const friendsJson = () => ({
    friends: [
      { userId: ANNA, name: "Anna", summary: annaSummary, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: given },
      ...(accepted ? [{ userId: "user-bo", name: "Bo", summary: null, updatedAt: null, givenHighFives: [] }] : []),
    ],
    incoming: accepted ? [] : [{ id: "00000000-0000-4000-8000-000000000001", name: "Bo", email: "bo@example.com", createdAt: "2026-12-16T08:00:00.000Z" }],
    outgoing: [],
    highFives: posts.includes("seen") ? [] : [{ id: "00000000-0000-4000-8000-000000000002", fromName: "Anna", kind: "streak", createdAt: "2026-12-16T09:00:00.000Z" }],
  });
  await page.route("**/api/friends/**", async (r) => {
    const url = r.request().url();
    if (url.endsWith("/high-fives/seen")) posts.push("seen");
    else if (url.endsWith("/accept")) accepted = true;
    else if (url.endsWith(`/${ANNA}/high-fives`)) given.push(r.request().postDataJSON() as { kind: string; ref: string });
    else if (url.endsWith("/requests")) posts.push("request");
    await r.fulfill({ status: url.endsWith("/requests") ? 202 : 200, json: { ok: true } });
  });
  // Registered after the catch-all so these win.
  await page.route("**/api/friends", (r) => r.fulfill({ json: friendsJson() }));
  await page.route("**/api/friends/badge", (r) => r.fulfill({ json: { incoming: 1, highFives: 1 } }));

  await page.goto("/");
  const tab = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /Friends/ });
  await expect(tab.getByLabel("2 new")).toBeVisible();
  await tab.click();

  await expect(page.getByRole("region", { name: "High-fives" })).toContainText("Anna high-fived your streak");
  await expect.poll(() => posts.includes("seen")).toBe(true);

  const list = page.getByRole("region", { name: "Your friends" });
  await expect(list).toContainText("Legs · yesterday");
  await expect(list.getByLabel("5 week streak")).toBeVisible();

  await page.getByRole("region", { name: "Friend requests" }).getByRole("button", { name: "Accept" }).click();
  await expect(page.getByRole("region", { name: "Friend requests" })).toHaveCount(0);
  await expect(list).toContainText("Not sharing");
  await expect(tab.getByLabel(/new/)).toHaveCount(0);

  await list.getByRole("button", { name: /Anna/ }).click();
  await expect(page.getByRole("heading", { name: "Anna" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Streak" })).toContainText("5 weeks");
  await expect(page.getByRole("region", { name: "Streak" })).toContainText("3/3 this week");
  await expect(page.getByRole("region", { name: "Personal records" })).toContainText("140 kg × 3");
  await expect(page.getByRole("region", { name: "Achievements" })).toContainText("Centurion");
  // The summary still carries an old emoji icon: the badge art comes from the achievement id instead.
  await expect(page.getByRole("region", { name: "Achievements" }).locator('svg[data-art="medal-silver"]')).toBeVisible();
  await expect(page.getByRole("region", { name: "Achievements" })).not.toContainText("🥈");

  await page.getByRole("button", { name: "High-five Anna's streak" }).click();
  await expect(page.getByRole("button", { name: "High-five Anna's streak – sent" })).toBeDisabled();
  expect(given).toEqual([{ kind: "streak", ref: "2026-12-14" }]);
  await expect(page.getByRole("button", { name: "High-five Anna's workout" })).toBeEnabled();

  await page.getByRole("button", { name: "Back" }).click();
  await page.getByLabel("Friend's email").fill("cleo@example.com");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("region", { name: "Add a friend" }).getByRole("status")).toContainText("If cleo@example.com uses Liftlog");
});

test("an old summary doesn't show a streak that has lapsed", async ({ page }) => {
  await page.clock.install({ time: new Date("2027-01-06T12:00:00") }); // three weeks later
  await signedIn(page);
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [{ userId: ANNA, name: "Anna", summary: annaSummary, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: [] }], incoming: [], outgoing: [], highFives: [] } }),
  );
  await page.goto("/friends");
  await expect(page.getByRole("region", { name: "Your friends" }).getByLabel("0 week streak")).toBeVisible();
});

test("your summary is published after a workout, and the sharing switches update it", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  const social = createSocialApi();
  await signedIn(page, createSyncStore(), social);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);
  // Published after the post-workout sync (debounced 1.5 s); allow for a slow machine.
  await expect.poll(() => (social.summaries.at(-1) as { totalWorkouts?: number } | undefined)?.totalWorkouts, { timeout: 15_000 }).toBe(1);
  const last = social.summaries.at(-1) as { records?: { weightKg: number }[]; lastWorkout: { label: string } };
  expect(last.records?.[0]?.weightKg).toBe(100);
  expect(JSON.stringify(last)).not.toMatch(/T\d\d:\d\d/);

  await page.goto("/settings/friends");
  await page.getByLabel("Include personal records").click();
  await expect(page.getByLabel("Include personal records")).not.toBeChecked();
  await expect.poll(() => social.settingsPuts.at(-1)?.shareRecords, { timeout: 15_000 }).toBe(false);
  await expect.poll(() => "records" in (social.summaries.at(-1) ?? {}), { timeout: 15_000 }).toBe(false);
  await page.getByLabel("Share with friends").click();
  await expect(page.getByLabel("Include personal records")).toBeDisabled();
  await expect.poll(() => social.settingsPuts.at(-1)?.shareProfile).toBe(false);
});
