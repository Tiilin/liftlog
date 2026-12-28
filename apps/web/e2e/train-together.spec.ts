import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, createSyncStore, logSquatWorkout, openRoutines, signedIn, startEmptyWorkout, tagFriends } from "./helpers";

const SQUAT = "00000000-0000-5000-8000-000000000003";
const INVITE = "00000000-0000-4000-8000-0000000000aa";

/** Stand-in for the server's part of training together: Anna is a friend, and her half comes from here. */
async function annasServer(page: Page, { friends = true, together = true, more = [] as { userId: string; name: string }[] } = {}) {
  const server = {
    /** Anna logged a workout with the user, waiting for an answer. */
    invite: false,
    /** The user's own workout from the same time. */
    mine: null as { exercises: number; sets: number } | null,
    /** Others in the workout Anna logged. */
    others: undefined as { userId: string | null; name: string }[] | undefined,
    answers: [] as unknown[],
    lastSetsUrls: [] as string[],
    store: createSyncStore(),
  };
  await signedIn(page, server.store);
  const summary = {
    weekStart: "2026-12-14", weeklyGoal: 3, thisWeek: 1, streak: 1, workoutsThisMonth: 1, totalWorkouts: 1,
    lastWorkout: { id: INVITE, day: "2026-12-15", label: "Legs" }, achievements: { unlocked: 0, total: 40, recent: [] },
  };
  const anna = { userId: "u2", name: "Anna", summary, updatedAt: null, givenHighFives: [], avatarHash: null, workoutsTogether: together ? 1 : 0, lastWorkoutWith: "Bo" };
  const invite = () => ({ id: INVITE, fromName: "Anna", startedAt: "2026-12-20T10:00:00.000Z", theirs: { exercises: 1, sets: 2 }, mine: server.mine, others: server.others });
  await page.route("**/api/friends", (r) => r.fulfill({ json: { friends: friends ? [anna] : [], incoming: [], outgoing: [], highFives: [], workoutInvites: server.invite ? [invite()] : [] } }));
  await page.route("**/api/friends/badge", (r) => r.fulfill({ json: { incoming: 0, highFives: 0, workoutInvites: server.invite ? 1 : 0, partners: friends ? [{ userId: "u2", name: "Anna" }, ...more] : [] } }));
  const set = { setType: "normal", weightKg: 60, reps: 8, durationSeconds: null, distanceM: null };
  await page.route("**/api/partners/u2/last-sets*", (r) => {
    server.lastSetsUrls.push(r.request().url());
    return r.fulfill({ json: { exercises: together ? [{ exerciseId: SQUAT, tracking: "weight_reps", sets: [set, set, set] }] : [] } });
  });
  for (const f of more) await page.route(`**/api/partners/${f.userId}/last-sets*`, (r) => r.fulfill({ json: { exercises: [] } }));
  await page.route("**/api/partners/invites/*", (r) => {
    if (r.request().method() === "POST") {
      server.answers.push(r.request().postDataJSON());
      server.invite = false;
      return r.fulfill({ json: { ok: true } });
    }
    const completedAt = "2026-12-20T10:10:00.000Z";
    return r.fulfill({
      json: {
        ...invite(), from: { userId: "u2", name: "Anna" }, finishedAt: "2026-12-20T11:00:00.000Z", variant: null, routineId: null,
        exercises: [{ exerciseId: SQUAT, name: "Barbell Squat", tracking: "weight_reps", supersetGroup: null, sets: [{ ...set, completedAt }, { ...set, completedAt }] }],
      },
    });
  });
  await page.route("**/api/partners/session*", (r) => {
    const id = new URL(r.request().url()).searchParams.get("workoutId")!;
    const mine = server.store.rows.get(id)?.row as { partnerUserId?: string | null; morePartners?: { name: string }[] } | undefined;
    if (server.invite && server.mine) return r.fulfill({ json: { linked: null, suggestion: null, conflictWith: "Anna" } });
    return r.fulfill({
      json: {
        linked: mine?.partnerUserId === "u2" ? { userId: "u2", name: "Anna", ...(mine.morePartners?.length ? { names: ["Anna", ...mine.morePartners.map((p) => p.name)] } : {}), volumeKg: 1440 } : null,
        suggestion: mine && !mine.partnerUserId ? { userId: "u2", name: "Anna" } : null,
      },
    });
  });
  return server;
}

