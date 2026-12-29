import { expect, test, type Page } from "@playwright/test";
import { openRoutines, signedIn, startEmptyWorkout } from "./helpers";

/** Drags a finger from (x, y) by (dx, dy), and lets go unless `hold`. */
async function drag(page: Page, x: number, y: number, dx: number, dy = 0, { hold = false, ms = 320, steps = 8 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(ms / steps);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
  }
  const end = async () => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  };
  if (!hold) await end();
  return end;
}

/** Chromium goes back by itself on a sideways overscroll, which iOS only does from the edge. */
const noBrowserSwipe = (page: Page) => page.addStyleTag({ content: "html { overscroll-behavior-x: none; }" });

const below = (page: Page) => page.locator(".page-below");

test("swipe right anywhere on a page to go back to where you were", async ({ page }) => {
  await signedIn(page);
  await page.goto("/profile");
  await noBrowserSwipe(page);
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  const bodyWeight = page.getByRole("button", { name: "Weight", exact: true });
  await bodyWeight.waitFor();
  await page.waitForTimeout(500); // the charts and goals above it are read from the phone
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const at = await page.evaluate(() => scrollY);
  expect(at).toBeGreaterThan(0);
  await bodyWeight.click();
  const heading = page.getByRole("heading", { name: "Body weight", exact: true });
  await expect(heading).toBeVisible();

  // Up and down, to the left, or a short drag held still: stays.
  await drag(page, 150, 400, 30, -120);
  await drag(page, 250, 400, -150);
  await drag(page, 150, 400, 90, 0, { ms: 900 });
  await expect(below(page)).toHaveCount(0);
  await expect(page).toHaveURL(/body-weight/);

  // The page before shows while the finger moves, and the tab bar stays.
  const nav = page.getByRole("navigation", { name: "Main" });
  const bar = await nav.boundingBox();
  const letGo = await drag(page, 100, 400, 220, 5, { hold: true });
  await expect(below(page).getByText("Dashboard")).toHaveCount(1);
  expect((await heading.boundingBox())!.x).toBeGreaterThan(200);
  expect(await nav.boundingBox()).toEqual(bar);
  expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([393, 393]);
  await letGo();
  await expect(page).toHaveURL(/profile$/);
  await expect(below(page)).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(at);

  // A tab is not a page to go back from.
  await drag(page, 100, 400, 220);
  await expect(page).toHaveURL(/profile$/);
  await expect(below(page)).toHaveCount(0);
});

test("a flick goes back between pages drawn by the same component", async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings");
  await noBrowserSwipe(page);
  await page.getByRole("button", { name: /Account/ }).click();
  await expect(page).toHaveURL(/settings\/account/);
  await drag(page, 150, 500, 120, 0, { ms: 60, steps: 3 });
  await expect(page).toHaveURL(/settings$/);
  await expect(below(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeInViewport();
  expect((await page.getByRole("heading", { name: "Settings" }).boundingBox())!.x).toBeLessThan(80);

  // From the very edge of the screen too.
  await page.getByRole("button", { name: /Account/ }).click();
  await expect(page).toHaveURL(/settings\/account/);
  await drag(page, 1, 500, 250);
  await expect(page).toHaveURL(/settings$/);
});

test("the swipe leaves editors and sideways lists alone, and closes a page opened from the picker", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await noBrowserSwipe(page);
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await expect(page).toHaveURL(/routines\/new/);
  await drag(page, 100, 500, 220);
  await expect(page).toHaveURL(/routines\/new/);

  await page.goto("/");
  await noBrowserSwipe(page);
  await page.getByRole("button", { name: "Exercises", exact: true }).click();
  // The category chips, which scroll sideways, need more than the few exercises here to show.
  await page.locator("main").evaluate((main) => {
    const row = Object.assign(document.createElement("div"), { innerHTML: '<div style="width: 2000px; height: 60px"></div>' });
    row.style.overflowX = "auto";
    main.prepend(row);
  });
  const row = (await page.locator("main > div").first().boundingBox())!;
  await drag(page, 100, row.y + 30, 220);
  await expect(page).toHaveURL(/exercises/);
  await drag(page, 100, 450, 220);
  await expect(page).toHaveURL(/\/$/);

  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  const picker = page.getByRole("dialog", { name: "Add exercises" });
  await picker.getByRole("button", { name: "Details" }).first().click();
  const name = picker.getByRole("heading", { level: 1 });
  await expect(name).toBeVisible();
  await drag(page, 100, 450, 220);
  await expect(name).toHaveCount(0);
  await expect(picker.getByLabel("Search exercises")).toBeVisible();
  // The picker itself has no way back by swipe.
  await drag(page, 100, 450, 220);
  await expect(picker).toBeVisible();
});

test("the way in through the rings swipes back too, sideways only", async ({ page }) => {
  await signedIn(page);
  await page.goto("/profile");
  await noBrowserSwipe(page);
  await page.getByRole("button", { name: "Open your tree" }).click();
  await expect(page).toHaveURL(/tree$/);
  const back = page.locator("[data-back]");
  await expect(back).toBeVisible();
  await drag(page, 150, 250, 30, 100);
  await expect(page).toHaveURL(/tree$/);
  await drag(page, 100, 250, 220);
  await expect(page).toHaveURL(/profile$/);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});
