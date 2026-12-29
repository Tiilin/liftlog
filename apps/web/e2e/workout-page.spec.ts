import { expect, test } from "@playwright/test";
import { autoConfirm, createSyncStore, openExercises, openRoutines, signedIn, startButton } from "./helpers";

const at = "2026-12-10T10:00:00.000Z";
const own = { createdAt: at, updatedAt: at, deletedAt: null };
const routine = (n: number, name: string, userId: string) => ({ id: `aaaaaaaa-0000-4000-8000-00000000000${n}`, userId, name, notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", ...own });

test("Start workout leads to an empty workout, and to your routines and friends' routines", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page, createSyncStore());
  const mine = routine(1, "Legs", "u1");
  const annas = routine(2, "Push day", "u2");
  const share = { id: "bbbbbbbb-0000-4000-8000-000000000001", routineId: annas.id, routineName: annas.name, ownerId: "u2", ownerName: "Anna", friendId: "u1", friendName: "Tim", createdAt: at, acceptedAt: at, endedAt: null, updatedAt: at };
  await page.route("**/api/sync/pull*", (r) =>
    r.fulfill({ json: { changes: { routines: [mine, annas], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [], exerciseGoals: [], places: [] }, cursor: at, more: false, shares: [share], sharedExercises: [] } }),
  );
  await page.goto("/");
  const chooser = page.getByRole("dialog", { name: "Start workout", exact: true });

  await startButton(page).click();
  await expect(chooser.getByRole("button", { name: /^(Empty workout|Cardio|Routines|Sessions)/ })).toHaveCount(4);
  await chooser.getByRole("button", { name: /^Routines/ }).click();
  await expect(page.getByRole("region", { name: "Your routines" })).toContainText("Legs");
  await expect(page.getByRole("region", { name: "From friends" })).toContainText("Shared by Anna");
  await page.getByRole("button", { name: /^Push day/ }).click();
  await page.getByRole("dialog", { name: "Start Push day" }).getByRole("button", { name: "Start workout" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Push day" })).toBeVisible();
  await page.getByRole("button", { name: "Discard workout" }).click();

  await startButton(page).click();
  await chooser.getByRole("button", { name: /^Empty workout/ }).click();
  await expect(page.getByText("Add exercises, or a part such as a circuit.")).toBeVisible();
  await page.getByRole("button", { name: "Discard workout" }).click();

  // Starting from the Routines page shows the workout, and back doesn't return to the list.
  await openRoutines(page);
  await page.getByRole("button", { name: /^Legs/ }).click();
  await page.getByRole("dialog", { name: "Start Legs" }).getByRole("button", { name: "Start workout" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Legs" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test("routines and exercises are pages under the Workout tab", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("button")).toHaveText(["Workout", "Friends", "Profile"]);
  for (const open of [openRoutines, openExercises]) {
    await open(page);
    await expect(nav.getByRole("button", { name: "Workout" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(startButton(page)).toBeVisible();
  }
});

test("drag along the tab bar to change tab", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  const box = (await nav.boundingBox())!;
  const x = (tab: number) => box.x + (box.width / 3) * (tab + 0.5);
  const y = box.y + box.height / 2;

  // A real touch: the browser must not turn it into a scroll or an extra tap.
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", tab?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: tab === undefined ? [] : [{ x: x(tab), y }] });
  await touch("touchStart", 0);
  for (const at of [0.5, 1, 1.5, 2]) await touch("touchMove", at);
  await touch("touchEnd");
  await expect(nav.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/\/profile$/);

  // A tap still works right after a drag.
  await nav.getByRole("button", { name: "Friends" }).click();
  await expect(page).toHaveURL(/\/friends$/);
});
