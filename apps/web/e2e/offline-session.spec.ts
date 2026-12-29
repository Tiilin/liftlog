import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

const down = { status: 502, body: "<!DOCTYPE html><title>502</title>", contentType: "text/html" };

test("stays signed in when the API is down instead of showing the sign-in screen", { tag: "@android" }, async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();

  // The API goes down (Render returns 502 for every /api request) and the app is reopened.
  await page.route("**/api/**", (r) => r.fulfill(down));
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByText("Can't reach Crosscut right now.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Sign in with/ })).toHaveCount(0);
});

test("a definite signed-out answer still shows the sign-in screen", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: null }));
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign in with Face ID" })).toBeVisible();
});

test("passkey sign-in says the server is unreachable on a 502", async ({ page }) => {
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: null }));
  await page.route("**/api/auth/passkey/generate-authenticate-options*", (r) => r.fulfill(down));
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in with Face ID" }).click();
  await expect(page.getByText("Can't reach Crosscut right now. Try again in a minute.")).toBeVisible();
  await expect(page.getByText("Passkey sign-in failed")).toHaveCount(0);
});

test("signing out on purpose forgets the cached user", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/auth/sign-out", (r) => r.fulfill({ json: { success: true } }));
  await page.goto("/settings/account");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.unroute("**/api/auth/get-session");
  await page.route("**/api/auth/get-session", (r) => r.fulfill(down));
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: /Sign in with/ })).toBeVisible();
  await expect(page.getByText("Can't reach Crosscut right now. Try again in a minute.")).toBeVisible();
});
