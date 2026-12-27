import { expect, test } from "@playwright/test";
import { autoConfirm, signedIn } from "./helpers";

test("profile lists passkeys, removes an old one and can always add Face ID for this address", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  let list = [{ id: "old", name: "iPhone", createdAt: "2026-12-17T20:59:52.605Z" }];
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: list }));
  let deleted: unknown = null;
  await page.route("**/api/auth/passkey/delete-passkey", async (r) => {
    deleted = r.request().postDataJSON();
    list = [];
    await r.fulfill({ json: { status: true } });
  });

  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Profile" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Account/ }).click();
  const passkeys = page.getByRole("list", { name: "Passkeys" });
  await expect(passkeys).toContainText("iPhone");
  // Even with a passkey on the account, Face ID can be set up for this address.
  await expect(page.getByRole("button", { name: "Set up Face ID on this device" })).toBeVisible();

  await page.getByRole("button", { name: "Remove iPhone" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Passkey removed." })).toBeVisible();
  expect(deleted).toEqual({ id: "old" });
  await expect(page.getByRole("list", { name: "Passkeys" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Set up Face ID on this device" })).toBeVisible();
});

test("on Android, a new passkey is named after Android and set up as fingerprint", { tag: "@android-only" }, async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: [] }));
  let name: string | undefined;
  await page.route("**/api/auth/passkey/generate-register-options*", async (r) => {
    name = new URL(r.request().url()).searchParams.get("name") ?? undefined;
    await r.fulfill({ status: 400, json: { message: "stop here" } });
  });
  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { name: "Fingerprint" })).toBeVisible();
  await page.getByRole("button", { name: "Set up fingerprint on this device" }).click();
  await expect.poll(() => name).toMatch(/^Android · /);
});

test("a passkey asks for a code first when it's been a while since sign-in", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: [] }));
  let fresh = false;
  let tries = 0;
  await page.route("**/api/auth/passkey/generate-register-options*", async (r) => {
    tries++;
    await r.fulfill(fresh ? { status: 400, json: { message: "stop here" } } : { status: 403, json: { code: "SESSION_NOT_FRESH", message: "Session is not fresh" } });
  });
  await page.route("**/api/auth/email-otp/send-verification-otp", (r) => r.fulfill({ json: { success: true } }));
  await page.route("**/api/auth/sign-in/email-otp", async (r) => {
    fresh = true;
    await r.fulfill({ json: { token: "t", user: { id: "u1", email: "tim@example.com", name: "Tim" } } });
  });
  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Set up Face ID on this device" }).click();
  await page.getByLabel("Code from the email").fill("482913");
  // Carries on by itself after the code.
  await expect.poll(() => tries).toBe(2);
});