const rowsOf = (server: Awaited<ReturnType<typeof annasServer>>, table: string) =>
  [...server.store.rows.values()].filter((r) => r.table === table && !(r.row as unknown as { deletedAt: string | null }).deletedAt).map((r) => r.row);

test("tag a friend: their sets from last time together and a combined total", async ({ page }) => {
  await autoConfirm(page);
  const server = await annasServer(page);
  await page.goto("/");
  await startEmptyWorkout(page);
  await expect(page.getByLabel("Training with", { exact: true })).toHaveText("With…");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const table = page.getByRole("table", { name: "Barbell Squat sets" });
  await expect(table).toBeVisible();
  expect(server.lastSetsUrls).toEqual([]);
  await tagFriends(page, "Training with", "Anna");
  await expect(page.getByLabel("Training with", { exact: true })).toHaveText("With Anna");
  await expect(page.getByText("When you finish, Anna is asked to add the workout too.")).toBeVisible();
  await expect(page.getByLabel("Friend's last sets")).toHaveText("Anna last time: 3 × 8 @ 60 kg");

  await table.getByLabel("Weight in kg").fill("100");
  await table.getByLabel("Reps").fill("10");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await page.getByRole("timer", { name: "Rest timer" }).getByRole("button", { name: /Skip|Close/ }).click();
  await page.getByRole("button", { name: "Finish" }).click();

  // The finish page adds both totals once the workout has synced (1000 + 1440 kg).
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByRole("region", { name: "Together" })).toContainText("Together you lifted 2.4 t", { timeout: 15_000 });
  await finish.getByRole("button", { name: "Done" }).click();
  expect(server.lastSetsUrls).toHaveLength(1);
  await page.getByRole("region", { name: "Recent workouts" }).getByRole("button", { name: /with Anna/ }).click();
  await expect(page.getByRole("region", { name: "Together" })).toContainText("2.4 t");
});

test("friends see who a workout was with", async ({ page }) => {
  await annasServer(page);
  await page.goto("/friends");
  const row = page.getByRole("region", { name: "Your friends" }).getByRole("button", { name: /Anna/ });
  await row.click();
  await expect(page.getByRole("region", { name: "Latest activity" })).toContainText("with Bo");
  await expect(page.getByRole("region", { name: "Train together" })).toContainText("1 workout together");
});

test("add the friend who tagged you, from the finish page", async ({ page }) => {
  await annasServer(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "10"]], { keepFinishPage: true });
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  const offer = finish.getByRole("region", { name: "Trained together?" });
  await expect(offer).toContainText("Anna trained with you", { timeout: 15_000 });
  await offer.getByRole("button", { name: "Add Anna" }).click();
  await expect(finish.getByRole("region", { name: "Together" })).toContainText("Together you lifted 2.4 t", { timeout: 15_000 });
});

