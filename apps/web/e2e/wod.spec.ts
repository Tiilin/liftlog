import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, createSyncStore, signedIn, startButton } from "./helpers";

/** Helen's day (three rounds for time, 24 or 16 kg). */
const NOON = new Date("2026-12-27T12:00:00");
const HELEN = {
  id: "helen", name: "Helen", format: "time", minutes: null, rounds: 3, scheme: null, alternate: false, level: "intermediate", day: "2026-12-27",
  moves: [
    { slug: "Running_Outdoor", name: "Run", amount: 400, unit: "m", kg: null },
    { slug: "Two-Arm_Kettlebell_Swings", name: "Kettlebell swings", amount: 21, unit: "reps", kg: 16 },
    { slug: "Band_Assisted_Pull-Up", name: "Band pull-ups", amount: 12, unit: "reps", kg: null },
  ],
  result: { seconds: 700, rounds: 0, reps: 0, parts: null, splits: [] },
};

async function setup(page: Page, store = createSyncStore()) {
  await page.clock.install({ time: NOON });
  await signedIn(page, store);
  await page.route("**/api/wods/days/*", (r) =>
    r.fulfill({ json: { friends: r.request().url().endsWith("2026-12-27") ? [{ userId: "f1", name: "Sam", avatarHash: null, wod: HELEN, streak: 2 }] : [] } }),
  );
  await page.goto("/");
  await startButton(page).waitFor();
}

async function openWods(page: Page) {
  await startButton(page).click();
  await page.getByRole("button", { name: /^WOD/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "WOD" })).toBeVisible();
}

/** The app ignores a second tap within 0.7 s. */
async function tap(page: Page, name: RegExp) {
  await page.getByRole("button", { name }).click();
  await page.clock.fastForward(60_000);
}

test("the day's WOD: do it, get a streak, compare with a friend; the next day there is a new one @android", async ({ page }) => {
  const store = createSyncStore();
  await setup(page, store);
  await openWods(page);
  const today = page.getByRole("region", { name: "Today's WOD" });
  await expect(today).toContainText("Helen");
  const board = page.getByRole("region", { name: "You and your friends today" });
  await expect(board.getByRole("listitem")).toHaveText([/Sam.*Intermediate, 16 kg.*11:40/]);

  await today.getByRole("button", { name: "Let's go" }).click();
  await page.getByRole("button", { name: "Start Helen" }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  await page.clock.fastForward(60_000);
  await tap(page, /Tap when done/);
  // The clock and the count survive the app being closed.
  await page.reload();
  await expect(page.getByText("Round 1 of 3")).toBeVisible();
  for (let i = 0; i < 7; i++) await tap(page, /Tap when done/);
  await page.getByRole("button", { name: /Tap to finish/ }).click();
  await page.getByRole("dialog", { name: "Helen done" }).getByRole("button", { name: "Save" }).click();

  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByRole("heading", { name: /done/ })).toBeVisible();
  // Rx comes before Intermediate.
  await expect(finish.getByRole("region", { name: "You and your friends today" }).getByRole("listitem")).toHaveText([/You.*Rx, 24 kg/, /Sam/]);
  await finish.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => [...store.rows.values()].filter((r) => r.table === "workouts").map((r) => (r.row as unknown as { wod: { day: string; level: string; result: object } }).wod)).toMatchObject([{ day: "2026-12-27", result: { parts: null } }]);

  await openWods(page);
  await expect(today).toContainText("Done today");
  await expect(today).toContainText("1 WOD in a row");
  await page.clock.setSystemTime(new Date("2026-12-28T12:00:00"));
  await page.reload();
  await expect(today).not.toContainText("Helen");
  await expect(today).toContainText("Today's makes it 2");
});

