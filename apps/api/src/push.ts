import { schema } from "@liftlog/db";
import type { NotificationType, PushPayload } from "@liftlog/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import webpush from "web-push";
import type { AnyDb } from "./auth";

const { profiles, pushSubscriptions } = schema;

export interface StoredSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Delivers one message to one subscription. "gone" = the push service says it no longer exists (404/410). */
export interface PushSender {
  send(sub: StoredSubscription, payload: PushPayload): Promise<"ok" | "gone" | "error">;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** mailto: or https: contact for the push services (Apple requires one). */
  subject: string;
}

export function createWebPushSender(vapid: VapidConfig): PushSender {
  return {
    async send(sub, payload) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
          vapidDetails: vapid,
          TTL: 12 * 3600,
          timeout: 10_000,
        });
        return "ok";
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) return "gone";
        console.warn("push failed", status ?? (err as Error).message);
        return "error";
      }
    },
  };
}

const PREF = { friends: profiles.notifyFriends, nudges: profiles.notifyNudges, summary: profiles.notifySummary } as const;

export interface Push {
  /** VAPID public key for the browser, or null when push isn't configured. */
  publicKey: string | null;
  /** Send to every device of the user, if they have this type turned on. Returns devices reached. */
  notify(userId: string, type: NotificationType, payload: PushPayload): Promise<number>;
  /** Send to every device of the user without checking preferences (the caller already did). */
  sendToUser(userId: string, payload: PushPayload): Promise<number>;
}

export function createPush(db: AnyDb, sender: PushSender | null, publicKey: string | null = null): Push {
  async function sendToUser(userId: string, payload: PushPayload): Promise<number> {
    if (!sender) return 0;
    const subs = await db
      .select({ id: pushSubscriptions.id, endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth })
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, userId), isNull(pushSubscriptions.deletedAt)));
    const results = await Promise.all(subs.map((s) => sender.send(s, payload)));
    const gone = subs.filter((_, i) => results[i] === "gone").map((s) => s.id);
    if (gone.length) {
      const now = new Date();
      await db.update(pushSubscriptions).set({ deletedAt: now, updatedAt: now }).where(inArray(pushSubscriptions.id, gone));
    }
    return results.filter((r) => r === "ok").length;
  }

  return {
    publicKey: sender ? publicKey : null,
    sendToUser,
    async notify(userId, type, payload) {
      if (!sender) return 0;
      const [row] = await db.select({ on: PREF[type] }).from(profiles).where(eq(profiles.userId, userId));
      if (!row?.on) return 0;
      return sendToUser(userId, payload);
    },
  };
}

/** Push that never sends (no VAPID keys configured, and the default in tests). */
export const noPush: Push = { publicKey: null, notify: async () => 0, sendToUser: async () => 0 };
