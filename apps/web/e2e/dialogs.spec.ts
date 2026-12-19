import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

// Confirmations, alerts and prompts use the app's own sheet, not the native iOS alert (issue #98).
test("discard, finish and rename use app-styled dialogs", { tag: "@android" }, async ({ page }) => {
  let nativeDialogs = 0;
  page.on("dialog", (d) => {
    nativeDialogs++;
    void d.dismiss();
  });
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start empty workout" }).click();

  // Cancel keeps the workout; the destructive button discards it.
  await page.getByRole("button", { name: "Discard workout" }).click();
  const discard = page.getByRole("alertdialog", { name: "Discard this workout?" });
  await expect(discard).toContainText("Everything logged in it will be removed.");
  await discard.getByRole("button", { name: "Cancel" }).click();
  await expect(discard).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  await page.getByRole("button", { name: "Discard workout" }).click();
  await discard.getByRole("button", { name: "Discard workout" }).click();
  await expect(page.getByRole("button", { name: "Start empty workout" })).toBeVisible();

  // Finishing an empty workout explains why nothing was saved.
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  const discarded = page.getByRole("alertdialog", { name: "Workout discarded" });
  await expect(discarded).toContainText("Nothing was logged");
  await discarded.getByRole("button", { name: "OK" }).click();
  await expect(discarded).toHaveCount(0);

  // Rename: the prompt is prefilled and saves through the auth API.
  let saved: unknown;
  await page.route("**/api/auth/update-user", async (r) => {
    saved = r.request().postDataJSON();
    await r.fulfill({ json: { status: true } });
  });
  await page.goto("/profile");
  await page.getByRole("button", { name: "Edit name" }).click();
  const rename = page.getByRole("alertdialog", { name: "Your name" });
  await expect(rename.getByRole("textbox", { name: "Your name" })).toHaveValue("Tim");
  await rename.getByRole("textbox", { name: "Your name" }).fill("Timothy");
  await rename.getByRole("button", { name: "Save" }).click();
  await expect(rename).toHaveCount(0);
  await expect.poll(() => saved).toEqual({ name: "Timothy" });

  expect(nativeDialogs).toBe(0);
});
