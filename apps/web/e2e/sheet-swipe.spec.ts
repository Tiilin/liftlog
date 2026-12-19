import { expect, test, type Page } from "@playwright/test";
import { signedIn } from "./helpers";

/** Drags a finger from (x, y) down by `dy` px in `steps` moves over `ms` (Chromium touch events). */
async function swipeDown(page: Page, x: number, y: number, dy: number, ms = 400, steps = 8) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(ms / steps);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (dy * i) / steps }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

// Sheets with a grab handle close when swiped down (issue #100).
test("a bottom sheet closes on swipe down and snaps back on a short drag", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();

  await page.getByLabel("Barbell Squat options").click();
  const sheet = page.getByRole("dialog", { name: "Barbell Squat options" });
  const item = sheet.getByRole("menuitemradio", { name: "Weight & reps" });
  await expect(item).toBeVisible();
  await page.waitForTimeout(300); // let the slide-up animation finish
  const box = (await item.boundingBox())!;

  // A short, slow drag snaps back.
  await swipeDown(page, box.x + 40, box.y + 10, 40, 600);
  await expect(sheet).toBeVisible();
  await expect.poll(() => item.boundingBox().then((b) => Math.round(b!.y))).toBe(Math.round(box.y));

  // A long drag closes it without picking anything.
  await swipeDown(page, box.x + 40, box.y + 10, 250);
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Barbell Squat sets" }).getByLabel("Weight in kg")).toHaveCount(1);
});
