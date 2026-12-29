import { expect, test, type Locator, type Page } from "@playwright/test";
import { autoConfirm, createSocialApi, createSyncStore, logSquatWorkout, signedIn } from "./helpers";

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

const SQUAT = { exerciseId: "00000000-0000-5000-8000-000000000003", name: "Barbell Squat" };
const LEGS = "00000000-0000-4000-8000-0000000000aa";
const feed = [
  { kind: "workout", id: LEGS, userId: ANNA, day: "2026-12-15", time: "18:20", place: { name: "Nordic Gym", kind: "gym" }, label: "Legs", minutes: 58, trainedWith: "Bo", highFives: [{ userId: "user-bo", name: "Bo" }, { userId: "user-cleo", name: "Cleo" }], exercises: [{ ...SQUAT, sets: 4 }, ...["Leg press", "Leg curl", "Calf raise", "Plank"].map((name, i) => ({ exerciseId: `00000000-0000-4000-8000-0000000000c${i}`, name }))] },
  { kind: "achievement", id: "a1", userId: ANNA, day: "2026-12-15", achievementId: "workouts-100", title: "Centurion" },
  { kind: "record", id: "r1", userId: ANNA, day: "2026-12-10", ...SQUAT, weightKg: 140, reps: 3 },
];

test("the high-five button says Sent at the tap and goes back if it didn't get through", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T12:00:00") });
  await signedIn(page);
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [{ userId: ANNA, name: "Anna", summary: annaSummary, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: [] }], incoming: [], outgoing: [], highFives: [], feed } }),
  );
  await page.route(`**/api/friends/${ANNA}/high-fives`, async (r) => {
    await answered;
    await r.fulfill({ status: 500, json: { error: "no" } });
  });
  await page.goto("/friends");
  const button = page.getByRole("button", { name: "High-five Anna's Legs" });
  await button.click();
  await expect(button).toBeDisabled();
  await expect(button.getByText("Sent")).toHaveCSS("opacity", "1");
  await expect(button.getByText("High-five")).toHaveCSS("opacity", "0");
  answer();
  await expect(button).toBeEnabled();
  await expect(button.getByText("High-five")).toHaveCSS("opacity", "1");
});

test("what a card holds scrolls behind the tab bar, not over it", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T12:00:00") });
  await signedIn(page);
  const more = Array.from({ length: 4 }, (_, i) => ({ ...feed[0]!, id: `00000000-0000-4000-8000-0000000000d${i}` }));
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [{ userId: ANNA, name: "Anna", summary: annaSummary, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: [] }], incoming: [], outgoing: [], highFives: [], feed: [...feed, ...more] } }),
  );
  await page.goto("/friends");
  const bar = page.getByRole("navigation", { name: "Main" });
  const card = page.getByRole("article", { name: "Anna: Legs" }).nth(1);
  for (const part of [card.getByRole("button", { name: "High-five Anna's Legs" }), card.getByRole("button", { name: /^Anna/ })]) {
    await expect(part).toBeVisible();
    const onTop = await part.evaluate((el, nav) => {
      const middle = (e: Element) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; };
      window.scrollBy(0, middle(el) - middle(nav!));
      const a = el.getBoundingClientRect();
      const b = nav!.getBoundingClientRect();
      const x = (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2;
      return { overlap: Math.abs(middle(el) - middle(nav!)) < 2 && x > b.left && x < a.right, bar: nav!.contains(document.elementFromPoint(x, middle(nav!))) };
    }, await bar.elementHandle());
    expect(onTop).toEqual({ overlap: true, bar: true });
  }
});

/** Presses the middle of a card, below its title, long enough for the press effect to show. */
async function pressCard(page: Page, card: Locator) {
  await card.scrollIntoViewIfNeeded();
  const [box, title] = [(await card.boundingBox())!, (await card.locator("[data-open]").boundingBox())!];
  const y = Math.max(box.y + box.height / 2, title.y + title.height + 12);
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await expect(card).toHaveCSS("scale", "0.98");
  await page.mouse.up();
}

test("a tap anywhere on a workout card opens it, on Friends and on the profile @android", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [{ userId: ANNA, name: "Anna", summary: annaSummary, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: [] }], incoming: [], outgoing: [], highFives: [], feed } }),
  );
  await page.goto("/friends");
  await pressCard(page, page.getByRole("article", { name: "Anna: Legs" }));
  await expect(page.getByRole("heading", { level: 1, name: "Legs" })).toBeVisible();

  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);
  await page.goto("/profile");
  await page.getByRole("tab", { name: "Activities" }).click();
  await pressCard(page, page.getByRole("article").first());
  await expect(page).toHaveURL(/\/workouts\//);
});

