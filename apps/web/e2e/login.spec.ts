import { expect, test } from "@playwright/test";
import { askByEmail, signedIn, startButton } from "./helpers";

test("shows the sign-in screen when signed out", async ({ page }) => {
  // No API in this test: the session request fails, so the app shows the login screen.
  await page.route("**/api/auth/get-session", (route) => route.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Crosscut" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Face ID" })).toBeVisible();
  await expect(page.getByRole("button", { name: "I have an invitation" })).toBeVisible();
});

test("on Android, passkey sign-in is offered as fingerprint", { tag: "@android-only" }, async ({ page }) => {
  await page.route("**/api/auth/get-session", (route) => route.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with fingerprint" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Face ID/ })).toHaveCount(0);
});

test("signs in with a code from the email, after a wrong one", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  let session = false;
  await page.route("**/api/auth/get-session", (r) => (session ? r.fallback() : r.fulfill({ status: 200, body: "null", contentType: "application/json" })));
  let asked: unknown;
  await page.route("**/api/auth/email-otp/send-verification-otp", async (r) => {
    asked = r.request().postDataJSON();
    await r.fulfill({ json: { success: true } });
  });
  await page.route("**/api/auth/sign-in/email-otp", async (r) => {
    const { otp } = r.request().postDataJSON() as { otp: string };
    if (otp !== "482913") return r.fulfill({ status: 400, json: { code: "INVALID_OTP", message: "Invalid OTP" } });
    session = true;
    await r.fulfill({ json: { token: "t", user: { id: "u1", email: "tim@example.com", name: "Tim" } } });
  });
  await page.goto("/");
  await askByEmail(page);
  await page.getByPlaceholder("you@example.com").fill("tim@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(asked).toMatchObject({ email: "tim@example.com", type: "sign-in" });

  // The last digit is enough, there is nothing to press.
  await page.getByLabel("Code from the email").fill("111111");
  await expect(page.getByRole("alert")).toHaveText("That code isn't right. Try again.");
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByRole("status")).toHaveText("A new code is on its way.");
  await page.getByLabel("Code from the email").fill("482913");
  // Face ID is offered once, while no new code is needed for it.
  await expect(page.getByRole("heading", { name: /from now on$/ })).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(startButton(page)).toBeVisible();
  await page.reload();
  await expect(startButton(page)).toBeVisible();
});

test("the code field is still there after reading the email in another app", async ({ page }) => {
  let checks = 0;
  await page.route("**/api/auth/get-session", async (r) => {
    checks++;
    await new Promise((done) => setTimeout(done, 100));
    await r.fulfill({ status: 200, body: "null", contentType: "application/json" });
  });
  await page.route("**/api/auth/email-otp/send-verification-otp", (r) => r.fulfill({ json: { success: true } }));
  for (const path of ["/", "/oauth/login"]) {
    await page.goto(path);
    await askByEmail(page);
    await page.getByPlaceholder("you@example.com").fill("tim@example.com");
    await page.getByRole("button", { name: "Email me a code" }).click();
    const code = page.getByLabel("Code from the email");
    await code.fill("48");

    // Coming back checks the session again, which must not start the page over.
    const before = checks;
    const answered = page.waitForResponse("**/api/auth/get-session");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
    await answered;
    expect(checks).toBeGreaterThan(before);
    await expect(code).toHaveValue("48");

    // iOS closed the app meanwhile.
    await page.reload();
    await expect(code).toBeVisible();
    await expect(page.getByText("tim@example.com")).toBeVisible();
    await page.getByRole("button", { name: "Use another email" }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: /^Sign in with/ })).toBeVisible();
  }
});
