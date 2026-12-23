import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, choose, createSyncStore, logSquatWorkout, signedIn } from "./helpers";

const SQUAT = "00000000-0000-5000-8000-000000000003";
type State = "none" | "sent" | "received" | "partners";

/** Stand-in for the partner endpoints: Anna is a friend, and her half of the session comes from here. */
async function partnerServer(page: Page, state: State) {
  const server = {
    state,
    /** Anna tagged the user on a workout at the same time. */
    annaTagged: true,
    /** Anna lets the user log for her, and the other way round. */
    canLog: false,
    mayLogForMe: false,
    lastSetsUrls: [] as string[],
    store: createSyncStore(),
  };
  await signedIn(page, server.store);
  const anna = () => ({
    userId: "u2", name: "Anna", summary: null, updatedAt: null, givenHighFives: [], avatarHash: null,
    partner: server.state, ...(server.state === "partners" ? { workoutsTogether: 1, mayLogForMe: server.mayLogForMe, mayLogForThem: server.canLog } : {}),
  });
  await page.route("**/api/friends", (r) => r.fulfill({ json: { friends: [anna()], incoming: [], outgoing: [], highFives: [] } }));
  await page.route("**/api/friends/badge", (r) =>
    r.fulfill({ json: { incoming: 0, highFives: 0, routineInvites: 0, partnerRequests: server.state === "received" ? 1 : 0, partners: server.state === "partners" ? [{ userId: "u2", name: "Anna", canLog: server.canLog }] : [] } }),
  );
  await page.route("**/api/friends/u2/partner", (r) => {
    server.state = r.request().method() === "DELETE" ? "none" : server.state === "received" ? "partners" : "sent";
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/friends/u2/partner/logging", (r) => {
    server.mayLogForMe = r.request().method() === "POST";
    return r.fulfill({ json: { ok: true } });
  });
  const set = { setType: "normal", weightKg: 60, reps: 8, durationSeconds: null, distanceM: null };
  await page.route("**/api/partners/u2/last-sets*", (r) => {
    server.lastSetsUrls.push(r.request().url());
    return server.state === "partners"
      ? r.fulfill({ json: { exercises: [{ exerciseId: SQUAT, tracking: "weight_reps", sets: [set, set, set] }] } })
      : r.fulfill({ status: 403, json: { error: "You aren't training partners" } });
  });
  await page.route("**/api/partners/session*", (r) => {
    const id = new URL(r.request().url()).searchParams.get("workoutId")!;
    const mine = server.store.rows.get(id)?.row as { partnerUserId?: string | null } | undefined;
    const on = server.state === "partners" && server.annaTagged && mine;
    return r.fulfill({
      json: {
        linked: on && mine.partnerUserId === "u2" ? { userId: "u2", name: "Anna", volumeKg: 1440 } : null,
        suggestion: on && !mine.partnerUserId ? { userId: "u2", name: "Anna" } : null,
      },
    });
  });
  return server;
}

