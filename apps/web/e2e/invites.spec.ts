import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

test("non-admins don't see invites", async ({ page }) => {
  await signedIn(page);
  await page.goto("/settings");
  await expect(page.getByRole("region", { name: "Connected apps" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Invite friends" })).toHaveCount(0);
});

test("admin invites a friend and can share the link when email is off", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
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

  await page.goto("/settings");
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
