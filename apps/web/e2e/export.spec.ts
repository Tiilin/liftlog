import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { autoConfirm, logSquatWorkout, signedIn, startButton } from "./helpers";

/**
 * Logging a workout unlocks achievements, and on a slow machine the celebration can appear after
 * logSquatWorkout's short dismiss window, covering the Export button (issue #38). Close it
 * whenever it blocks an action.
 */
const closeCelebrations = (page: Page) =>
  page.addLocatorHandler(page.getByRole("dialog", { name: "Achievement unlocked" }), async (dialog) => {
    await dialog.getByRole("button", { name: "Nice!" }).click();
  });

test("export on a phone opens the share sheet with a CSV that re-imports cleanly", { tag: "@android" }, async ({ page }) => {
  // Stand-in for the iOS/Android share sheet: keeps what was shared.
  await page.addInitScript(() => {
    const w = window as unknown as { shared: { name: string; type: string; text: string }[] };
    w.shared = [];
    Object.defineProperty(navigator, "canShare", { value: (d: ShareData) => !!d.files?.length, configurable: true });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (d: ShareData) => {
        for (const f of d.files ?? []) w.shared.push({ name: f.name, type: f.type, text: await f.text() });
      },
    });
  });
  await page.clock.install({ time: new Date("2026-12-15T17:00:00Z") });
  await closeCelebrations(page);
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"], ["105", "3"]]);

  await page.goto("/settings/data");
  await expect(page.getByText("All workouts as a CSV file (1 workout)")).toBeVisible();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("status", { name: "Export status" })).toHaveText("Exported 1 workout.");

  const shared = await page.evaluate(() => (window as unknown as { shared: { name: string; type: string; text: string }[] }).shared);
  expect(shared).toHaveLength(1);
  expect(shared[0]!.name).toBe("liftlog-workouts-2026-12-15.csv");
  expect(shared[0]!.type).toBe("text/csv");
  const lines = shared[0]!.text.replace(/^\uFEFF/, "").trim().split("\r\n");
  expect(lines[0]).toBe(
    "title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe,routine_name,variant,tracking_type,wod_name,wod_format,wod_level,wod_moves,wod_result",
  );
  expect(lines.slice(1).map((l) => l.split(",").slice(-15, -5))).toEqual([
    ["0", "normal", "100", "5", "", "", "", "", "", "weight_reps"],
    ["1", "normal", "105", "3", "", "", "", "", "", "weight_reps"],
  ]);

  // The file reads back through the Hevy importer: exercises match by name, and the workout is already here.
  await page.goto("/import");
  await page.getByLabel("Hevy export file").setInputFiles({ name: shared[0]!.name, mimeType: "text/csv", buffer: Buffer.from(shared[0]!.text) });
  await expect(page.getByRole("region", { name: "Check these" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Import 1 workouts?$/ }).click();
  await expect(page.getByText("1 already in Crosscut, skipped")).toBeVisible();
});

test("export downloads the CSV where files can't be shared", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: () => false, configurable: true }));
  await autoConfirm(page); // "1 set is not completed…" when finishing
  await page.clock.install({ time: new Date("2026-12-15T17:00:00Z") });
  await closeCelebrations(page);
  await signedIn(page);
  await page.goto("/");
  await logSquatWorkout(page, [["80", "8"]]);
  await page.goto("/settings/data");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^liftlog-workouts-\d{4}-\d{2}-\d{2}\.csv$/);
  await expect(page.getByRole("status", { name: "Export status" })).toHaveText("Exported 1 workout.");
});

test("export with no workouts says so", async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings/data");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("status", { name: "Export status" })).toHaveText("No finished workouts to export yet.");
});

test("a WOD is in the export, and importing the file says it is left out", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: () => false, configurable: true }));
  await page.clock.install({ time: new Date("2026-12-27T12:00:00") });
  await closeCelebrations(page);
  await signedIn(page);
  await page.goto("/");
  await startButton(page).click();
  await page.getByRole("button", { name: /^WOD/ }).click();
  await page.getByRole("button", { name: /^Grace/ }).click();
  await page.getByRole("button", { name: "Start Grace" }).click();
  await page.getByRole("button", { name: "Start now" }).click();
  await page.clock.fastForward(200_000);
  await page.getByRole("button", { name: /Tap to finish/ }).click();
  await page.getByRole("dialog", { name: "Grace done" }).getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();

  await page.goto("/settings/data");
  await expect(page.getByText("All workouts as a CSV file (1 workout)")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const path = await (await download).path();
  expect(await readFile(path, "utf8")).toMatch(/,Grace,For time,Rx,30 Clean and jerks 60 kg,3:\d\d\r\n$/);

  await page.goto("/import");
  await page.getByLabel("Hevy export file").setInputFiles({ name: "export.csv", mimeType: "text/csv", buffer: await readFile(path) });
  await expect(page.getByRole("alert")).toHaveText("There are only WODs in this file, and they can't be imported.");
});
