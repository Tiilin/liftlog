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
  MAIL_FROM: z.string().default("Liftlog <onboarding@resend.dev>"),
  PORT: z.coerce.number().default(8787),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // Treat empty values (e.g. optional vars left blank on Render) as unset.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ""));
  return envSchema.parse(cleaned);
}
