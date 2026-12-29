import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, ex, signedIn, startButton, startEmptyWorkout } from "./helpers";

const cardio = (n: number, slug: string, name: string) => ({ ...ex(n, name, "quadriceps", "body only"), slug, category: "cardio", trackingType: "distance_duration" });

async function setup(page: Page) {
  await signedIn(page);
  const exercises = [cardio(11, "Running_Outdoor", "Running, Outdoor"), cardio(12, "Mountain_Biking", "Mountain Biking")];
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises, version: "2026-12-17T20:56:00.000Z" } }));
  await page.goto("/");
}

async function start(page: Page, activity: string) {
  await startButton(page).click();
  await page.getByRole("button", { name: /^Activity/ }).click();
  await page.getByRole("dialog", { name: "Start activity" }).getByRole("button", { name: new RegExp(`^${activity}`) }).click();
  await page.getByRole("button", { name: "Start clock" }).click();
}

test("a run against the clock: pause, reload, stop, enter the distance and correct it @android", async ({ page }) => {
  await setup(page);
  await start(page, "Run");
  const clock = page.getByRole("timer", { name: "Elapsed time" });
  await expect(clock).toHaveText("0:01");

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  const paused = await clock.textContent();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(clock).not.toHaveText(paused!);

  await page.getByRole("button", { name: "Stop" }).click();
  const sheet = page.getByRole("dialog", { name: "Run done" });
  await sheet.getByRole("button", { name: "Keep going" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();

  await sheet.getByLabel("Distance (km)").fill("far");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toBeVisible();
  await sheet.getByLabel("Distance (km)").fill("9,2");
  await sheet.getByLabel("Minutes").fill("48");
  await sheet.getByLabel("Seconds").fill("30");
  await sheet.getByLabel("Note").fill("Felt good");
  await expect(sheet.getByLabel("Pace")).toContainText("5:16 /km");
  await sheet.getByRole("button", { name: "Save" }).click();

  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByText("9.2 km")).toBeVisible();
  await expect(finish.getByText("5:16 /km")).toBeVisible();
  await finish.getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: / run.*9\.2 km · 49 min · 5:16 \/km/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: / run$/ })).toBeVisible();
  await expect(page.getByText("Felt good")).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit run" });
  await expect(edit.getByLabel("Distance (km)")).toHaveValue("9.2");
  await edit.getByLabel("Distance (km)").fill("10");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  // The corrected distance is far enough for one more achievement.
  const party = page.getByRole("dialog", { name: "Achievement unlocked" });
  await expect(party).toContainText("Ten K");
  await party.getByRole("button", { name: "Nice!" }).click();
  await expect(party).toHaveCount(0);
  await expect(page.getByText("10 km", { exact: true })).toBeVisible();
  await expect(page.getByText("4:51 /km")).toBeVisible();

  // Next time the picker shows this result.
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await startButton(page).click();
  await page.getByRole("button", { name: /^Activity/ }).click();
  await expect(page.getByRole("button", { name: /^Run.*Last: 10 km · 48:30 · 4:51 \/km/ })).toBeVisible();
});

test("discarding a ride saves nothing, and a normal workout still starts", async ({ page }) => {
  await autoConfirm(page);
  await setup(page);
  await start(page, "Mountain bike");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(startButton(page)).toBeVisible();
  await expect(page.getByText("No workouts yet.")).toBeVisible();
  await startEmptyWorkout(page);
  await expect(page.getByText("Add your first exercise")).toBeVisible();
});

test("a run can be started before the new library rows have arrived", async ({ page }) => {
  await signedIn(page); // its library has no activities
  await page.goto("/");
  await start(page, "Run");
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("dialog", { name: "Run done" }).getByRole("button", { name: "Save" }).click();
  await page.getByRole("dialog", { name: "Workout complete" }).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: / run/ })).toBeVisible();
});

test("a pool swim counted in lengths, and a longer one in metres next time", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await start(page, "Pool swim");
  await page.getByRole("button", { name: "Stop" }).click();
  const sheet = page.getByRole("dialog", { name: "Pool swim done" });
  await sheet.getByLabel("Distance (m)").fill("1000");
  await sheet.getByRole("radio", { name: "Lengths" }).click();
  const lengths = sheet.getByRole("textbox", { name: "Lengths" });
  await expect(lengths).toHaveValue("40");
  await sheet.getByRole("radio", { name: "50 m pool" }).click();
  await expect(sheet.getByText("= 2,000 m")).toBeVisible();
  await sheet.getByRole("radio", { name: "25 m pool" }).click();
  await lengths.fill("70");
  await sheet.getByLabel("Minutes").fill("38");
  await sheet.getByLabel("Seconds").fill("5");
  await expect(sheet.getByLabel("Pace")).toContainText("2:11 /100 m");
  await sheet.getByRole("button", { name: "Save" }).click();
  const finish = page.getByRole("dialog", { name: "Workout complete" });
  await expect(finish.getByText("1,750 m", { exact: true })).toBeVisible();
  await finish.getByRole("button", { name: "Done" }).click();

  // The choice is remembered.
  await page.getByRole("button", { name: / pool swim.*1,750 m · 38 min · 2:11 \/100 m/ }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit pool swim" });
  await expect(edit.getByRole("textbox", { name: "Lengths" })).toHaveValue("70");
  await edit.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Workout" }).click();
  await start(page, "Pool swim");
  await page.getByRole("button", { name: "Stop" }).click();
  await sheet.getByRole("radio", { name: "Metres" }).click();
  await sheet.getByLabel("Distance (m)").fill("1850");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(finish.getByText("+100 m vs last time")).toBeVisible();
});