test("become partners, train together with her last sets and a combined total, then stop", async ({ page }) => {
  await autoConfirm(page);
  const server = await partnerServer(page, "received");
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Main" });
  await expect(tabs.getByLabel("1 new")).toBeVisible();

  // The request says what gets shared before accepting.
  await tabs.getByRole("button", { name: /Friends/ }).click();
  const requests = page.getByRole("region", { name: "Training partner requests" });
  await expect(requests).toContainText("Anna wants to be training partners");
  await expect(requests).toContainText("with weights and reps");
  await requests.getByRole("button", { name: "Train together with Anna" }).click();
  await expect(requests).toHaveCount(0);

  // Tag Anna on a workout; her last sets show on the exercise.
  await tabs.getByRole("button", { name: "Workout" }).click();
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await expect(page.getByLabel("Training partner", { exact: true })).toHaveText("With…");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.getByRole("table", { name: "Barbell Squat sets" })).toBeVisible();
  await expect(page.getByLabel("Training partner's last sets")).toHaveCount(0);
  await page.getByLabel("Training partner", { exact: true }).click();
  await page.getByRole("dialog", { name: "Training partner" }).getByRole("menuitemradio", { name: "Anna" }).click();
  await expect(page.getByLabel("Training partner", { exact: true })).toHaveText("With Anna");
  await expect(page.getByLabel("Training partner's last sets")).toHaveText("Anna last time: 3 × 8 @ 60 kg");

  const table = page.getByRole("table", { name: "Barbell Squat sets" });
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

  // It stays in the history, with the total on the workout.
  await page.getByRole("region", { name: "Recent workouts" }).getByRole("button", { name: /with Anna/ }).click();
  await expect(page.getByRole("region", { name: "Together" })).toContainText("2.4 t");
  await expect(page.getByLabel("Training partner", { exact: true })).toHaveText("With Anna");

  // Stop: her numbers disappear, the note in your own history stays.
  await tabs.getByRole("button", { name: /Friends/ }).click();
  await page.getByRole("region", { name: "Your friends" }).getByRole("button", { name: /Anna/ }).click();
  const together = page.getByRole("region", { name: "Train together" });
  await expect(together).toContainText("1 workout together");
  await together.getByRole("button", { name: "Stop" }).click();
  await expect(together.getByRole("button", { name: "Ask Anna" })).toBeVisible();
  await tabs.getByRole("button", { name: "Workout" }).click();
  await page.getByRole("region", { name: "Recent workouts" }).getByRole("button", { name: /with Anna/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Together" })).toHaveCount(0);
});

test("add the partner who tagged you, from the finish page", async ({ page }) => {
  await partnerServer(page, "partners");
  await page.goto("/");
  await logSquatWorkout(page, [["100", "10"]], { keepFinishPage: true });
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  const offer = finish.getByRole("region", { name: "Trained together?" });
  await expect(offer).toContainText("Anna trained with you", { timeout: 15_000 });
  await offer.getByRole("button", { name: "Add Anna" }).click();
  await expect(finish.getByRole("region", { name: "Together" })).toContainText("Together you lifted 2.4 t", { timeout: 15_000 });
});

test("pick a partner when starting a routine, offline", async ({ page, context }) => {
  await partnerServer(page, "partners");
  await page.goto("/");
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
  await expect(sheet.getByLabel("Training partner", { exact: true })).toHaveText("With…");
  await sheet.getByLabel("Training partner", { exact: true }).click();
  await page.getByRole("dialog", { name: "Training partner" }).getByRole("menuitemradio", { name: "Anna" }).click();
  await sheet.getByRole("button", { name: "Start workout" }).click();
  await expect(page.getByLabel("Training partner", { exact: true })).toHaveText("With Anna");
  await expect(page.getByLabel("Training partner's last sets")).toHaveCount(0);
});

test("without a training partner nothing about partners shows while logging", async ({ page }) => {
  const server = await partnerServer(page, "none");
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await expect(page.getByRole("button", { name: "+ Add exercises" })).toBeVisible();
  await expect(page.getByLabel("Training partner", { exact: true })).toHaveCount(0);
  expect(server.lastSetsUrls).toEqual([]);
});

test("log both people's sets on one phone", async ({ page }) => {
  const server = await partnerServer(page, "partners");
  server.canLog = true;
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await choose(page, "Training partner", "Anna");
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

  // Her own line, filled in with last time (60 × 8); a plank is the same time for both.
  const squat = page.getByRole("table", { name: "Barbell Squat sets" });
  await expect(squat.getByLabel("Anna's weight in kg")).toHaveAttribute("placeholder", "60");
  await expect(page.getByLabel("Training partner's last sets")).toHaveCount(0);
  const plank = page.getByRole("table", { name: "Plank sets" });
  await expect(plank.getByLabel("Time (m:ss)")).toBeVisible();
  await expect(plank.getByLabel(/^Anna/)).toHaveCount(0);

  await squat.getByLabel("Weight in kg", { exact: true }).fill("100");
  await squat.getByLabel("Reps", { exact: true }).fill("5");
  await squat.getByLabel("Anna's reps").fill("9");
  await squat.getByRole("button", { name: "Complete set 1" }).click();
  await expect(squat.getByLabel("Anna's weight in kg")).toHaveValue("60");
  await expect(squat.getByLabel("Anna's reps")).toHaveValue("9");
  await page.getByRole("timer", { name: "Rest timer" }).getByRole("button", { name: /Skip|Close/ }).click();

  // A set completed without anything for her is pointed out before finishing.
  await squat.getByLabel("Anna's reps").fill("");
  await squat.getByLabel("Anna's weight in kg").fill("");
  await squat.getByLabel("Anna's weight in kg").blur();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  const warn = page.getByRole("alertdialog");
  await expect(warn).toContainText("1 set has nothing entered for Anna");
  await warn.getByRole("button", { name: "Cancel" }).click();
  await squat.getByLabel("Anna's weight in kg").fill("62.5");
  await squat.getByLabel("Anna's weight in kg").blur();
  await expect(squat.getByLabel("Anna's reps")).toHaveValue("8");
  await squat.getByLabel("Anna's reps").fill("9");
  await squat.getByLabel("Anna's reps").blur();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(warn).toContainText("1 set is not completed");
  await expect(warn).not.toContainText("Anna");
  await warn.getByRole("button", { name: "Finish workout" }).click();
  await expect(page.getByRole("dialog", { name: "Workout complete" })).toBeVisible();

  // Everything the server needs to create her workout is synced with the user's own rows.
  const rows = () => [...server.store.rows.values()];
  await expect.poll(() => rows().find((r) => r.table === "workouts")?.row).toMatchObject({ partnerUserId: "u2", logForPartner: true });
  expect(rows().filter((r) => r.table === "workoutSets" && !(r.row as unknown as { deletedAt: string | null }).deletedAt).map((r) => r.row)).toMatchObject([{ weightKg: 100, reps: 5, partnerWeightKg: 62.5, partnerReps: 9 }]);
});

test("a partner has to allow it first, and each side sets it for their own account", async ({ page }) => {
  const server = await partnerServer(page, "partners");
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await choose(page, "Training partner", "Anna");
  await expect(page.getByText("You each log your own workout.")).toBeVisible();
  await expect(page.getByRole("switch", { name: /Log Anna/ })).toHaveCount(0);

  await page.goto("/friends/u2");
  const together = page.getByRole("region", { name: "Train together" });
  await expect(together).toContainText("ask Anna to turn this on");
  const allow = together.getByRole("switch", { name: /Let Anna log workouts for me/ });
  await expect(allow).not.toBeChecked();
  await allow.click();
  await expect(allow).toBeChecked();
  expect(server.mayLogForMe).toBe(true);
});

test("choose which workout to keep when both logged it", async ({ page }) => {
  const server = await partnerServer(page, "partners");
  const answers: unknown[] = [];
  let open = true;
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { friends: [], incoming: [], outgoing: [], highFives: [], partnerConflicts: open ? [{ id: "00000000-0000-4000-8000-0000000000aa", fromName: "Anna", startedAt: "2026-12-20T10:00:00.000Z", mine: { exercises: 1, sets: 1 }, theirs: { exercises: 2, sets: 6 } }] : [] } }),
  );
  await page.route("**/api/partners/session*", (r) => r.fulfill({ json: { linked: null, suggestion: null, conflictWith: "Anna" } }));
  await page.route("**/api/partners/conflicts/*", (r) => {
    answers.push(r.request().postDataJSON());
    open = false;
    return r.fulfill({ json: { ok: true } });
  });
  expect(server.state).toBe("partners");
  await page.goto("/");
  await logSquatWorkout(page, [["100", "10"]], { keepFinishPage: true });
  const twice = page.getByRole("dialog", { name: "Workout complete" }).getByRole("region", { name: "Logged twice" });
  await expect(twice).toContainText("Anna logged this workout for you too", { timeout: 15_000 });
  await twice.getByRole("button", { name: "Choose" }).click();

  const choice = page.getByRole("region", { name: "Workouts to choose between" });
  await expect(choice).toContainText("1 exercise, 1 set");
  await expect(choice).toContainText("2 exercises, 6 sets");
  // Replacing your own is confirmed first; backing out answers nothing.
  await choice.getByRole("button", { name: "Use Anna's" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Your own workout (1 exercise, 1 set) will be deleted");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  expect(answers).toEqual([]);
  await choice.getByRole("button", { name: "Keep both" }).click();
  await expect(choice).toHaveCount(0);
  expect(answers).toEqual([{ keep: "both" }]);
});
