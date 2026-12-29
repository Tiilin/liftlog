import { z } from "zod";

/** Somewhere the user is signed in. */
export const signedInDeviceSchema = z.object({
  id: z.string(),
  userAgent: z.string().nullable(),
  signedInAt: z.iso.datetime(),
  /** To the day: the server notes it at most once a day. */
  lastActiveAt: z.iso.datetime(),
  /** The device asking. */
  current: z.boolean(),
});
export type SignedInDevice = z.infer<typeof signedInDeviceSchema>;
export const signedInDevicesResponseSchema = z.object({ devices: z.array(signedInDeviceSchema) });

const newEmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

/** Changing the email address: a code to the old one (or a passkey), then a code to the new one. */
export const startEmailChangeRequestSchema = z.object({ newEmail: newEmailSchema });
export const confirmEmailChangeRequestSchema = z.object({ newEmail: newEmailSchema, code: z.string().regex(/^\d{6}$/) });
/** `response` is WebAuthn's own, checked by Better Auth. */
export const confirmPasskeyRequestSchema = z.object({ newEmail: newEmailSchema, response: z.record(z.string(), z.unknown()) });