test("pick a friend when starting a routine, offline", async ({ page, context }) => {
  await annasServer(page);
  await page.goto("/");
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await page.unroute("**/api/partners/u2/last-sets*");
  await context.setOffline(true);
  await page.route("**/api/partners/**", (r) => r.abort());
  await page.getByRole("button", { name: "Legs", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Start Legs" });
  await expect(sheet.getByLabel("Training with", { exact: true })).toHaveText("With…");
  await tagFriends(page, "Training with", "Anna");
  await sheet.getByRole("button", { name: "Start workout" }).click();
  await expect(page.getByLabel("Training with", { exact: true })).toHaveText("With Anna");
  await expect(page.getByLabel("Friend's last sets")).toHaveCount(0);
});

test("without friends nothing about training together shows while logging", async ({ page }) => {
  const server = await annasServer(page, { friends: false });
  await page.goto("/");
  await startEmptyWorkout(page);
  await expect(page.getByRole("button", { name: "+ Add exercises" })).toBeVisible();
  await expect(page.getByLabel("Training with", { exact: true })).toHaveCount(0);
  expect(server.lastSetsUrls).toEqual([]);
});

test("log both people's sets on one phone, starting from your own numbers the first time", async ({ page }) => {
  const server = await annasServer(page, { together: false });
  await page.goto("/");
  await startEmptyWorkout(page);
  await tagFriends(page, "Training with", "Anna");
  const both = page.getByRole("switch", { name: "Log Anna's sets too" });
  await expect(both).not.toBeChecked();
  await both.click();
  await expect(both).toBeChecked();
  for (const [search, name] of [["squat", /Barbell Squat/], ["plank", /Plank/]] as const) {
    await page.getByRole("button", { name: "+ Add exercises" }).click();
    await page.getByLabel("Search exercises").fill(search);
    await page.getByRole("button", { name }).click();
    await page.getByRole("button", { name: "Add 1 exercise" }).click();
  }
  const squat = page.getByRole("table", { name: "Barbell Squat sets" });
  // A plank is the same time for both, so it has no second line.
  await expect(page.getByRole("table", { name: "Plank sets" }).getByLabel("Time (m:ss)")).toBeVisible();
  await expect(page.getByRole("table", { name: "Plank sets" }).getByLabel(/^Anna/)).toHaveCount(0);

  await squat.getByLabel("Weight in kg", { exact: true }).fill("100");
  await squat.getByLabel("Reps", { exact: true }).fill("5");
  await squat.getByLabel("Reps", { exact: true }).blur();
  await expect(squat.getByLabel("Anna's weight in kg")).toHaveAttribute("placeholder", "100");
  await squat.getByLabel("Anna's reps").fill("9");
  await squat.getByRole("button", { name: "Complete set 1" }).click();
  await expect(squat.getByLabel("Anna's weight in kg")).toHaveValue("100");
  await squat.getByLabel("Anna's weight in kg").fill("62.5");
  await squat.getByLabel("Anna's weight in kg").blur();
  await page.getByRole("timer", { name: "Rest timer" }).getByRole("button", { name: /Skip|Close/ }).click();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Finish workout" }).click();
  await expect(page.getByRole("dialog", { name: "Workout complete" })).toBeVisible();

  // Everything the server needs to suggest the workout to her is synced with the user's own rows.
  await expect.poll(() => rowsOf(server, "workouts")[0]).toMatchObject({ partnerUserId: "u2", logForPartner: true, finishedAt: expect.any(String) });
  await expect.poll(() => rowsOf(server, "workoutSets")).toMatchObject([{ weightKg: 100, reps: 5, partnerWeightKg: 62.5, partnerReps: 9 }]);
});

test("check a workout a friend logged for you, change it and add it", async ({ page }) => {
  const server = await annasServer(page);
  await page.goto("/");
  // Something of your own to compare with.
  await logSquatWorkout(page, [["50", "12"]]);
  server.invite = true;
  await page.goto("/friends/notifications");
  const invite = page.getByRole("region", { name: "Workouts together" });
  await expect(invite).toContainText("Anna logged your workout together");
  await expect(invite).toContainText("1 exercise, 2 sets");
  await invite.getByRole("button", { name: "Check and add" }).click();

  await expect(page.getByRole("heading", { name: "Workout with Anna" })).toBeVisible();
  const table = page.getByRole("table", { name: "Barbell Squat sets" });
  await expect(table.getByRole("row").nth(1)).toContainText("50 kg × 12");
  await expect(table.getByLabel("Weight in kg").first()).toHaveValue("60");
  await table.getByLabel("Weight in kg").first().fill("42.5");
  await table.getByRole("button", { name: "Remove set 2" }).click();
  await page.getByRole("button", { name: "Add to my history" }).click();

  // It opens as your own workout and syncs like any other.
  await expect(page.getByRole("status").filter({ hasText: "Added to your history" })).toContainText("Your workout with Anna");
  await expect(page.getByRole("region", { name: "Exercises" }).getByText("42.5 kg")).toBeVisible();
  await expect(page.getByLabel("Trained with", { exact: true })).toHaveText("With Anna");
  expect(server.answers).toEqual([{ keep: "theirs" }]);
  await expect.poll(() => rowsOf(server, "workouts").find((w) => (w as unknown as { partnerUserId: string }).partnerUserId === "u2")).toMatchObject({ startedAt: "2026-12-20T10:00:00.000Z", partnerName: "Anna" });
});

test("say no to a workout, or choose between it and your own", async ({ page }) => {
  await autoConfirm(page);
  const server = await annasServer(page);
  server.invite = true;
  await page.goto("/friends/notifications");
  const invite = page.getByRole("region", { name: "Workouts together" });
  await invite.getByRole("button", { name: "No thanks" }).click();
  await expect(invite).toHaveCount(0);
  expect(server.answers).toEqual([{ keep: "mine" }]);

  server.invite = true;
  server.mine = { exercises: 1, sets: 1 };
  await page.goto("/");
  await logSquatWorkout(page, [["100", "10"]], { keepFinishPage: true });
  const twice = page.getByRole("dialog", { name: "Workout complete" }).getByRole("region", { name: "Logged twice" });
  await expect(twice).toContainText("Anna logged this workout for you too", { timeout: 15_000 });
  await twice.getByRole("button", { name: "Choose" }).click();
  await expect(invite).toContainText("You also have one of your own from that time");
  await invite.getByRole("button", { name: "Use Anna's" }).click();
  await expect(page.getByRole("button", { name: "Save and replace mine" })).toBeVisible();
  await page.goBack();
  await invite.getByRole("button", { name: "Keep both" }).click();
  await page.getByRole("button", { name: "Add to my history" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quadriceps");
  await expect(page.getByText(/^Sunday|^Sun|December|Dec/).first()).toBeVisible();
  expect(server.answers).toEqual([{ keep: "mine" }, { keep: "both" }]);
});

test("a finished workout asks about a friend in the past tense", async ({ page }) => {
  await annasServer(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "10"]]);
  await page.getByRole("region", { name: "Recent workouts" }).getByRole("button").first().click();

  const chip = page.getByLabel("Trained with", { exact: true });
  await expect(chip).toHaveText("Did you work out with a friend?");
  await chip.click();
  const sheet = page.getByRole("dialog", { name: "Trained with" });
  await expect(sheet).toContainText("Who did you work out with?");
  await sheet.getByRole("checkbox", { name: "Anna" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(chip).toHaveText("With Anna");
});

const BO = { userId: "u3", name: "Bo" };
const KIM = { userId: "u4", name: "Kim" };
const LO = { userId: "u5", name: "Lo" };

test("train with several friends: up to three, logging chosen for each", async ({ page }) => {
  const server = await annasServer(page, { more: [BO, KIM, LO] });
  await page.goto("/");
  await startEmptyWorkout(page);
  const chip = page.getByLabel("Training with", { exact: true });
  await tagFriends(page, "Training with", "Anna", "Bo", "Kim");
  await expect(chip).toHaveText("With Anna, Bo and Kim");
  await expect(page.getByText("When you finish, Anna, Bo and Kim are asked to add the workout too.")).toBeVisible();

  // Three is the most; one can be taken out on their own.
  await chip.click();
  const sheet = page.getByRole("dialog", { name: "Training with" });
  await expect(sheet.getByRole("checkbox", { name: "Lo" })).toBeDisabled();
  await expect(sheet).toContainText("You can pick up to 3 friends.");
  await sheet.getByRole("checkbox", { name: "Kim" }).click();
  await expect(sheet.getByRole("checkbox", { name: "Lo" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(chip).toHaveText("With Anna and Bo");

  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const squat = page.getByRole("table", { name: "Barbell Squat sets" });
  // Only Bo's sets here; Anna logs on her own phone, and her last time shows instead.
  await page.getByRole("switch", { name: "Log Bo's sets too" }).click();
  await expect(squat.getByLabel("Bo's reps")).toBeVisible();
  await expect(squat.getByLabel("Anna's reps")).toHaveCount(0);
  await expect(page.getByLabel("Friend's last sets")).toHaveText("Anna last time: 3 × 8 @ 60 kg");
  // Two quick taps don't undo each other.
  await page.getByRole("switch", { name: "Log Bo's sets too" }).click();
  await expect(squat.getByLabel("Bo's reps")).toHaveCount(0);
  await page.getByRole("region", { name: "Friends' sets" }).evaluate((el) => el.querySelectorAll("input").forEach((i) => i.click()));
  await expect(squat.getByLabel("Bo's reps")).toBeVisible();
  await squat.getByLabel("Weight in kg", { exact: true }).fill("100");
  await squat.getByLabel("Reps", { exact: true }).fill("5");
  await squat.getByLabel("Bo's weight in kg").fill("80");
  await squat.getByRole("button", { name: "Complete set 1" }).click();
  await expect(squat.getByLabel("Anna's weight in kg")).toHaveValue("60");
  await expect(squat.getByLabel("Anna's reps")).toHaveValue("8");
  await expect(squat.getByLabel("Bo's weight in kg")).toHaveValue("80");
  await expect(squat.getByLabel("Bo's reps")).toHaveValue("5");
  await page.getByRole("timer", { name: "Rest timer" }).getByRole("button", { name: /Skip|Close/ }).click();
  await page.getByRole("button", { name: "Finish", exact: true }).click();

  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByRole("region", { name: "Together" })).toContainText("You, Anna and Bo", { timeout: 15_000 });
  await finish.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => rowsOf(server, "workouts")[0]).toMatchObject({ partnerUserId: "u2", logForPartner: true, morePartners: [{ ...BO, log: true }] });
  expect(rowsOf(server, "workoutSets")).toMatchObject([{ weightKg: 100, partnerWeightKg: 60, partnerReps: 8, morePartnerSets: { u3: { weightKg: 80, reps: 5 } } }]);

  // From history, one at a time.
  await page.getByRole("region", { name: "Recent workouts" }).getByRole("button", { name: /with Anna and Bo/ }).click();
  await tagFriends(page, "Trained with", "Anna");
  await expect(page.getByLabel("Trained with", { exact: true })).toHaveText("With Bo");
  await expect.poll(() => rowsOf(server, "workoutSets")).toMatchObject([{ partnerWeightKg: 80, partnerReps: 5, morePartnerSets: {} }]);
});

test("adding a friend's workout names everyone who was there", async ({ page }) => {
  const server = await annasServer(page, { more: [BO] });
  server.invite = true;
  server.others = [BO, { userId: null, name: "Eva" }];
  await page.goto("/friends/notifications");
  const invite = page.getByRole("region", { name: "Workouts together" });
  await expect(invite).toContainText("Also with Bo and Eva");
  await invite.getByRole("button", { name: "Check and add" }).click();
  await expect(page.getByRole("heading", { name: "Workout with Anna, Bo and Eva" })).toBeVisible();
  await page.getByRole("button", { name: "Add to my history" }).click();
  await expect(page.getByLabel("Trained with", { exact: true })).toHaveText("With Anna, Bo and Eva");
  await expect.poll(() => rowsOf(server, "workouts")[0]).toMatchObject({ partnerUserId: "u2", morePartners: [BO, { userId: null, name: "Eva" }] });
});
