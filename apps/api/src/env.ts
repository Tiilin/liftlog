import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32),
  /** Public origin the browser sees (the web app; /api is proxied to this service). */
  BETTER_AUTH_URL: z.url(),
  WEB_ORIGIN: z.url(),
  RP_ID: z.string().min(1),
  ALLOWED_EMAILS: z.string().default(""),
  /** Comma-separated admin emails. Admins can invite friends. */
  ADMIN_EMAILS: z.string().default(""),
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().default("Crosscut <onboarding@resend.dev>"),
  PORT: z.coerce.number().default(8787),
  /** Web Push (VAPID) key pair; generate with `npx web-push generate-vapid-keys`. Unset = push off. */
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  /** Contact for push services, mailto: or https:. Defaults to WEB_ORIGIN. */
  VAPID_SUBJECT: z.string().optional(),
  /** Shared secret the hourly GitHub Actions job sends to POST /api/jobs/notify. */
  NOTIFY_JOB_SECRET: z.string().min(32).optional(),
  /** Proxy with an address of its own for requests to Garmin, http://user:password@host:port. Unset = direct. */
  GARMIN_PROXY_URL: z.url({ protocol: /^https?$/ }).optional(),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // Treat empty values (e.g. optional vars left blank on Render) as unset.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ""));
  return envSchema.parse(cleaned);
}
