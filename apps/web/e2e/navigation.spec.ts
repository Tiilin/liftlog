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
  expect(Math.round(nav!.y + nav!.height)).toBe(600);
});

test("iOS Home Screen app: the tab bar reaches the real bottom when iOS shortens the viewport", async ({ page }) => {
  // Simulate the iOS 26 bug: the viewport (600) is shorter than the screen by the top inset (60).
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { get: () => true });
    Object.defineProperty(screen, "height", { get: () => 660 });
    Object.defineProperty(screen, "width", { get: () => 390 });
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "body { padding-top: 60px !important; }";
      document.head.append(s);
    });
  });
  await signedIn(page);
  await page.goto("/friends");
  await expect(page.getByRole("heading", { name: "Friends" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect.poll(async () => {
    const box = await nav.boundingBox();
    return Math.round(box!.y + box!.height);
  }).toBe(660);
});
