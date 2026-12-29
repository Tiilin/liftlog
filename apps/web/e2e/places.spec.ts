import { expect, test, type Page } from "@playwright/test";
import { signedIn } from "./helpers";

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });

test("places are changed and deleted in Settings", async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings/workouts");
  await button(page, /^Where you train/).click();
  await button(page, "Add home").click();
  await page.getByRole("textbox", { name: "Name of the place" }).fill("Garage");
  await page.getByRole("switch", { name: /^Bench/ }).click();
  await button(page, "Save").click();
  await button(page, /^Garage/).click();
  await page.getByRole("switch", { name: /^Pull-up bar/ }).click();
  await button(page, "Save").click();
  await expect(button(page, /^Garage/)).toContainText("Bench, pull-up bar");
  await button(page, /^Garage/).click();
  await button(page, "Delete place").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete place" }).click();
  await expect(page.getByRole("list", { name: "Places" })).toHaveCount(0);
  await expect(button(page, "Add home")).toBeVisible();
});
