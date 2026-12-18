import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createSocialApi, createSyncStore, signedIn } from "./helpers";

// Once the service worker controls the page (after the reload), it fetches /api/avatars/ itself
// (runtime cache), and page.route() doesn't see service-worker requests. Block it here so the
// mocked responses are always used.
test.use({ serviceWorkers: "block" });

const PHOTO = readFileSync(new URL("./fixtures/photo.jpg", import.meta.url));

test("set a profile picture from the photo library, then remove it", async ({ page }) => {
  await signedIn(page);
  const uploads: { type: string | null; bytes: Buffer }[] = [];
  let stored: Buffer | null = null;
  await page.route("**/api/me/avatar", async (r) => {
    if (r.request().method() === "PUT") {
      const bytes = r.request().postDataBuffer()!;
      uploads.push({ type: r.request().headers()["content-type"] ?? null, bytes });
      stored = bytes;
      await r.fulfill({ json: { avatarHash: "0123456789abcdef" } });
    } else {
      stored = null;
      await r.fulfill({ status: 204 });
    }
  });
  await page.route("**/api/me", (r) =>
    r.fulfill({ json: { id: "u1", email: "tim@example.com", name: "Tim", isAdmin: false, avatarHash: stored ? "0123456789abcdef" : null } }),
  );
  await page.route("**/api/avatars/u1/0123456789abcdef", (r) =>
    stored ? r.fulfill({ body: stored, headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" } }) : r.fulfill({ status: 404 }),
  );

  await page.goto("/profile");
  const overview = page.getByRole("region", { name: "Overview" });
  await expect(overview.locator("img")).toHaveCount(0);
  await page.getByRole("button", { name: "Change profile picture" }).click();
  const sheet = page.getByRole("dialog", { name: "Profile picture" });
  await expect(sheet.getByRole("button", { name: "Remove picture" })).toHaveCount(0);
  await sheet.getByLabel("Choose photo").setInputFiles({ name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: PHOTO });

  await expect(sheet).toHaveCount(0);
  await expect(overview.locator('img[src="/api/avatars/u1/0123456789abcdef"]')).toBeVisible();
  // Resized on the phone: a small WebP (or JPEG), never the original photo.
  expect(uploads).toHaveLength(1);
  expect(["image/webp", "image/jpeg"]).toContain(uploads[0]!.type);
  expect(uploads[0]!.bytes.length).toBeLessThan(50 * 1024);
  expect(uploads[0]!.bytes.equals(PHOTO)).toBe(false);
  const size = await overview.locator("img").evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  expect(size).toEqual([256, 256]);

  // Kept after a reload (the account has it), then removed: back to the initial.
  await page.reload();
  await expect(overview.locator("img")).toBeVisible();
  await page.getByRole("button", { name: "Change profile picture" }).click();
  await sheet.getByRole("button", { name: "Remove picture" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(overview.locator("img")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Change profile picture" })).toContainText("T");
});

test("friends' pictures show on the Friends page and their profile", async ({ page }) => {
  const social = createSocialApi();
  await signedIn(page, createSyncStore(), social);
  const friend = { userId: "u2", name: "Anna", summary: null, updatedAt: null, givenHighFives: [], avatarHash: "fedcba9876543210" };
  await page.route("**/api/friends", (r) => r.fulfill({ json: { friends: [friend], incoming: [], outgoing: [], highFives: [] } }));
  await page.route("**/api/avatars/u2/fedcba9876543210", (r) => r.fulfill({ body: PHOTO, headers: { "content-type": "image/jpeg" } }));

  await page.goto("/friends");
  const row = page.getByRole("button", { name: /Anna/ });
  await expect(row.locator('img[src="/api/avatars/u2/fedcba9876543210"]')).toBeVisible();
  await row.click();
  await expect(page.locator('main img[src="/api/avatars/u2/fedcba9876543210"]')).toBeVisible();
});
