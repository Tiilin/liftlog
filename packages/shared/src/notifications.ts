import { z } from "zod";

/** Push notification types a user can turn on or off (Settings → Notifications). */
export const NOTIFICATION_TYPES = ["friends", "nudges", "summary"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** IANA time zone, e.g. "Europe/Stockholm". */
export const timeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone");

/** Per-account preferences. All off until the user enables notifications. */
export const notificationSettingsSchema = z.object({
  friends: z.boolean(),
  nudges: z.boolean(),
  summary: z.boolean(),
  timeZone: timeZoneSchema.nullable(),
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const notificationSettingsUpdateSchema = notificationSettingsSchema.partial();

/** What the browser's PushSubscription.toJSON() gives, plus the device's time zone. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.url().max(1000).refine((u) => u.startsWith("https://"), "Must be https"),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  timeZone: timeZoneSchema.optional(),
});
export type PushSubscriptionBody = z.infer<typeof pushSubscriptionSchema>;

export const unsubscribeSchema = z.object({ endpoint: z.string().min(1).max(1000) });

/** Null public key = push isn't configured on the server (no VAPID keys). */
export const pushConfigSchema = z.object({ publicKey: z.string().nullable() });

/** The JSON payload of a push message, read by the service worker. */
export const pushPayloadSchema = z.object({
  title: z.string(),
  body: z.string(),
  /** Path in the app to open on tap. */
  url: z.string().startsWith("/"),
  /** Same tag replaces an earlier notification instead of stacking. */
  tag: z.string().optional(),
});
export type PushPayload = z.infer<typeof pushPayloadSchema>;
