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

/** How many invites nobody has answered yet a user may have at a time. Admins have no limit. */
export const MAX_PENDING_INVITES = 5;

/** Counts removed invites too, so removing and inviting again can't use up the email quota. */
export const MAX_INVITES_PER_DAY = 10;

/** Your own invites. `canInvite` is false for everyone but admins while an admin has turned invites off. */
export const invitesResponseSchema = z.object({
  invites: z.array(inviteSchema),
  canInvite: z.boolean(),
  /** Null = no limit. */
  maxPending: z.number().int().nullable(),
});
export type InvitesResponse = z.infer<typeof invitesResponseSchema>;

/** Everyone's invites, for admins. */
export const allInvitesResponseSchema = z.object({
  invites: z.array(inviteSchema.extend({ /** Null once that account is deleted. */ invitedBy: z.string().nullable() })),
  friendsCanInvite: z.boolean(),
});
export const inviteSettingsSchema = z.object({ friendsCanInvite: z.boolean() });

/** Deleting an account takes a code sent to its email. */
export const deleteAccountRequestSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
export type AllInvitesResponse = z.infer<typeof allInvitesResponseSchema>;

export const createInviteRequestSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) });

export const createInviteResponseSchema = z.object({
  invite: inviteSchema,
  /** False when no mail service is configured; share the link yourself. */
  emailed: z.boolean(),
  appUrl: z.url(),
});
export type CreateInviteResponse = z.infer<typeof createInviteResponseSchema>;

/** Letters and digits that can't be mistaken for each other (no I, O, 0 or 1). */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** With the dash: "K7QF-M2XD". Long enough to say who it is for on its own, without an email. */
export const INVITE_CODE_LENGTH = 9;
/** "k7qf m2xd" → "K7QF-M2XD", also while it is being typed. */
export const asInviteCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8).replace(/^(.{4})(?=.)/, "$1-");

/** What an invitation link shows before the account exists. */
export const invitationSchema = z.object({ email: z.string(), /** Null once that account is deleted. */ inviterName: z.string().nullable() });
export type Invitation = z.infer<typeof invitationSchema>;