test("friends: everyone's week, the feed, a high-five, a friend's page and adding someone", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T12:00:00") });
  await signedIn(page);
  const given: { kind: string; ref: string }[] = [];
  await page.route("**/api/friends/**", async (r) => {
    const url = r.request().url();
    if (url.endsWith(`/${ANNA}/high-fives`)) given.push(r.request().postDataJSON() as { kind: string; ref: string });
    await r.fulfill({ status: url.endsWith("/requests") ? 202 : 200, json: { ok: true } });
  });
  // Registered after the catch-all so these win.
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [{ userId: ANNA, name: "Anna", summary: annaSummary, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: given }], incoming: [], outgoing: [], highFives: [], feed } }),
  );
  await page.route("**/api/friends/badge", (r) => r.fulfill({ json: { incoming: 0, highFives: 0 } }));
  await page.goto("/friends");

  const people = page.getByRole("region", { name: "Your friends" });
  await expect(people.getByRole("button", { name: "You: 0 of 3 workouts this week, 0 week streak" })).toBeVisible();
  const anna = people.getByRole("button", { name: "Anna: 3 of 3 workouts this week, 5 week streak" });
  await expect(anna).toBeVisible();

  const workout = page.getByRole("region", { name: "Latest" }).getByRole("article", { name: "Anna: Legs" });
  await expect(workout).toContainText("Yesterday, 06:20 PM · with Bo");
  await expect(workout).toContainText("Nordic Gym");
  await expect(workout).toContainText("Time58 min");
  await expect(workout.getByRole("listitem").first()).toHaveText("4 ×Barbell Squat");
  // Who else gave it one.
  await workout.getByRole("button", { name: "High-fives from Bo and Cleo" }).click();
  const givers = page.getByRole("dialog", { name: "High-fives" });
  await expect(givers.getByRole("listitem")).toHaveText(["BBo", "CCleo"]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Latest" })).toContainText("Anna earned a badge");
  await expect(page.getByRole("button", { name: /Anna set a new record/ })).toContainText("Barbell Squat · 140 kg × 3");
  await workout.getByRole("button", { name: "High-five Anna's Legs" }).click();
  await expect(workout.getByRole("button", { name: "High-five Anna's Legs – sent" })).toBeDisabled();
  await expect(workout.getByRole("button", { name: "High-fives from You, Bo and Cleo" })).toBeVisible();
  expect(given).toEqual([{ kind: "workout", ref: LEGS }]);

  await anna.click();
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
  expect(given[1]).toEqual({ kind: "streak", ref: "2026-12-14" });
  await expect(page.getByRole("button", { name: "High-five Anna's Legs – sent" })).toBeDisabled();

  // The workout on a page of its own.
  await page.getByRole("tab", { name: "Activities" }).click();
  await page.getByRole("article", { name: "Legs" }).getByRole("button", { name: "Legs", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Legs" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Exercises" }).getByRole("listitem")).toHaveCount(5);
  await page.getByRole("button", { name: "Anna's profile" }).click();
  await expect(page.getByRole("tab", { name: "Overview" })).toBeVisible();

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Friends" }).click();
  await page.getByRole("button", { name: "Add friend" }).click();
  const add = page.getByRole("dialog", { name: "Add a friend" });
  await add.getByLabel("Friend's email").fill("cleo@example.com");
  await add.getByRole("button", { name: "Add", exact: true }).click();
  await expect(add.getByRole("status")).toContainText("If cleo@example.com uses Crosscut");
});

