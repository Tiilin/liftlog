import { z } from "zod";
import { exerciseSchema } from "./exercise";
import { routineExerciseSchema, routineExerciseTargetSchema, routineSchema } from "./routine";

/**
 * A routine shared with a friend (issue #81). The friend subscribes to the owner's routine:
 * once accepted, its rows reach the friend through sync, read-only, and follow the owner's edits.
 * Listed in sync pulls (both sides) and, while pending, in the friend's GET /api/friends.
 */
export const routineShareSchema = z.object({
  id: z.uuid(),
  routineId: z.uuid(),
  /** Current routine name (kept after the share ends, so old workouts can still show it). */
  routineName: z.string(),
  ownerId: z.string(),
  ownerName: z.string(),
  friendId: z.string(),
  friendName: z.string(),
  createdAt: z.iso.datetime(),
  /** Null while the invite is pending. */
  acceptedAt: z.iso.datetime().nullable(),
  /** Declined, revoked, unsubscribed, or the friendship ended. */
  endedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});
export type RoutineShare = z.infer<typeof routineShareSchema>;

/** Pending, accepted or ended. */
export type RoutineShareState = "pending" | "accepted" | "ended";
export const routineShareState = (s: Pick<RoutineShare, "acceptedAt" | "endedAt">): RoutineShareState =>
  s.endedAt ? "ended" : s.acceptedAt ? "accepted" : "pending";

export const shareRoutineRequestSchema = z.object({
  routineId: z.uuid(),
  friendIds: z.array(z.string().min(1).max(200)).min(1).max(50),
});
export type ShareRoutineRequest = z.infer<typeof shareRoutineRequestSchema>;

export const routineSharesResponseSchema = z.object({ shares: z.array(routineShareSchema) });
export type RoutineSharesResponse = z.infer<typeof routineSharesResponseSchema>;

/** GET /api/routine-shares/:id/preview: what a pending share holds, for the friend to look through before answering. */
export const routineSharePreviewSchema = z.object({
  routine: routineSchema,
  /** The routines a session is made of; their exercises are in the lists below. Missing from older servers. */
  linked: z.array(routineSchema).optional(),
  routineExercises: z.array(routineExerciseSchema),
  routineExerciseTargets: z.array(routineExerciseTargetSchema),
  /** The owner's own exercises in the routine; library exercises are already on the device. */
  exercises: z.array(exerciseSchema),
});
export type RoutineSharePreview = z.infer<typeof routineSharePreviewSchema>;
