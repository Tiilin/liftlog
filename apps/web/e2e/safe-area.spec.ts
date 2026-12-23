import { expect, test, type Locator, type Page } from "@playwright/test";
import { signedIn, startEmptyWorkout } from "./helpers";

const STATUS_BAR = 59;

/** Gives the page the top safe area it has as an installed iPhone app, where it scrolls under the status bar. */
async function withStatusBar(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: STATUS_BAR, topMax: STATUS_BAR } });
}

/** Scrolls well past the bar's own place, then checks that it stopped right below the status bar. */
async function expectStuckBelowStatusBar(page: Page, bar: Locator) {
  // The test data is short, so make sure there is something to scroll.
  await page.addStyleTag({ content: "main { min-height: 300vh }" });
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
  await expect.poll(async () => Math.round((await bar.boundingBox())!.y)).toBe(STATUS_BAR);
}

test("Finish stays below the status bar and works when the workout is scrolled", async ({ page }) => {
  await withStatusBar(page);
  await signedIn(page);
  await page.goto("/");
  await startEmptyWorkout(page);
  await expectStuckBelowStatusBar(page, page.locator("main > header"));

  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("alertdialog", { name: "Workout discarded" })).toBeVisible();
});

test("exercise search stays below the status bar when the library is scrolled", async ({ page }) => {
  await withStatusBar(page);
  await signedIn(page);
  await page.goto("/exercises");
  const search = page.getByLabel("Search exercises");
  await search.waitFor();
  await expectStuckBelowStatusBar(page, page.locator("main > div.sticky"));
  await search.click();
  await expect(search).toBeFocused();
});

test("Save and Cancel stay below the status bar when the routine editor is scrolled", async ({ page }) => {
  await withStatusBar(page);
  await signedIn(page);
  await page.goto("/routines");
  await page.getByRole("button", { name: "+ New routine" }).click();
  await expect(page.getByRole("heading", { name: "New routine" })).toBeVisible();
  await expectStuckBelowStatusBar(page, page.locator("main > header"));

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("button", { name: "+ New routine" })).toBeVisible();
});
