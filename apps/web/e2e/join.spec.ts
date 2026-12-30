import { expect, test, type Page } from "@playwright/test";
import { signedIn, startButton } from "./helpers";

const TOKEN = "a".repeat(43);
const CODE = "K7QF-M2XD";

/** A phone nobody has signed in on, whose owner has been invited. */
async function invited(page: Page) {
  await signedIn(page);
  let session = false;
  const passkeys: { id: string }[] = [];
  const joined: string[] = [];
  await page.route("**/api/auth/get-session", (r) => (session ? r.fallback() : r.fulfill({ status: 200, body: "null", contentType: "application/json" })));
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: passkeys }));
  await page.route("**/api/auth/invitation?*", (r) => r.fulfill({ json: new URL(r.request().url()).searchParams.get("token") === TOKEN && !session ? { email: "anna@example.com", inviterName: "Tim" } : null }));
  await page.route("**/api/auth/invitation/join", async (r) => {
    const { key } = r.request().postDataJSON() as { key: string };
    if (key !== TOKEN && key !== CODE) return r.fulfill({ status: 400, json: { message: "That code isn't right. Try again." } });
    joined.push(key);
    session = true;
    await r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/auth/passkey/generate-register-options*", (r) =>
    r.fulfill({ json: { challenge: "bW9jaw", rp: { id: "localhost", name: "Crosscut" }, user: { id: "YW5uYQ", name: "anna@example.com", displayName: "anna@example.com" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }] } }),
  );
  await page.route("**/api/auth/passkey/verify-registration", async (r) => {
    passkeys.push({ id: "p1" });
    await r.fulfill({ json: { id: "p1" } });
  });
  return { joined, passkeys };
}

/** Chromium's stand-in for Face ID. With `says` false the person never agrees. */
async function faceId(page: Page, says: boolean) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: says, automaticPresenceSimulation: says } });
}

test("an invited friend starts with Face ID from the email's link, without a code", { tag: "@android" }, async ({ page }, info) => {
  const { joined, passkeys } = await invited(page);
  await faceId(page, true);
  await page.goto(`/join/${TOKEN}`);
  await expect(page.getByRole("heading", { name: "Tim invited you" })).toBeVisible();
  await expect(page.getByText("anna@example.com")).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.getByRole("button", { name: /^Start with / }).click();
  if (info.project.name === "iphone") {
    // Chrome on Android offers its own install button instead, when it can.
    await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
    await expect(page.getByRole("list")).toContainText("tap Sign in with Face ID");
    await page.getByRole("button", { name: "Not now, just start" }).click();
  }
  await expect(startButton(page)).toBeVisible();
  expect(joined).toEqual([TOKEN]);
  expect(passkeys).toHaveLength(1);
});

test("without Face ID the link is enough too", async ({ page }) => {
  const { joined, passkeys } = await invited(page);
  await page.goto(`/join/${TOKEN}`);
  await page.getByRole("button", { name: "Start without Face ID" }).click();
  await expect(page.getByRole("list")).toContainText("enter the code from your invitation");
  await page.getByRole("button", { name: "Not now, just start" }).click();
  await expect(startButton(page)).toBeVisible();
  expect(joined).toEqual([TOKEN]);
  expect(passkeys).toHaveLength(0);
});

test("when Face ID fails the account is there, and it is offered once more", async ({ page }) => {
  await invited(page);
  await page.addInitScript(() => {
    navigator.credentials.create = () => Promise.reject(new DOMException("Closed", "NotAllowedError"));
  });
  await page.goto(`/join/${TOKEN}`);
  await page.getByRole("button", { name: "Start with Face ID" }).click();
  await expect(page.getByRole("heading", { name: "Use Face ID from now on" })).toBeVisible();
  await page.getByRole("button", { name: "Set up Face ID" }).click();
  await expect(page.getByRole("alert")).toContainText("Face ID wasn't set up");
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
});

test("a used invitation leads to signing in", async ({ page }) => {
  await invited(page);
  await page.goto(`/join/${"b".repeat(43)}`);
  await expect(page.getByRole("status")).toContainText("already been used");
  await expect(page.getByRole("button", { name: "Sign in with Face ID" })).toBeVisible();
});

test("the code from the invitation is all it takes in the app, also after a QR code", async ({ page }) => {
  const { joined } = await invited(page);
  await page.route("**/api/auth/passkey/generate-authenticate-options", (r) => r.fulfill({ json: { challenge: "bW9jaw", rpId: "localhost" } }));
  await page.addInitScript(() => {
    navigator.credentials.get = () => Promise.reject(new DOMException("Closed", "NotAllowedError"));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in with Face ID" }).click();
  await expect(page.getByRole("alert")).toContainText("Did you get a QR code?");
  await page.getByRole("alert").getByRole("button", { name: "I have an invitation" }).click();
  await expect(page.getByRole("textbox")).toHaveCount(1);
  const code = page.getByLabel("Code from the invitation");
  await code.fill("aaaa1111");
  await expect(page.getByRole("alert")).toHaveText("That code isn't right. Try again.");
  await code.pressSequentially("k7qf m2xd");
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(startButton(page)).toBeVisible();
  expect(joined).toEqual([CODE]);

  // This phone is known from now on.
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.reload();
  await expect(page.getByRole("button", { name: "Email me a code instead" })).toBeVisible();
  await expect(page.getByRole("button", { name: "I have an invitation" })).toHaveCount(0);
});
