import { expect, test, type Page } from "@playwright/test";
import { createSyncStore, signedIn } from "./helpers";

/** Workouts on these days, at seven in the morning. */
async function withWorkouts(page: Page, ...days: string[]) {
  const store = createSyncStore();
  days.forEach((day, i) => {
    const at = new Date(`${day}T07:00:00`);
    const row = {
      id: `00000000-0000-4000-8000-0000000003${String(i).padStart(2, "0")}`, userId: "u1", routineId: null, variant: i % 2 ? "light" : "heavy", notes: null,
      startedAt: at.toISOString(), finishedAt: new Date(at.getTime() + 60 * 60_000).toISOString(), createdAt: at.toISOString(), updatedAt: at.toISOString(), deletedAt: null,
    };
    store.rows.set(row.id, { table: "workouts", row, syncedAt: Date.parse("2026-01-01T00:00:00Z") });
  });
  await page.clock.install({ time: new Date("2026-12-16T12:00:00") });
  await signedIn(page, store);
  await page.goto("/profile");
  await expect(page.getByRole("region", { name: "Overview" })).toContainText(`Workouts${days.length}`);
}
const weekOf = (page: Page) => page.getByRole("region", { name: "Week", exact: true });
const title = (page: Page, n: number) => expect(weekOf(page).getByRole("heading")).toContainText(new RegExp(`^Week ${n}(?!\\d)`));

test("go in through the tree to a week and its workouts, and come back to the same week", async ({ page }) => {
  await withWorkouts(page, "2025-11-05", "2026-11-24", "2026-11-26", "2026-12-15");
  await page.getByRole("button", { name: "Open your tree" }).click();
  const year = page.getByRole("region", { name: "Year" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your 2026");
  await expect(year).toContainText("3 workouts · 3 h");
  await expect(weekOf(page)).toHaveCount(0);

  // What the woods are.
  await year.getByRole("button", { name: /lifting day/ }).click();
  await expect(page.getByRole("dialog", { name: "What 2026 is made of" })).toContainText("Oak");
  await page.keyboard.press("Escape");

  await year.getByRole("button", { name: /Scroll in/ }).click();
  await title(page, 51);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("December 2026");
  await expect(page.getByRole("button", { name: "Week after" })).toBeDisabled();
  for (const n of [50, 49, 48]) {
    await page.getByRole("button", { name: "Week before" }).click();
    await title(page, n);
  }
  await expect(weekOf(page)).toContainText("2 workouts");

  // The whole week, with the days off too. A workout there opens, and back comes to the same place.
  await page.getByRole("button", { name: "Show the whole week" }).press("Enter");
  const days = page.getByRole("list", { name: "Days" });
  await expect(days.getByText("Rest")).toHaveCount(5);
  await days.getByRole("button").first().click();
  await expect(page).toHaveURL(/\/workouts\//);
  await page.getByRole("button", { name: "Back" }).first().click();
  await title(page, 48);
  await expect(page.getByRole("button", { name: "Show the whole week" })).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Show the whole week" })).toHaveAttribute("aria-expanded", "false");

  // Another year is chosen from the whole tree.
  await page.getByRole("button", { name: "Whole tree" }).click();
  await year.getByRole("radio", { name: "2025" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your 2025");
  await expect(year).toContainText("1 workout ");

  // Opened anew it starts over.
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Open your tree" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your 2026");
});

test("the rings can be walked with the keyboard", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await withWorkouts(page, "2026-11-24", "2026-12-15");
  await page.getByRole("button", { name: "Calendar" }).click();
  await title(page, 51);
  const rings = page.getByTestId("journey");
  await rings.focus();
  await rings.press("ArrowDown");
  await title(page, 50);
  await rings.press("End");
  await title(page, 48);
  await rings.press("ArrowUp");
  await title(page, 49);
  await rings.press("Escape");
  await expect(page.getByRole("region", { name: "Year" })).toBeVisible();
  await page.getByRole("button", { name: /Scroll in/ }).press("Enter");
  await title(page, 51);
  await expect(rings).toBeFocused();
});

test("the week follows the finger and settles in one of three sizes", { tag: "@android" }, async ({ page }) => {
  await withWorkouts(page, "2026-12-14", "2026-12-15");
  await page.getByRole("button", { name: "Calendar" }).click();
  await title(page, 51);
  const cdp = await page.context().newCDPSession(page);
  const top = async () => Math.round((await weekOf(page).boundingBox())!.y);
  /** Slowly, and still before it is let go, so only the distance counts. */
  const pull = async (from: number, dy: number, held?: () => Promise<void>) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 120, y: from }] });
    for (let i = 1; i <= 8 && dy; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 120, y: from + (dy * i) / 8 }] });
    await page.waitForTimeout(150);
    await held?.();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await expect.poll(top).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  const middle = await top();

  await pull(middle + 40, 0);
  await expect.poll(top).toBe(middle);
  await pull(middle + 40, -80, async () => expect(Math.abs((await top()) - (middle - 80))).toBeLessThan(10));
  await expect.poll(top).toBe(middle);

  await pull(middle + 40, -260);
  await expect.poll(top).toBeLessThan(middle - 260);
  await expect(page.getByRole("button", { name: "Show the whole week" })).toHaveAttribute("aria-expanded", "true");
  await pull((await top()) + 40, 260);
  await expect.poll(top).toBe(middle);

  // Down to only the heading, and up again.
  await pull(middle + 40, 90);
  await expect.poll(top).toBe(middle + 96);
  await expect(page.getByRole("list", { name: "Workouts" })).toHaveAttribute("inert");
  await pull(middle + 96 + 50, -70);
  await expect.poll(top).toBe(middle);
});