test("a level changes weights, moves and reps, is remembered, and has a best of its own", async ({ page }) => {
  await setup(page);
  await openWods(page);
  await page.getByRole("button", { name: /^Fran/ }).click();
  const work = page.getByRole("region", { name: "What to do" });
  await expect(work).toContainText("42.5 kg");
  await page.getByRole("radio", { name: "Beginner" }).click();
  await expect(page.getByText("15-12-9 for time")).toBeVisible();
  await expect(work).toContainText("20 kg");
  await expect(work).toContainText("Inverted rows");

  // Changed by hand it is a version of its own, and one tap brings the level back.
  await work.getByRole("button", { name: /^Thrusters/ }).click();
  await page.getByLabel("Weight (kg)").fill("17,5");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(work).toContainText("Your version");
  await work.getByRole("button", { name: "Back to Beginner" }).click();
  await expect(work).toContainText("20 kg");

  await page.goBack();
  await page.getByRole("button", { name: /^Grace/ }).click();
  await expect(page.getByRole("radio", { name: "Beginner" })).toBeChecked();
  await page.getByRole("button", { name: "Start Grace" }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  await page.clock.fastForward(200_000);
  await page.getByRole("button", { name: /Tap to finish/ }).click();
  await page.getByRole("dialog", { name: "Grace done" }).getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();

  await openWods(page);
  await page.getByRole("button", { name: /^Grace/ }).click();
  await expect(page.getByText("To beat")).toBeVisible();
  await page.getByRole("radio", { name: "Rx" }).click();
  await expect(page.getByText("To beat")).toHaveCount(0);
});

test("an AMRAP counts rounds until the time is up, and the result can be corrected later", async ({ page }) => {
  await autoConfirm(page);
  await setup(page);
  await openWods(page);
  await page.getByRole("button", { name: /^Cindy/ }).click();
  await page.getByRole("button", { name: "Start Cindy" }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  await tap(page, /^Round 1 done/);
  await tap(page, /^Round 2 done/);
  // The second round is saved and shown before the time is up.
  await expect(page.getByRole("button", { name: /^Round 3 done/ })).toBeVisible();
  await page.clock.fastForward("20:00");
  const sheet = page.getByRole("dialog", { name: "Cindy done" });
  await sheet.getByRole("button", { name: "More pull-ups" }).click();
  await expect(sheet.getByLabel("Result")).toHaveText(/2\srounds \+ 1\srep/);
  await sheet.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();

  await page.getByRole("button", { name: /Cindy.*2\srounds \+ 1\srep/ }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "More rounds" }).click();
  await page.getByRole("dialog", { name: "Edit result" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("main")).toContainText(/3\srounds \+ 1\srep/);
  await page.getByRole("button", { name: "Delete workout" }).click();
  await expect(page.getByText(/3\srounds \+ 1\srep/)).toHaveCount(0);
});

test("a WOD of your own is there on your other phone, and can be deleted", async ({ page, context }) => {
  const store = createSyncStore();
  await autoConfirm(page);
  await setup(page, store);
  await openWods(page);
  await page.getByRole("button", { name: /^Make your own/ }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Tuesday");
  await page.getByRole("radio", { name: "EMOM" }).click();
  await page.getByRole("button", { name: "Save WOD" }).click();
  await expect(page.getByRole("alert")).toHaveText("Add at least one exercise.");
  await page.getByRole("button", { name: "Add exercises" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Barbell Squat/ }).first().click();
  await page.getByRole("button", { name: /^Add 1/ }).click();
  await page.getByRole("textbox", { name: "Barbell Squat kg" }).fill("60");
  await page.getByRole("button", { name: "Save WOD" }).click();
  await expect(page.getByText("12 min EMOM")).toBeVisible();
  await expect.poll(() => [...store.rows.values()].filter((r) => r.table === "wods").length).toBe(1);

  const other = await context.browser()!.newPage();
  await setup(other, store);
  await openWods(other);
  await expect(other.getByRole("region", { name: "Yours" })).toContainText("Tuesday");
  await other.close();

  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "WOD" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Yours" })).toHaveCount(0);
});
