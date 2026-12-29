import { expect, test, type Page } from "@playwright/test";
import { signedIn } from "./helpers";

/**
 * Chrome fires beforeinstallprompt when the app is installable; headless Chromium doesn't, so the
 * test fires one with a scripted answer and records whether prompt() was called.
 */
async function offerInstall(page: Page, outcome: "accepted" | "dismissed") {
  await page.evaluate((outcome) => {
    const w = window as unknown as { prompted: number };
    w.prompted = 0;
    const e = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(e, {
      prompt: async () => void w.prompted++,
      userChoice: Promise.resolve({ outcome, platform: "web" }),
    });
    window.dispatchEvent(e);
  }, outcome);
}

const prompted = (page: Page) => page.evaluate(() => (window as unknown as { prompted: number }).prompted);

test("Android: Settings offers Install app when Chrome can install it", { tag: "@android-only" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings");
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  await expect(page.getByRole("button", { name: "Install Crosscut" })).toHaveCount(0);

  await offerInstall(page, "accepted");
  await page.getByRole("button", { name: "Install Crosscut" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Crosscut is on your home screen." })).toBeVisible();
  expect(await prompted(page)).toBe(1);
  // The prompt can only be used once.
  await expect(page.getByRole("button", { name: "Install Crosscut" })).toHaveCount(0);
});

test("Android: a dismissed install dialog hides the card until Chrome offers it again", { tag: "@android-only" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings");
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  await offerInstall(page, "dismissed");
  await page.getByRole("button", { name: "Install Crosscut" }).click();
  await expect(page.getByRole("heading", { name: "Install app" })).toHaveCount(0);
  await offerInstall(page, "dismissed");
  await expect(page.getByRole("button", { name: "Install Crosscut" })).toBeVisible();
});

test("the web app manifest is installable", { tag: "@android" }, async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ name: "Crosscut", id: "/", start_url: "/", scope: "/", display: "standalone" });
  const sizes = (manifest.icons as { sizes: string; purpose?: string }[]).map((i) => `${i.sizes}${i.purpose ? ` ${i.purpose}` : ""}`);
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512", "512x512 maskable"]));
});
