import { expect, test, type Locator, type Page } from "@playwright/test";
import { openRoutines, signedIn, startEmptyWorkout } from "./helpers";

/** Drags a finger from the middle of `el` by (dx, dy) and lets go. */
async function drag(page: Page, el: Locator, dx: number, dy = 0, steps = 8) {
  const b = (await el.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(40);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

// Issue #237.
test("swipe a set to the left to delete it, and undo", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const kg = page.getByRole("table", { name: "Barbell Squat sets" }).getByLabel("Weight in kg");
  await expect(kg).toHaveCount(1);
  for (const n of [2, 3]) {
    await page.getByRole("button", { name: "+ Add set" }).click();
    await expect(kg).toHaveCount(n);
  }
  for (const i of [0, 1, 2]) await kg.nth(i).fill(String(100 + i));
  await kg.nth(2).blur();
  const values = () => kg.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  const del = page.getByRole("button", { name: "Delete set 2" });

  // Up and down, or to the right, is not a delete.
  await drag(page, kg.nth(1), 10, -60);
  await drag(page, kg.nth(1), 80);
  await expect(del).toHaveCount(0);

  // A short swipe shows Delete. A tap on the row then only closes it.
  await drag(page, kg.nth(1), -70);
  await expect(del).toBeVisible();
  const row = (await page.getByRole("button", { name: "Complete set 1" }).boundingBox())!;
  const second = (await del.boundingBox())!;
  await page.touchscreen.tap(row.x - 60, second.y + second.height / 2);
  await expect(del).toHaveCount(0);
  await expect(kg.nth(1)).not.toBeFocused();

  await drag(page, kg.nth(1), -70);
  await page.waitForTimeout(300);
  await del.tap();
  await expect.poll(values).toEqual(["100", "102"]);
  await page.getByRole("button", { name: "Undo delete set 2" }).click();
  await expect.poll(values).toEqual(["100", "101", "102"]);

  // A long swipe deletes at once, and the line with Undo goes away by itself.
  await drag(page, page.getByRole("button", { name: "Complete set 3" }), -260);
  await expect.poll(values).toEqual(["100", "101"]);
  await expect(page.getByRole("button", { name: "Undo delete set 3" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo delete set 3" })).toHaveCount(0, { timeout: 8000 });

  // Typing works as before.
  await kg.nth(1).tap();
  await expect(kg.nth(1)).toBeFocused();
  await page.keyboard.type("90");
  await kg.nth(1).blur();
  await expect.poll(values).toEqual(["100", "90"]);
});

test("swipe works in the routine editor too, down to the last set", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await openRoutines(page);
  await page.getByRole("button", { name: "+ New routine" }).click();
  await page.getByPlaceholder("e.g. Legs").fill("Legs");
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  await page.getByLabel("Search exercises").fill("squat");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  const kg = page.getByRole("table", { name: "Barbell Squat sets" }).getByLabel(/weight in kg/);
  await expect(kg).toHaveCount(3);
  for (const i of [0, 1, 2]) {
    await kg.nth(i).fill(String(100 + i));
    await kg.nth(i).blur();
  }
  const values = () => kg.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  await expect.poll(values).toEqual(["100", "101", "102"]);

  await drag(page, kg.nth(0), -70);
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Delete Barbell Squat set 1" }).tap();
  await expect.poll(values).toEqual(["101", "102"]);
  await drag(page, kg.nth(0), -260);
  await expect.poll(values).toEqual(["102"]);
  // A routine exercise has at least one set.
  await drag(page, kg.nth(0), -260);
  await expect.poll(values).toEqual(["102"]);

  // Both come back in their old places, and a number that is still being typed is kept.
  await kg.nth(0).fill("120");
  await page.getByRole("button", { name: "Undo delete set 1" }).last().click();
  await page.getByRole("button", { name: "Undo delete set 1" }).click();
  await expect.poll(values).toEqual(["100", "101", "120"]);
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: /^Legs/ }).click();
  await expect(page.getByRole("dialog")).toContainText("3 sets");
});
