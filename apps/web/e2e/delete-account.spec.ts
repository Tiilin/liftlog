import { expect, test } from "@playwright/test";
import { logSquatWorkout, signedIn } from "./helpers";

test("deletes the account with a code, and everything on the device with it", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  let deleted = false;
  await page.route("**/api/auth/get-session", (r) => (deleted ? r.fulfill({ status: 200, body: "null", contentType: "application/json" }) : r.fallback()));
  await page.route("**/api/auth/email-otp/send-verification-otp", (r) => r.fulfill({ json: { success: true } }));
  await page.route("**/api/me", async (r) => {
    if (r.request().method() !== "DELETE") return r.fallback();
    const { code } = r.request().postDataJSON() as { code: string };
    if (code !== "482913") return r.fulfill({ status: 400, json: { error: "That code isn't right. Try again." } });
    deleted = true;
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await logSquatWorkout(page, [["100", "5"]]);
  await page.goto("/settings/account");
  await page.getByRole("button", { name: /Delete account/ }).click();
  await expect(page.getByText("1 workout, 0 routines")).toBeVisible();

  await page.getByRole("button", { name: "Delete my account" }).click();
  const sheet = page.getByRole("dialog", { name: "Delete your account?" });
  // Unlike sign-in, a complete code does nothing until the button is pressed.
  await sheet.getByLabel("Code from the email").fill("111111");
  await sheet.getByRole("button", { name: "Delete for good" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("That code isn't right. Try again.");
  await sheet.getByLabel("Code from the email").fill("482913");
  await sheet.getByRole("button", { name: "Delete for good" }).click();

  await expect(page.getByText("Your account and everything in it has been deleted.")).toBeVisible();
  const left = await page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name!);
    let rows = 0;
    for (const name of names) {
      const db = await new Promise<IDBDatabase>((done, fail) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => done(open.result);
        open.onerror = () => fail(open.error);
      });
      for (const store of ["workouts", "workoutSets"]) {
        if (!db.objectStoreNames.contains(store)) continue;
        rows += await new Promise<number>((done) => {
          const count = db.transaction(store).objectStore(store).count();
          count.onsuccess = () => done(count.result);
        });
      }
      db.close();
    }
    return { databases: names.length, rows };
  });
  expect(left.databases).toBeGreaterThan(0);
  expect(left.rows).toBe(0);
});
