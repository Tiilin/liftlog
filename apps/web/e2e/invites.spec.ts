import { expect, test } from "@playwright/test";
import { autoConfirm, signedIn } from "./helpers";

type Invite = { id: string; email: string; createdAt: string; joinedAt: string | null };
const invite = (n: number, email: string, joinedAt: string | null = null): Invite => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, email, createdAt: "2026-12-18T10:00:00.000Z", joinedAt });
const answer = (invites: Invite[], maxPending: number | null = 5, canInvite = true) => ({ invites, canInvite, maxPending });

test("a friend invites up to five, and removing one makes room", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  let invites = [invite(9, "joined@example.com", "2026-12-19T10:00:00.000Z"), ...[1, 2, 3, 4].map((n) => invite(n, `pal${n}@example.com`))];
  await page.route("**/api/invites", async (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: answer(invites) });
    const { email } = r.request().postDataJSON() as { email: string };
    if (email === "taken@example.com") return r.fulfill({ status: 409, json: { error: "This email has already been invited." } });
    invites = [invite(5, email), ...invites];
    await r.fulfill({ status: 201, json: { invite: invites[0], emailed: true, appUrl: "https://liftlog.lindb.se" } });
  });
  await page.route("**/api/invites/*", async (r) => {
    invites = invites.filter((i) => !r.request().url().endsWith(i.id));
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto("/settings/friends");
  const card = page.getByRole("region", { name: "Invite friends" });
  await expect(card).toContainText("4 of 5 waiting");
  await card.getByLabel("Friend's email").fill("taken@example.com");
  await card.getByRole("button", { name: "Invite" }).click();
  await expect(card.getByRole("alert")).toHaveText("This email has already been invited.");
  await card.getByLabel("Friend's email").fill("anna@example.com");
  await card.getByRole("button", { name: "Invite" }).click();
  await expect(card.getByRole("status")).toContainText("Invitation emailed to anna@example.com");
  await expect(card).toContainText("You have 5 invites waiting");
  await expect(card.getByLabel("Friend's email")).toHaveCount(0);
  await card.getByRole("listitem").filter({ hasText: "pal1@example.com" }).getByRole("button", { name: "Remove" }).click();
  await expect(card).toContainText("4 of 5 waiting");
  await expect(card.getByLabel("Friend's email")).toBeVisible();
  await expect(page.getByRole("region", { name: "Everyone's invites" })).toHaveCount(0);
});

test("admin sees who invited whom and turns invites off", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/me", (r) => r.fulfill({ json: ADMIN }));
  await page.route("**/api/invites", (r) => r.fulfill({ json: answer([], null) }));
  await page.route("**/api/admin/invites", (r) => r.fulfill({ json: { invites: [{ ...invite(1, "pal@example.com"), invitedBy: "Anna" }, { ...invite(2, "old@example.com"), invitedBy: null }], friendsCanInvite: true } }));
  let saved: unknown;
  await page.route("**/api/admin/invites/settings", async (r) => {
    saved = r.request().postDataJSON();
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto("/settings/friends");
  const card = page.getByRole("region", { name: "Everyone's invites" });
  await expect(card.getByRole("listitem").filter({ hasText: "pal@example.com" })).toContainText("by Anna");
  await expect(card.getByRole("listitem").filter({ hasText: "old@example.com" })).toContainText("by a former member");
  await card.getByRole("switch", { name: /Everyone can invite/ }).click();
  await expect.poll(() => saved).toEqual({ friendsCanInvite: false });
});

test("invites a friend and can share the link when email is off", async ({ page }) => {
  await autoConfirm(page);
  await signedIn(page);
  let invites: Invite[] = [
    { id: "00000000-0000-4000-8000-000000000001", email: "joined@example.com", createdAt: "2026-12-10T10:00:00.000Z", joinedAt: "2026-12-11T10:00:00.000Z" },
  ];
  await page.route("**/api/invites", async (r) => {
    if (r.request().method() === "POST") {
      const { email } = r.request().postDataJSON() as { email: string };
      const invite = { id: "00000000-0000-4000-8000-000000000002", email, createdAt: "2026-12-18T00:00:00.000Z", joinedAt: null };
      invites = [invite, ...invites];
      await r.fulfill({ status: 201, json: { invite, emailed: false, appUrl: "https://liftlog.lindb.se" } });
    } else await r.fulfill({ json: answer(invites) });
  });
  await page.route("**/api/invites/*", async (r) => {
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
const LIST = answer([invite(1, "joined@example.com", "2026-12-19T10:00:00.000Z")]);

test("invites survive a sleeping API: shown from cache, then retried until the server answers", async ({ page }) => {
  await page.clock.install();
  await signedIn(page);
  let up = true;
  await page.route("**/api/invites", (r) => (up ? r.fulfill({ json: LIST }) : r.abort("connectionreset")));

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

test("the card goes away when invites are turned off", async ({ page }) => {
  await signedIn(page);
  let on = true;
  await page.route("**/api/invites", (r) => r.fulfill({ json: { ...LIST, canInvite: on } }));
  await page.goto("/settings/friends");
  await expect(page.getByRole("region", { name: "Invite friends" })).toBeVisible();
  on = false;
  await page.reload();
  await expect(page.getByRole("switch", { name: /Share with friends/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Invite friends" })).toHaveCount(0);
});
