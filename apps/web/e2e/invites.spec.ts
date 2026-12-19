import { expect, test } from "@playwright/test";
import { autoConfirm, signedIn } from "./helpers";

test("non-admins don't see invites", async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings/friends");
  await expect(page.getByRole("switch", { name: /Share with friends/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Invite friends" })).toHaveCount(0);
});

test("admin invites a friend and can share the link when email is off", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  await page.route("**/api/me", (r) => r.fulfill({ json: { id: "u1", email: "tim@example.com", name: "Tim", isAdmin: true } }));
  let invites: { id: string; email: string; createdAt: string; joinedAt: string | null }[] = [
    { id: "00000000-0000-4000-8000-000000000001", email: "joined@example.com", createdAt: "2026-12-10T10:00:00.000Z", joinedAt: "2026-12-11T10:00:00.000Z" },
  ];
  await page.route("**/api/admin/invites", async (r) => {
    if (r.request().method() === "POST") {
      const { email } = r.request().postDataJSON() as { email: string };
      const invite = { id: "00000000-0000-4000-8000-000000000002", email, createdAt: "2026-12-18T00:00:00.000Z", joinedAt: null };
      invites = [invite, ...invites];
      await r.fulfill({ status: 201, json: { invite, emailed: false, appUrl: "https://liftlog.lindb.se" } });
    } else await r.fulfill({ json: { invites } });
  });
  await page.route("**/api/admin/invites/*", async (r) => {
    invites = invites.filter((i) => !r.request().url().endsWith(i.id));
    await r.fulfill({ json: { ok: true } });
  });

  await page.goto("/settings/friends");
  const section = page.getByRole("region", { name: "Invite friends" });
  await expect(section).toContainText("joined@example.com");
  await expect(section).toContainText("Joined");

  await section.getByLabel("Friend's email").fill("anna@example.com");
  await section.getByRole("button", { name: "Invite" }).click();
  await expect(section.getByRole("status")).toContainText("anna@example.com can now sign up");
  await expect(section.getByRole("status")).toContainText("https://liftlog.lindb.se");
  await expect(section.getByRole("list", { name: "Invites" })).toContainText("anna@example.com");

  await section.getByRole("button", { name: "Remove" }).click();
  await expect(section.getByRole("list", { name: "Invites" })).not.toContainText("anna@example.com");
});

const ADMIN = { id: "u1", email: "tim@example.com", name: "Tim", isAdmin: true };
const LIST = { invites: [{ id: "00000000-0000-4000-8000-000000000001", email: "joined@example.com", createdAt: "2026-12-10T10:00:00.000Z", joinedAt: "2026-12-11T10:00:00.000Z" }] };

test("invites survive a sleeping API: shown from cache, then retried until the server answers", async ({ page }) => {
  await page.clock.install();
  await signedIn(page);
  let up = true;
  await page.route("**/api/me", (r) => (up ? r.fulfill({ json: ADMIN }) : r.fulfill({ status: 502, body: "waking up" })));
  await page.route("**/api/admin/invites", (r) => (up ? r.fulfill({ json: LIST }) : r.abort("connectionreset")));

  // First visit while the API is asleep: nothing cached yet, so nothing to show...
  up = false;
  await page.goto("/settings/friends");
  const section = page.getByRole("region", { name: "Invite friends" });
  await expect(page.getByRole("switch", { name: /Share with friends/ })).toBeVisible();
  await expect(section).toHaveCount(0);
  // ...but it retries, and appears once the server is up – no restart needed.
  up = true;
  await page.clock.runFor(3_500);
  await expect(section).toContainText("joined@example.com");

  // Next launch with the API asleep again: the cached card shows straight away.
  up = false;
  await page.reload();
  await expect(section).toContainText("joined@example.com");
  await expect(section).toContainText("couldn't reach the server");
  up = true;
  await page.clock.runFor(3_500);
  await expect(section).not.toContainText("couldn't reach the server");
});

test("a definite 'not admin' answer hides a cached card", async ({ page }) => {
  await signedIn(page);
  let admin = true;
  await page.route("**/api/me", (r) => r.fulfill({ json: { ...ADMIN, isAdmin: admin } }));
  await page.route("**/api/admin/invites", (r) => r.fulfill({ json: LIST }));
  await page.goto("/settings/friends");
  await expect(page.getByRole("region", { name: "Invite friends" })).toBeVisible();
  admin = false;
  await page.reload();
  await expect(page.getByRole("switch", { name: /Share with friends/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Invite friends" })).toHaveCount(0);
});
