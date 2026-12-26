import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, createSyncStore, openRoutines, signedIn } from "./helpers";

const ANNA = { userId: "u2", name: "Anna", summary: null, updatedAt: null, givenHighFives: [], avatarHash: null };
const SQUAT = "00000000-0000-5000-8000-000000000003";
const R = "cccccccc-0000-4000-8000-000000000001";
const RE = "cccccccc-0000-4000-8000-000000000002";
const ts = { createdAt: "2026-12-17T10:00:00.000Z", updatedAt: "2026-12-17T10:00:00.000Z", deletedAt: null };

const share = (patch: Record<string, unknown> = {}) => ({
  id: "dddddddd-0000-4000-8000-000000000001",
  routineId: R,
  routineName: "Anna's legs",
  ownerId: "u2",
  ownerName: "Anna",
  friendId: "u1",
  friendName: "Tim",
  createdAt: "2026-12-18T10:00:00.000Z",
  acceptedAt: null,
  endedAt: null,
  updatedAt: "2026-12-18T10:00:00.000Z",
  ...patch,
});

const friendsList = (extra: Record<string, unknown> = {}) => ({ friends: [ANNA], incoming: [], outgoing: [], highFives: [], ...extra });

test("share a routine with a friend and stop sharing", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/friends", (r) => r.fulfill({ json: friendsList() }));
  const posted: unknown[] = [];
  let routineId = "";
  await page.route("**/api/routine-shares", async (r) => {
    const body = r.request().postDataJSON() as { routineId: string; friendIds: string[] };
    posted.push(body);
    routineId = body.routineId;
    await r.fulfill({ status: 201, json: { shares: [share({ routineId, routineName: "Legs", ownerId: "u1", ownerName: "Tim", friendId: "u2", friendName: "Anna" })] } });
  });
  await page.route("**/api/routine-shares/*", (r) =>
    r.fulfill({ json: { shares: [share({ routineId, routineName: "Legs", ownerId: "u1", ownerName: "Tim", friendId: "u2", friendName: "Anna", endedAt: "2026-12-18T11:00:00.000Z" })] } }),
  );
  await page.goto("/");

  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  // Sharing needs a saved routine.
  await expect(page.getByRole("button", { name: "Share with friends" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save" }).click();

  await page.getByRole("button", { name: /^Legs/ }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Share with friends" }).click();
  const sheet = page.getByRole("dialog", { name: "Share Legs" });
  await sheet.getByRole("button", { name: "Share with Anna" }).click();
  await expect(sheet).toContainText("Invited, waiting for an answer");
  expect(posted).toEqual([{ routineId, friendIds: ["u2"] }]);

  await sheet.getByRole("button", { name: "Stop sharing with Anna" }).click();
  await expect(sheet.getByRole("button", { name: "Share with Anna" })).toBeVisible();
  await expect(sheet).not.toContainText("Invited");
});

/** Pull answers for the friend's side: Anna's routine syncs once the invite is accepted. */
async function friendServer(page: Page, store: ReturnType<typeof createSyncStore>) {
  const state = { accepted: false, ended: false };
  const sharedRows = {
    routines: [{ id: R, userId: "u2", name: "Anna's legs", notes: "Warm up first", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", ...ts }],
    routineExercises: [{ id: RE, userId: "u2", routineId: R, exerciseId: SQUAT, position: 0, restSeconds: 120, notes: "Below parallel", supersetGroup: null, variant: null, ...ts }],
    routineExerciseTargets: [
      { id: "cccccccc-0000-4000-8000-000000000003", userId: "u2", routineExerciseId: RE, variant: "heavy", targetSets: 4, targetReps: 6, targetWeightKg: 80, targetDurationSeconds: null, targetDistanceM: null, ...ts },
    ],
  };
  const current = () => share(state.ended ? { acceptedAt: "2026-12-18T10:05:00.000Z", endedAt: "2026-12-18T11:00:00.000Z" } : state.accepted ? { acceptedAt: "2026-12-18T10:05:00.000Z" } : {});
  await page.route("**/api/sync/pull*", async (route) => {
    // Own rows from the shared store; Anna's rows while the share is accepted and open (this test pulls everything each time).
    const changes: Record<string, unknown[]> = { routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [], exerciseGoals: [], places: [] };
    for (const r of store.rows.values()) changes[r.table]!.push(r.row);
    if (state.accepted && !state.ended) for (const [k, v] of Object.entries(sharedRows)) changes[k]!.push(...v);
    await route.fulfill({ json: { changes, cursor: "2026-01-01T00:00:00.000Z", more: false, shares: [current()], sharedExercises: [] } });
  });
  await page.route("**/api/friends", (r) => r.fulfill({ json: friendsList({ routineInvites: state.accepted ? [] : [current()] }) }));
  await page.route("**/api/routine-shares/*/accept", (r) => {
    state.accepted = true;
    return r.fulfill({ json: { shares: [current()] } });
  });
  await page.route("**/api/routine-shares/*/preview", (r) =>
    r.fulfill({ json: { routine: sharedRows.routines[0], routineExercises: sharedRows.routineExercises, routineExerciseTargets: sharedRows.routineExerciseTargets, exercises: [] } }),
  );
  await page.route("**/api/routine-shares/*", (r) => {
    if (r.request().method() !== "DELETE") return r.fallback();
    state.ended = true;
    return r.fulfill({ json: { shares: [current()] } });
  });
  return state;
}

test("accept a friend's routine, see it read-only, save a copy and unsubscribe", async ({ page }) => {
  await autoConfirm(page);
  const store = createSyncStore();
  await signedIn(page, store);
  await friendServer(page, store);
  await page.goto("/friends/notifications");

  const invites = page.getByRole("region", { name: "Shared routines" });
  await expect(invites).toContainText("Anna's legs");
  await expect(invites).toContainText("From Anna");
  await expect(invites.getByRole("button", { name: "Accept Anna's legs" })).toBeVisible();
  // Look before answering: closing the sheet leaves the invite.
  const preview = page.getByRole("dialog", { name: "Anna's legs, shared by Anna" });
  await invites.getByRole("button", { name: "Look at Anna's legs from Anna" }).click();
  await expect(preview).toContainText("Warm up first");
  await expect(preview.getByRole("listitem")).toContainText("Barbell Squat");
  await expect(preview.getByRole("listitem")).toContainText("4 sets 6 reps 80 kg");
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await invites.getByRole("button", { name: "Look at Anna's legs from Anna" }).click();
  await preview.getByRole("button", { name: "Accept" }).click();
  await expect(invites.getByRole("status")).toContainText("Anna's legs is added");
  await expect(invites).toHaveCount(0);

  // The routine syncs in and is listed after your own, marked as shared.
  await openRoutines(page);
  const card = page.getByRole("button", { name: /^Anna's legs/ });
  await expect(card).toContainText("Shared by Anna");
  await card.click();
  const start = page.getByRole("dialog", { name: "Start Anna's legs" });
  await expect(start).toContainText("Shared by Anna");
  await expect(start).toContainText("4 sets 6 reps 80 kg");
  await start.getByRole("button", { name: "Details" }).click();

  // Read-only: no editor, but a copy and unsubscribe.
  await expect(page.getByRole("heading", { level: 1, name: "Anna's legs" })).toBeVisible();
  await expect(page.getByText("Shared by Anna. Only they can change it")).toBeVisible();
  await expect(page.getByPlaceholder("e.g. Legs")).toHaveCount(0);
  await page.getByRole("button", { name: "Save as my own copy" }).click();
  await expect(page.getByPlaceholder("e.g. Legs")).toHaveValue("Anna's legs");
  await page.getByPlaceholder("e.g. Legs").fill("My legs");
  await page.getByRole("button", { name: "Save" }).click();

  // Unsubscribing removes Anna's routine; the copy stays.
  await page.getByRole("button", { name: /^Anna's legs/ }).click();
  await page.getByRole("dialog", { name: "Start Anna's legs" }).getByRole("button", { name: "Details" }).click();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("button", { name: /^Anna's legs/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^My legs/ })).toBeVisible();
  // The copy is the user's own routine, with Anna's targets.
  await page.getByRole("button", { name: /^My legs/ }).click();
  await expect(page.getByRole("dialog", { name: "Start My legs" })).toContainText("4 sets 6 reps 80 kg");
});