test("the bell holds what waits for an answer, and confirms what you accept", async ({ page }) => {
  await signedIn(page);
  const server = { accepted: false, seen: false, fail: true };
  const friend = (userId: string, name: string) => ({ userId, name, summary: null, updatedAt: null, givenHighFives: [] });
  await page.route("**/api/friends/**", async (r) => {
    const url = r.request().url();
    if (url.endsWith("/high-fives/seen")) server.seen = true;
    if (url.endsWith("/accept")) {
      if (server.fail) return r.fulfill({ status: 500, json: { error: "x" } });
      server.accepted = true;
    }
    await r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/friends", (r) =>
    r.fulfill({
      json: {
        friends: [friend(ANNA, "Anna"), ...(server.accepted ? [friend("user-bo", "Bo")] : [])],
        incoming: server.accepted ? [] : [{ id: "00000000-0000-4000-8000-000000000001", name: "Bo", email: "bo@example.com", createdAt: "2026-12-16T08:00:00.000Z" }],
        outgoing: [],
        cheers: server.seen ? [] : [{ id: "00000000-0000-4000-8000-000000000003", fromName: "Bo", cheer: "got-this", createdAt: "2026-12-16T09:00:00.000Z" }],
        highFives: server.seen ? [] : [{ id: "00000000-0000-4000-8000-000000000002", fromName: "Anna", kind: "streak", createdAt: "2026-12-16T09:00:00.000Z" }],
      },
    }),
  );
  await page.route("**/api/friends/badge", (r) => r.fulfill({ json: { incoming: server.accepted ? 0 : 1, highFives: server.seen ? 0 : 1, cheers: server.seen ? 0 : 1 } }));

  await page.goto("/");
  const tab = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /Friends/ });
  await expect(tab.getByLabel("3 new")).toBeVisible();
  await tab.click();
  await expect(page.getByRole("region", { name: "Your friends" })).toContainText("Not sharing");
  await expect(page.getByRole("region", { name: "Friend requests" })).toHaveCount(0);
  expect(server.seen).toBe(false);
  await page.getByRole("button", { name: "Notifications, 3 new" }).click();

  // Opening the page is what marks high-fives as seen; they stay there to read.
  await expect(page.getByRole("region", { name: "High-fives" })).toContainText("Anna high-fived your streak");
  await expect(page.getByRole("region", { name: "Cheers" })).toContainText("You've got this!");
  await expect.poll(() => server.seen).toBe(true);
  await expect(tab.getByLabel("1 new")).toBeVisible();

  const requests = page.getByRole("region", { name: "Friend requests" });
  await requests.getByRole("button", { name: "Accept Bo" }).click();
  await expect(requests.getByRole("alert")).toContainText("Couldn't reach the server");
  server.fail = false;
  await requests.getByRole("button", { name: "Accept Bo" }).click();
  await expect(requests.getByRole("status")).toContainText("You and Bo are friends");
  await expect(requests).toHaveCount(0); // folded away
  await expect(tab.getByLabel(/new/)).toHaveCount(0);

  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your friends" }).getByRole("button", { name: "Bo" })).toBeVisible();
});

test("answer a cheer, and open what a high-five was for", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("tab", { name: "Activities" }).click();
  await page.getByRole("article").first().getByRole("button").first().click();
  await expect(page).toHaveURL(/\/workouts\//);
  const workoutId = page.url().split("/").at(-1)!;

  const at = "2026-12-16T09:00:00.000Z";
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const replies: Record<string, string> = {};
  let online = false;
  await page.route("**/api/friends/**", (r) => r.fulfill({ json: { ok: true } }));
  await page.route("**/api/friends/cheers/*/reply", async (r) => {
    if (!online) return r.fulfill({ status: 500, json: { error: "no" } });
    replies[r.request().url().split("/").at(-2)!] = (r.request().postDataJSON() as { reply: string }).reply;
    await r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/friends", (r) =>
    r.fulfill({
      json: {
        friends: [{ userId: ANNA, name: "Anna", summary: annaSummary, updatedAt: at, givenHighFives: [] }],
        incoming: [],
        outgoing: [],
        cheers: [{ id: id(1), fromName: "Anna", cheer: "together", createdAt: at, seen: true }, { id: id(2), fromName: "Bo", cheer: "got-this", createdAt: at }].filter((c) => !replies[c.id]),
        cheerReplies: [{ id: id(3), fromName: "Cleo", cheer: "together", reply: "later", createdAt: at }],
        newFriends: [{ id: id(4), userId: ANNA, name: "Anna" }],
        highFives: [
          { id: id(5), fromName: "Anna", kind: "workout", ref: workoutId, createdAt: at },
          { id: id(6), fromName: "Bo", kind: "workout", ref: id(9), createdAt: at },
          { id: id(7), fromName: "Cleo", kind: "streak", ref: "2026-12-14", createdAt: at },
        ],
      },
    }),
  );
  await page.goto("/friends/notifications");

  const cheers = page.getByRole("region", { name: "Cheers" });
  await expect(cheers).toContainText("Another timeYou said: Want to train together?");
  const question = cheers.getByRole("group", { name: "Answer Anna" });
  await question.getByRole("button", { name: "I'm in!" }).click();
  await expect(cheers.getByRole("alert")).toContainText("Couldn't reach the server");
  online = true;
  await question.getByRole("button", { name: "I'm in!" }).click();
  await expect(cheers.getByRole("status")).toContainText("You said: I'm in!");
  await expect(question).toHaveCount(0);
  await cheers.getByRole("group", { name: "Answer Bo" }).getByRole("button", { name: "Thanks!" }).click();
  await expect(cheers.getByRole("status").filter({ hasText: "Thanks!" })).toBeVisible();
  expect(replies).toEqual({ [id(1)]: "yes", [id(2)]: "thanks" });

  const fives = page.getByRole("region", { name: "High-fives" });
  await expect(fives.getByRole("button")).toHaveCount(2); // Bo's was for a workout that is gone
  await expect(fives).toContainText("Bo high-fived your workout");
  await fives.getByRole("button", { name: /Anna high-fived your workout.*Today/ }).click();
  await expect(page).toHaveURL(new RegExp(`/workouts/${workoutId}$`));
  await page.getByRole("button", { name: "Back" }).click();
  await fives.getByRole("button", { name: /streak/ }).click();
  await expect(page).toHaveURL(/\/week$/);
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("region", { name: "New friends" }).getByRole("button", { name: /Anna/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Anna" })).toBeVisible();
});

test("an old summary doesn't show a streak that has lapsed", async ({ page }) => {
  await page.clock.install({ time: new Date("2027-01-06T12:00:00") }); // three weeks later
  await signedIn(page);
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [{ userId: ANNA, name: "Anna", summary: annaSummary, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: [] }], incoming: [], outgoing: [], highFives: [] } }),
  );
  await page.goto("/friends");
  await expect(page.getByRole("region", { name: "Your friends" }).getByRole("button", { name: /^Anna: 0 of 3 .* 0 week streak$/ })).toBeVisible();
});

