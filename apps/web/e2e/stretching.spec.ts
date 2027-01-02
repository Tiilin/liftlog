import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, createSyncStore, ex, logSquatWorkout, signedIn } from "./helpers";

// The voice is fetched through the service worker, which page.route doesn't see.
test.use({ serviceWorkers: "block" });

const stretch = (n: number, slug: string, name: string) => ({ ...ex(n, name, "quadriceps", "body only"), slug, category: "stretching", trackingType: "duration" });
const library = [ex(1, "Barbell Squat", "quadriceps", "barbell"), stretch(201, "Kneeling_Hip_Flexor", "Kneeling Hip Flexor"), stretch(202, "Calf_Stretch_Hands_Against_Wall", "Calf Stretch Hands Against Wall")];
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function open(page: Page) {
  const store = createSyncStore(), voice: string[] = [];
  await autoConfirm(page);
  await signedIn(page, store);
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: library, version: "2026-12-17T20:56:00.000Z" } }));
  await page.route("https://cdn.jsdelivr.net/gh/Tiilin/liftlog@*/apps/web/voice/*", (r) => {
    const file = r.request().url().split("/").at(-1)!;
    voice.push(file);
    return r.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: readFileSync(new URL(`../voice/${file}`, import.meta.url)) });
  });
  await page.clock.install();
  await page.goto("/");
  const saved = () => [...store.rows.values()].filter((r) => r.table === "workouts").map((r) => (r.row as unknown as { stretch?: { seconds: number; names: string[] } | null }).stretch ?? null);
  const sets = () => [...store.rows.values()].filter((r) => r.table === "workoutSets").length;
  return { voice, saved, sets, finish: page.getByRole("dialog", { name: "Workout complete" }) };
}

test("stretching after a workout is guided by a voice and saved with the workout", { tag: "@android" }, async ({ page }) => {
  const { voice, saved, sets, finish } = await open(page);
  await logSquatWorkout(page, [["100", "5"]], { keepFinishPage: true });
  await expect.poll(sets).toBeGreaterThan(0);
  const before = sets();
  await expect(finish.getByRole("region", { name: "Stretching" })).toContainText("Stretch what you trained?");
  await button(page, "See the stretches").click();
  await expect(page.getByRole("list", { name: "Stretches" })).toContainText("Hip and thigh stretch");
  await button(page, "Start stretching").click();
  const player = page.getByRole("dialog", { name: "Stretching" });
  await expect(player.getByRole("heading", { name: "Get ready" })).toBeVisible();
  await expect.poll(() => [...voice].sort()).toEqual(["bell.json", "stretch.json"]);

  // Nothing is tapped from here on.
  await page.clock.runFor(11_000);
  await expect(player.getByRole("heading", { name: "Hip and thigh stretch" })).toBeVisible();
  await page.clock.fastForward(60_000);
  await expect(player.getByText("Other side", { exact: true })).toBeVisible();
  await page.clock.fastForward(400_000);
  await expect(player).toBeHidden();
  await expect(finish.getByRole("region", { name: "Stretching" })).toContainText("Stretched for");
  await button(page, "Done").click();
  await expect.poll(() => saved()[0]?.names).toEqual(["Hip and thigh stretch"]);
  expect(saved()).toHaveLength(1);
  expect(sets()).toBe(before);
});

test("the offer can be passed by, and turned off in Settings", async ({ page }) => {
  const { voice, saved, finish } = await open(page);
  await logSquatWorkout(page, [["100", "5"]], { keepFinishPage: true });
  await expect(finish.getByRole("region", { name: "Stretching" })).toBeVisible();
  await button(page, "Done").click();
  await expect(finish).toBeHidden();
  await page.goto("/settings/workouts");
  const offered = page.getByRole("switch", { name: "Offer stretching" });
  await offered.click();
  await expect(offered).not.toBeChecked();
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]], { keepFinishPage: true });
  await expect(finish.getByRole("region", { name: "Muscles trained" })).toBeVisible();
  await expect(finish.getByRole("region", { name: "Stretching" })).toHaveCount(0);
  await expect.poll(() => saved().length).toBe(2);
  expect(saved()).toEqual([null, null]);
  expect(voice).toEqual([]);
});
