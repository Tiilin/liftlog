import type { PlaceRow, Workout } from "@liftlog/shared";
import type { LiftlogDB } from "./db";

/**
 * Where the user trains and what is there: home, one or more gyms. Programs pick exercises from it,
 * and suggested weights are weights that can be loaded there.
 */
export type Place = Omit<PlaceRow, "userId" | "createdAt" | "updatedAt" | "deletedAt">;

/** The user's places in the order they were added. */
export async function listPlaces(db: LiftlogDB, userId: string): Promise<PlaceRow[]> {
  const rows = await db.places.where("userId").equals(userId).filter((p) => !p.deletedAt).toArray();
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Where a routine is done, when that is known. Null for a friend's routine: their place isn't the user's. */
export async function placeOfRoutine(db: LiftlogDB, userId: string, routineId: string | null): Promise<Place | null> {
  const placeId = routineId ? (await db.routines.get(routineId))?.placeId : null;
  const place = placeId ? await db.places.get(placeId) : undefined;
  return place && place.userId === userId && !place.deletedAt ? place : null;
}

/** Finds where any workout was done: the place picked for it, else its routine's (workouts from before places could be picked). */
export async function placeFinder(db: LiftlogDB, userId: string): Promise<(w: Pick<Workout, "placeId" | "routineId">) => Place | null> {
  const places = new Map((await listPlaces(db, userId)).map((p) => [p.id, p]));
  const routines = new Map((await db.routines.where("userId").equals(userId).toArray()).map((r) => [r.id, r.placeId]));
  return (w) => places.get((w.placeId === undefined ? routines.get(w.routineId ?? "") : w.placeId) ?? "") ?? null;
}

/** Where a new workout probably is: the routine's place, else where that routine (or, without one, any workout) was done last. */
export async function usualPlace(db: LiftlogDB, userId: string, routineId: string | null): Promise<string | null> {
  const own = await placeOfRoutine(db, userId, routineId);
  if (own) return own.id;
  const find = await placeFinder(db, userId);
  const earlier = await db.workouts.where("userId").equals(userId).filter((w) => !w.deletedAt && w.placeId !== undefined && (!routineId || w.routineId === routineId)).toArray();
  const last = earlier.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  return last ? (find(last)?.id ?? null) : null;
}

/** Null when it shouldn't say where. */
export async function setWorkoutPlace(db: LiftlogDB, workoutId: string, placeId: string | null, now = new Date()) {
  await db.workouts.update(workoutId, { placeId, updatedAt: now.toISOString() });
}
