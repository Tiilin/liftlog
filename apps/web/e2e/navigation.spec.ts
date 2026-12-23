import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

test.use({ viewport: { width: 390, height: 600 } });

test("a new page starts at the top, and the tab bar stays at the bottom", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/profile");
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  await page.evaluate(() => scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);

  // Long page → long page: without the reset, Settings would open scrolled down.
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  await page.evaluate(() => scrollTo(0, 500));
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  expect(await page.evaluate(() => scrollY)).toBe(0);

  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Friends" }).click();
  await expect(page.getByRole("heading", { name: "Friends" })).toBeVisible();
  const nav = await page.getByRole("navigation", { name: "Main" }).boundingBox();
  // The bar floats 12 px above the bottom.
  expect(Math.round(nav!.y + nav!.height)).toBe(588);
});

test("iOS Home Screen app: short pages stay taller than the screen so the tab bar keeps its place", async ({ page }) => {
  // iOS 26 lifts the fixed tab bar when a page is shorter than the screen (Friends). Simulate the
  // installed app on a screen a bit taller than the viewport.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { get: () => true });
    Object.defineProperty(screen, "height", { get: () => 660 });
    Object.defineProperty(screen, "width", { get: () => 390 });
  });
  await signedIn(page);
  await page.goto("/friends");
  await expect(page.getByRole("heading", { name: "Friends" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(660);
  const nav = await page.getByRole("navigation", { name: "Main" }).boundingBox();
  // The bar floats 12 px above the bottom.
  expect(Math.round(nav!.y + nav!.height)).toBe(588);
});
