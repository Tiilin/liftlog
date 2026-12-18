import { expect, test } from "@playwright/test";

test("shows the sign-in screen when signed out", async ({ page }) => {
  // No API in this test: the session request fails, so the app shows the login screen.
  await page.route("**/api/auth/get-session", (route) => route.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Liftlog" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Face ID" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
});

test("on Android, passkey sign-in is offered as fingerprint", { tag: "@android-only" }, async ({ page }) => {
  await page.route("**/api/auth/get-session", (route) => route.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with fingerprint" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Face ID/ })).toHaveCount(0);
});

test("confirms a magic link was requested", async ({ page }) => {
  await page.route("**/api/auth/get-session", (route) => route.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.route("**/api/auth/sign-in/magic-link", (route) => route.fulfill({ status: 200, body: '{"status":true}', contentType: "application/json" }));
  await page.goto("/");
  await page.getByPlaceholder("you@example.com").fill("tim@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText("tim@example.com");
});
