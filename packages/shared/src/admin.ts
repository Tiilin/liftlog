import { z } from "zod";
import { avatarHashSchema } from "./avatar";

export const meResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  isAdmin: z.boolean(),
  /** Own profile picture version (see `avatarUrl()`); null = initials. */
  avatarHash: avatarHashSchema.nullable().optional(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

export const inviteSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  createdAt: z.iso.datetime(),
  /** Set once the invited person has created their account. */
  joinedAt: z.iso.datetime().nullable(),
});
export type Invite = z.infer<typeof inviteSchema>;

export const invitesResponseSchema = z.object({ invites: z.array(inviteSchema) });

export const createInviteRequestSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) });

export const createInviteResponseSchema = z.object({
  invite: inviteSchema,
  /** False when no mail service is configured; share the link yourself. */
  emailed: z.boolean(),
  appUrl: z.url(),
});
export type CreateInviteResponse = z.infer<typeof createInviteResponseSchema>;
