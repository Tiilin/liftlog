import { expect, test, type Page } from "@playwright/test";
import { signedIn } from "./helpers";

/** In-memory stand-in for /api/notifications. */
async function notificationsApi(page: Page, publicKey: string | null = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U") {
  const api = {
    prefs: { friends: false, nudges: false, summary: false, timeZone: null as string | null },
    subscriptions: [] as { endpoint: string; timeZone?: string }[],
    deleted: [] as string[],
  };
  await page.route("**/api/notifications/config", (r) => r.fulfill({ json: { publicKey } }));
  await page.route("**/api/notifications/settings", async (r) => {
    if (r.request().method() === "PUT") Object.assign(api.prefs, r.request().postDataJSON());
    await r.fulfill({ json: api.prefs });
  });
  await page.route("**/api/notifications/subscriptions", async (r) => {
    if (r.request().method() === "POST") api.subscriptions.push(r.request().postDataJSON());
    else api.deleted.push(r.request().postDataJSON().endpoint);
    await r.fulfill({ status: r.request().method() === "POST" ? 201 : 200, json: { ok: true } });
  });
  return api;
}

/** Pretend to be the Home Screen app with a browser push service (no real push service in tests). */
async function fakeInstalledPush(page: Page, answer: NotificationPermission = "granted") {
  await page.addInitScript((answer) => {
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    let permission: NotificationPermission = "default";
    Object.defineProperty(Notification, "permission", { get: () => permission, configurable: true });
    Notification.requestPermission = async () => (permission = answer);
    let sub: PushSubscription | null = null;
    const fake = {
      endpoint: "https://web.push.apple.com/test-device",
      toJSON: () => ({ endpoint: "https://web.push.apple.com/test-device", keys: { p256dh: "BKey", auth: "auth" } }),
      unsubscribe: async () => {
        sub = null;
        return true;
      },
    } as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => (sub = fake);
    PushManager.prototype.getSubscription = async () => sub;
  }, answer);
}

test("notifications: enable from Settings, then choose which types to get", async ({ page }) => {
  await fakeInstalledPush(page);
  await signedIn(page);
  const api = await notificationsApi(page);
  await page.goto("/settings");

  await page.getByRole("button", { name: "Enable notifications" }).click();

  // All types turn on the first time; the device is registered with its time zone.
  for (const name of ["Friend requests", "Streak reminders", "Friday summary"]) await expect(page.getByRole("switch", { name })).toBeChecked();
  expect(api.subscriptions).toEqual([{ endpoint: "https://web.push.apple.com/test-device", keys: { p256dh: "BKey", auth: "auth" }, timeZone: expect.any(String) }]);
  expect(api.prefs).toMatchObject({ friends: true, nudges: true, summary: true, timeZone: expect.any(String) });

  await page.getByRole("switch", { name: "Streak reminders" }).click();
  await expect(page.getByRole("switch", { name: "Streak reminders" })).not.toBeChecked();
  await expect.poll(() => api.prefs.nudges).toBe(false);
  expect(api.prefs).toMatchObject({ friends: true, summary: true });

  await page.getByRole("button", { name: "Turn off on this device" }).click();
  await expect(page.getByRole("button", { name: "Enable notifications" })).toBeVisible();
  expect(api.deleted).toEqual(["https://web.push.apple.com/test-device"]);

  // Turning on again keeps the choices made before.
  await page.getByRole("button", { name: "Enable notifications" }).click();
  await expect(page.getByRole("switch", { name: "Streak reminders" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Friend requests" })).toBeChecked();
});

test("notifications: a blocked permission explains where to allow it", async ({ page }) => {
  await fakeInstalledPush(page, "denied");
  await signedIn(page);
  const api = await notificationsApi(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Enable notifications" }).click();
  await expect(page.getByText(/Notifications are blocked/)).toBeVisible();
  expect(api.subscriptions).toEqual([]);
  expect(api.prefs.friends).toBe(false);
});

test("notifications: in Safari (not on the Home Screen) it explains Add to Home Screen", async ({ page }) => {
  await signedIn(page);
  await notificationsApi(page);
  await page.goto("/settings");
  await expect(page.getByText(/add Liftlog to your Home Screen first/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Enable notifications" })).toHaveCount(0);
});
