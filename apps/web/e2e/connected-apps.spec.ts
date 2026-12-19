import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

test("profile lists connected apps and disconnects Claude", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await signedIn(page);
  let apps = [{ clientId: "claude-1", name: "Claude", scopes: ["openid", "liftlog:read", "liftlog:write"], connectedAt: "2026-12-17T22:00:00.000Z" }];
  let deleted: string | null = null;
  await page.route("**/api/connected-apps", (r) => r.fulfill({ json: { apps } }));
  await page.route("**/api/connected-apps/*", async (r) => {
    deleted = decodeURIComponent(new URL(r.request().url()).pathname.split("/").pop()!);
    apps = [];
    await r.fulfill({ json: { ok: true } });
  });

  await page.goto("/settings/account");
  const section = page.getByRole("region", { name: "Connected apps" });
  await expect(section).toContainText("Claude");
  await expect(section).toContainText("Reads your data and edits routines");
  await expect(section).toContainText("/api/mcp");

  await section.getByRole("button", { name: "Disconnect" }).click();
  await expect(section).toContainText("No apps connected.");
  expect(deleted).toBe("claude-1");
});
