import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

const bg = (page: import("@playwright/test").Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("appearance: follows the system, can be forced light or dark, and sticks after reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signedIn(page);
  await page.goto("/settings/appearance");
  await expect(page.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
  expect(await bg(page)).toBe("rgb(15, 17, 21)");

  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => bg(page)).toBe("rgb(242, 243, 245)");

  await page.getByRole("radio", { name: "Dark" }).click();
  await expect.poll(() => bg(page)).toBe("rgb(15, 17, 21)");

  await page.getByRole("radio", { name: "Light" }).click();
  await expect.poll(() => bg(page)).toBe("rgb(242, 243, 245)");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f2f3f5");

  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
  expect(await bg(page)).toBe("rgb(242, 243, 245)");
});
