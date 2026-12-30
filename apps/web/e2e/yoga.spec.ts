import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { YOGA_POSES } from "../../../packages/db/src/yoga-poses";
import { autoConfirm, createSyncStore, ex, openRoutines, signedIn } from "./helpers";

// The voice is fetched through the service worker, which page.route doesn't see.
test.use({ serviceWorkers: "block" });

const library = YOGA_POSES.map((p, i) => ({ ...ex(100 + i, p.name, "hamstrings", "body only"), slug: p.slug, category: "yoga", trackingType: "duration" }));
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });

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
  // Every recorded sound that is played, which are the ones with an address of their own.
  await page.addInitScript(() => {
    const w = window as unknown as { played: number }, play = HTMLMediaElement.prototype.play;
    w.played = 0;
    HTMLMediaElement.prototype.play = function () { if (this.src.startsWith("blob:")) w.played++; return play.call(this); };
  });
  await page.clock.install();
  await page.goto("/");
  await openRoutines(page);
  await button(page, /^Guided yoga/).click();
  const rows = (table: string) => [...store.rows.values()].filter((r) => r.table === table).map((r) => r.row as unknown as Record<string, unknown>);
  const held = () => rows("workoutSets").filter((s) => s.completedAt && !s.deletedAt).map((s) => s.durationSeconds as number);
  const played = () => page.evaluate(() => (window as unknown as { played: number }).played);
  return { voice, rows, held, played };
}

test("guided yoga goes from pose to pose by itself, with a voice, and is saved", { tag: "@android" }, async ({ page }) => {
  const { voice, rows, held, played } = await open(page);
  await page.getByRole("radio", { name: "10 min" }).click();
  await expect(page.getByRole("radio", { name: "Hatha" })).toBeChecked();
  await button(page, "Start yoga").click();
  const player = page.getByRole("dialog", { name: "Hatha yoga" });
  await expect(player.getByRole("heading", { name: "Get ready" })).toBeVisible();
  await expect.poll(() => [...voice].sort()).toEqual(["bell.json", "voice.json"]);
  await page.clock.runFor(2000);
  await expect.poll(played).toBeGreaterThan(0);

  // Nothing is tapped from here on.
  await page.clock.runFor(9000);
  const pose = player.getByRole("heading", { level: 1 });
  await expect(pose).not.toHaveText("Get ready");
  const first = await pose.innerText();
  await page.clock.fastForward(120_000);
  await expect(pose).not.toHaveText(first);
  await page.clock.fastForward(500_000);
  await expect(player).toBeHidden();
  await button(page, "Finish workout").click();
  await expect(page.getByRole("dialog", { name: "Workout complete" })).toContainText("Hatha yoga");
  await expect.poll(() => (rows("workouts")[0]?.session as { parts: { kind: string; state: string }[] } | null)?.parts.map((p) => [p.kind, p.state])).toEqual([["yoga", "done"]]);
  await expect.poll(() => held().length).toBeGreaterThan(4);
  // Getting into the poses takes some of the ten minutes.
  expect(held().reduce((a, b) => a + b, 0)).toBeLessThan(600);
});

test("yoga can be silent, a skipped pose isn't saved, and stopping keeps what was done", async ({ page }) => {
  const { voice, held, played } = await open(page);
  await button(page, "Guide").click();
  await page.getByRole("menuitemradio", { name: "Silent" }).click();
  await button(page, "Start yoga").click();
  await button(page, "Start now").click();
  const player = page.getByRole("dialog", { name: "Hatha yoga" });
  const pose = player.getByRole("heading", { level: 1 });
  await expect(pose).not.toHaveText("Get ready");
  await button(page, "Skip this pose").click();
  await button(page, "Pause").click();
  await expect(player.getByText("Paused")).toBeVisible();
  const second = await pose.innerText();
  await page.clock.fastForward(60_000);
  await expect(pose).toHaveText(second);
  await button(page, "Go on").click();
  await page.clock.fastForward(60_000);
  await expect(pose).not.toHaveText(second);
  await button(page, "Stop").click();
  await expect(player).toBeHidden();
  await button(page, "Finish workout").click();
  await expect(page.getByRole("dialog", { name: "Workout complete" })).toBeVisible();
  await expect.poll(() => held().length).toBeGreaterThan(0);
  expect(held().length).toBeLessThan(5);
  expect(voice).toEqual([]);
  expect(await played()).toBe(0);
});
