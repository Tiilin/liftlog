import { expect, test } from "@playwright/test";
import { autoConfirm, signedIn } from "./helpers";

const IPHONE_APP = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

test("changes the email with a code from the old and the new address", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: [] }));
  let email = "tim@example.com";
  const session = { id: "s1", userId: "u1", token: "t", expiresAt: "2099-01-01T00:00:00.000Z", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" };
  await page.route("**/api/auth/get-session*", (r) => r.fulfill({ json: { session, user: { id: "u1", email, name: "Tim", emailVerified: true, createdAt: session.createdAt, updatedAt: session.updatedAt } } }));
  const calls: string[] = [];
  await page.route(/\/api\/me\/email(\/\w+)?$/, async (r) => {
    const step = new URL(r.request().url()).pathname.replace("/api/me/email", "") || "/start";
    const { newEmail, code } = r.request().postDataJSON() as { newEmail: string; code?: string };
    calls.push(step);
    const right = { "/old": "111111", "/new": "222222" }[step];
    if (right && code !== right) return r.fulfill({ status: 400, json: { error: "That code isn't right. Try again." } });
    if (step === "/new") email = newEmail;
    await r.fulfill({ json: { ok: true } });
  });

  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Change email" }).click();
  await page.getByLabel("New email").fill("tim.new@example.com");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Step 1 of 2")).toBeVisible();
  // Without a passkey there is nothing to offer instead.
  await expect(page.getByRole("button", { name: /Can't open that inbox/ })).toHaveCount(0);
  await page.getByLabel("Code from the email").fill("999999");
  await expect(page.getByRole("alert")).toHaveText("That code isn't right. Try again.");
  await page.getByLabel("Code from the email").fill("111111");
  await expect(page.getByText("Step 2 of 2")).toBeVisible();

  // iOS may close the app while its user reads the email.
  await page.reload();
  await expect(page.getByText("Step 2 of 2")).toBeVisible();
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText("A new code is on its way.")).toBeVisible();
  await page.getByLabel("Code from the email").fill("222222");
  await expect(page.getByText("Your email is changed")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("codes go to tim.new@example.com");
  expect(calls).toEqual(["/start", "/old", "/old", "/resend", "/new"]);

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("tim.new@example.com")).toBeVisible();
});

test("lists where you're signed in and signs out other devices", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  const device = (id: string, userAgent: string) => ({ id, userAgent, signedInAt: "2026-10-01T10:00:00.000Z", lastActiveAt: "2026-11-02T10:00:00.000Z", current: id === "d1" });
  let devices = [device("d1", IPHONE_APP), device("d2", MAC), device("d3", IPHONE_APP)];
  await page.route("**/api/me/devices", async (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: { devices } });
    devices = devices.filter((d) => d.current);
    await r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/me/devices/*", async (r) => {
    devices = devices.filter((d) => !r.request().url().endsWith(d.id));
    await r.fulfill({ json: { ok: true } });
  });

  await page.goto("/settings/account");
  const items = page.getByRole("list", { name: "Devices" }).getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.first()).toContainText("This device");
  await expect(items.first().getByRole("button")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out Mac · Chrome" }).click();
  await expect(page.getByText("Mac · Chrome is signed out.")).toBeVisible();
  await expect(items).toHaveCount(2);
  // With one other left, its own button is enough.
  await expect(page.getByRole("button", { name: "Sign out all other devices" })).toHaveCount(0);

  devices = [device("d1", IPHONE_APP), device("d2", MAC), device("d3", IPHONE_APP)];
  await page.reload();
  await page.getByRole("button", { name: "Sign out all other devices" }).click();
  await expect(page.getByText("Only this device is signed in now.")).toBeVisible();
  await expect(items).toHaveCount(1);
});
