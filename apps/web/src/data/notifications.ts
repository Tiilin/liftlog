import { notificationSettingsSchema, pushConfigSchema, type NotificationSettings } from "@liftlog/shared";
import { platform } from "../device";
import { api } from "./api";

/**
 * Web Push on this device. Preferences live on the account (GET/PUT /api/notifications/settings);
 * each device that enables notifications registers its own push subscription.
 * iOS only allows push for a web app added to the Home Screen (iOS 16.4+); Android Chrome allows it
 * in the browser tab as well. On both, the permission prompt must come from a tap.
 */

export type PushSupport = "supported" | "needs-install" | "unsupported";

export function pushSupport(nav: Navigator = navigator, win: Window = window): PushSupport {
  const ios = platform(nav.userAgent) === "ios";
  const standalone = (nav as Navigator & { standalone?: boolean }).standalone === true || win.matchMedia?.("(display-mode: standalone)").matches;
  if (ios && !standalone) return "needs-install";
  if (!("serviceWorker" in nav) || !("PushManager" in win) || !("Notification" in win)) return "unsupported";
  return "supported";
}

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const fetchPushConfig = async (): Promise<string | null> => (await api.get("/api/notifications/config", pushConfigSchema)).publicKey;
export const fetchNotificationSettings = (): Promise<NotificationSettings> => api.get("/api/notifications/settings", notificationSettingsSchema);
export const saveNotificationSettings = (patch: Partial<NotificationSettings>): Promise<NotificationSettings> =>
  api.send("PUT", "/api/notifications/settings", patch, notificationSettingsSchema);

async function registration(): Promise<ServiceWorkerRegistration> {
  // The service worker can take a moment on first launch; don't hang forever if it never comes.
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Service worker not ready")), 10_000)),
  ]);
}

/** This device's current subscription, if notifications are on here. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== "supported" || Notification.permission !== "granted") return null;
  return (await registration()).pushManager.getSubscription();
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/**
 * Ask for permission (call straight from a tap), subscribe and register the device.
 * Returns the permission when it wasn't granted.
 */
export async function enablePush(publicKey: string): Promise<"granted" | NotificationPermission> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission;
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  await api.send("POST", "/api/notifications/subscriptions", { ...sub.toJSON(), timeZone: deviceTimeZone() });
  return "granted";
}

/** Stop notifications on this device (other devices keep theirs). */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await api.send("DELETE", "/api/notifications/subscriptions", { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe();
}
