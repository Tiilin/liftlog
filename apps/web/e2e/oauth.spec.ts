import { expect, test } from "@playwright/test";

const signedQuery = "client_id=abc&scope=openid%20liftlog%3Aread%20liftlog%3Awrite&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback&sig=s&exp=1";

test("consent page explains access and returns to Claude on Allow", async ({ page }) => {
  const user = { id: "u1", email: "tim@example.com", name: "Tim" };
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: { session: { id: "s", userId: "u1", expiresAt: "2027-01-01T00:00:00Z" }, user } }));
  await page.route("**/api/auth/oauth2/public-client*", (r) => r.fulfill({ json: { client_id: "abc", client_name: "Claude" } }));
  let consentBody: unknown;
  await page.route("**/api/auth/oauth2/consent", async (r) => {
    consentBody = r.request().postDataJSON();
    await r.fulfill({ json: { redirect: true, url: "/?connected=1" } });
  });

  await page.goto(`/oauth/consent?${signedQuery}`);
  await expect(page.getByRole("heading", { name: "Connect Claude to Crosscut?" })).toBeVisible();
  await expect(page.getByText("See your workouts, routines, exercises and progress")).toBeVisible();
  const write = page.getByRole("switch", { name: /create and change routines/ });
  await expect(write).toBeChecked();
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL("**/?connected=1");
  expect(consentBody).toMatchObject({ accept: true, scope: "openid liftlog:read liftlog:write", oauth_query: signedQuery });
});

test("consent page can grant read-only access", async ({ page }) => {
  const user = { id: "u1", email: "tim@example.com", name: "Tim" };
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: { session: { id: "s", userId: "u1", expiresAt: "2027-01-01T00:00:00Z" }, user } }));
  await page.route("**/api/auth/oauth2/public-client*", (r) => r.fulfill({ json: { client_id: "abc", client_name: "Claude" } }));
  let consentBody: unknown;
  await page.route("**/api/auth/oauth2/consent", async (r) => {
    consentBody = r.request().postDataJSON();
    await r.fulfill({ json: { redirect: true, url: "/?connected=1" } });
  });
  await page.goto(`/oauth/consent?${signedQuery}`);
  await page.getByRole("switch", { name: /create and change routines/ }).click();
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL("**/?connected=1");
  expect(consentBody).toMatchObject({ accept: true, scope: "openid liftlog:read" });
});

test("OAuth login page offers sign-in and continues authorization once signed in", async ({ page }) => {
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.goto(`/oauth/login?${signedQuery}`);
  await expect(page.getByText("Sign in to connect your training data.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Face ID" })).toBeVisible();

  // With a session, the page restarts /oauth2/authorize with the original (unsigned) query.
  const user = { id: "u1", email: "tim@example.com", name: "Tim" };
  await page.unroute("**/api/auth/get-session");
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: { session: { id: "s", userId: "u1", expiresAt: "2027-01-01T00:00:00Z" }, user } }));
  const authorize = page.waitForRequest("**/api/auth/oauth2/authorize*");
  await page.route("**/api/auth/oauth2/authorize*", (r) => r.fulfill({ status: 200, body: "ok" }));
  await page.reload();
  const url = new URL((await authorize).url());
  expect(url.searchParams.get("client_id")).toBe("abc");
  expect(url.searchParams.has("sig")).toBe(false);
});