test("your summary is published after a workout, and the sharing switches update it", async ({ page }) => {
  await autoConfirm(page);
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

test("hold a friend to cheer them on, once a day", { tag: "@android" }, async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T12:00:00") });
  await signedIn(page);
  let lastCheer: { cheer: string; day: string } | null = null;
  let online = false;
  let thisWeek = 1;
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [{ userId: ANNA, name: "Anna", summary: { ...annaSummary, thisWeek }, updatedAt: "2026-12-15T20:00:00.000Z", givenHighFives: [], lastCheer }], incoming: [], outgoing: [], highFives: [], feed } }),
  );
  await page.route(`**/api/friends/${ANNA}/cheers`, async (r) => {
    if (online) lastCheer = r.request().postDataJSON() as typeof lastCheer;
    await r.fulfill(online ? { status: 201, json: { ok: true } } : { status: 500, json: { error: "no" } });
  });
  await page.goto("/friends");
  const anna = page.getByRole("button", { name: /^Anna: \d of 3/ });
  const sheet = page.getByRole("dialog", { name: "Cheer Anna on" });
  const hint = page.getByText("Hold a friend to cheer them on");
  await expect(hint).toBeVisible();

  const cdp = await page.context().newCDPSession(page);
  const finger = async (during: () => Promise<void>, dx = 0) => {
    const box = (await anna.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + 30];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    if (dx) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y }] });
    await during();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const hold = () =>
    finger(async () => {
      await expect(sheet).toBeVisible();
      // iOS would otherwise select the text the finger is on by now.
      await expect(sheet.getByRole("heading")).toHaveCSS("user-select", "none");
    });

  await finger(() => page.waitForTimeout(700), -40); // scrolling the row
  await expect(sheet).toBeHidden();

  await hold();
  await page.waitForTimeout(200); // lifting the finger must not close it
  await expect(sheet).toBeVisible();
  const send = sheet.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();
  await sheet.getByRole("radio", { name: "I'm rooting for you" }).click();
  await send.click();
  await expect(sheet.getByRole("alert")).toContainText("Couldn't reach the server");
  online = true;
  await send.click();
  await expect(sheet.getByRole("button", { name: "Sent" })).toBeDisabled();
  await expect(sheet).toBeHidden();
  expect(lastCheer).toEqual({ cheer: "rooting", day: "2026-12-16" });
  await expect(page.getByRole("button", { name: /^Anna: .*cheered on today/ })).toBeVisible();
  await expect(hint).toBeHidden();

  await hold();
  await expect(sheet.getByRole("radio", { name: "I'm rooting for you" })).toBeChecked();
  await expect(sheet.getByRole("button", { name: "Sent" })).toBeDisabled();
  await expect(sheet).toContainText("You can send a new one tomorrow");
  await page.keyboard.press("Escape");

  // With the weekly goal reached there are congratulations to pick from instead.
  thisWeek = 3;
  lastCheer = null;
  await page.reload();
  const congratulate = page.getByRole("dialog", { name: "Congratulate Anna" });
  await finger(() => expect(congratulate).toBeVisible());
  await congratulate.getByRole("radio", { name: "Nicely done!" }).click();
  await congratulate.getByRole("button", { name: "Send" }).click();
  await expect(congratulate).toBeHidden();
  expect(lastCheer).toEqual({ cheer: "nicely-done", day: "2026-12-16" });

  await anna.click(); // a tap still opens the page
  await expect(page.getByRole("heading", { name: "Anna" })).toBeVisible();
});
