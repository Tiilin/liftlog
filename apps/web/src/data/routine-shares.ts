import { routineSharePreviewSchema, routineShareState, routineSharesResponseSchema, type Routine, type RoutineShare } from "@liftlog/shared";
import { ApiError, createApi, type Fetch, type Method } from "./api";
import type { LiftlogDB } from "./db";
import { getRoutineFull, toDraft, type RoutineDraft, type RoutineFull } from "./routines";

/**
 * Shared routines (issue #81, SPEC: Friends → Shared routines). A friend's routine arrives through
 * sync with the owner's `userId` and is read-only here. Shares themselves are server-owned: stored
 * from sync pulls and API answers, never pushed. Sharing, accepting and ending need a connection.
 */

const isActive = (s: RoutineShare) => routineShareState(s) === "accepted";

/** Remove a friend's routine from this device (rows written by its owner only; own workouts stay). */
async function dropRoutine(db: LiftlogDB, routineId: string, ownerId: string) {
  const res = await db.routineExercises.where("routineId").equals(routineId).filter((r) => r.userId === ownerId).toArray();
  await db.routineExerciseTargets.where("routineExerciseId").anyOf(res.map((r) => r.id)).filter((t) => t.userId === ownerId).delete();
  await db.routineExercises.bulkDelete(res.map((r) => r.id));
  const routine = await db.routines.get(routineId);
  if (routine && routine.userId === ownerId) await db.routines.delete(routineId);
}

const partRoutines = (r: Routine | undefined) => (r?.parts ?? []).flatMap((p) => p.routineId ?? []);

/** The same for what a share brought: the routine, or a session with its routines. What another share of theirs still needs stays. */
async function dropShared(db: LiftlogDB, { routineId, ownerId, friendId }: RoutineShare) {
  const left = (await db.routineShares.where("friendId").equals(friendId).toArray()).filter((s) => isActive(s) && s.ownerId === ownerId).map((s) => s.routineId);
  const needed = new Set([...left, ...(await db.routines.bulkGet(left)).flatMap(partRoutines)]);
  for (const id of [routineId, ...partRoutines(await db.routines.get(routineId))]) if (!needed.has(id)) await dropRoutine(db, id, ownerId);
}

/**
 * Store shares from a pull or an API answer. For shares the user receives that are no longer
 * accepted (ended), the friend's routine is removed from this device. Call inside a transaction
 * that covers the routine tables and `routineShares` (sync's remote transaction does).
 */
export async function applyShares(db: LiftlogDB, shares: RoutineShare[], userId: string | undefined) {
  await db.routineShares.bulkPut(shares);
  if (!userId) return;
  for (const s of shares) {
    if (s.friendId === userId && s.ownerId !== userId && routineShareState(s) === "ended") await dropShared(db, s);
  }
}

/**
 * Shares with someone who is no longer a friend have ended. Usually the server has said so in a pull,
 * but when someone deletes their account the shares themselves are gone and no pull can mention them.
 */
export async function endSharesWithout(db: LiftlogDB, userId: string, friendIds: string[]) {
  await db.transaction("rw", [db.routineShares, db.routines, db.routineExercises, db.routineExerciseTargets], async () => {
    const gone = await db.routineShares
      .filter((s) => routineShareState(s) !== "ended" && !friendIds.includes(s.ownerId === userId ? s.friendId : s.ownerId))
      .toArray();
    const endedAt = new Date().toISOString();
    if (gone.length) await applyShares(db, gone.map((s) => ({ ...s, endedAt })), userId);
  });
}

export interface SharedRoutine {
  full: RoutineFull;
  share: RoutineShare;
}

/** Routines friends share with the user (accepted, open) that have reached this device. */
export async function listSharedRoutines(db: LiftlogDB, userId: string): Promise<SharedRoutine[]> {
  const shares = (await db.routineShares.where("friendId").equals(userId).toArray()).filter(isActive);
  const out: SharedRoutine[] = [];
  for (const share of shares) {
    const full = await getRoutineFull(db, share.routineId);
    if (full && full.routine.userId === share.ownerId) out.push({ full, share });
  }
  return out.sort((a, b) => a.full.routine.name.localeCompare(b.full.routine.name));
}

/** The open share through which the user receives this routine, if it's a friend's. */
export async function incomingShare(db: LiftlogDB, userId: string, routineId: string): Promise<RoutineShare | null> {
  return (await db.routineShares.where("routineId").equals(routineId).filter((s) => s.friendId === userId && isActive(s)).first()) ?? null;
}

/** Who the owner shares a routine with (pending and accepted), by friend. */
export async function sharesOf(db: LiftlogDB, routineId: string, ownerId: string): Promise<RoutineShare[]> {
  return (await db.routineShares.where("routineId").equals(routineId).filter((s) => s.ownerId === ownerId).toArray()).filter((s) => routineShareState(s) !== "ended");
}

/**
 * The routine's name for a workout: the local routine (own, even deleted, or a friend's), else the
 * name kept on a share (a friend's routine whose share has ended), else null.
 */
export async function routineNameFor(db: LiftlogDB, routineId: string | null): Promise<string | null> {
  if (!routineId) return null;
  const routine = await db.routines.get(routineId);
  if (routine) return routine.name;
  return (await db.routineShares.where("routineId").equals(routineId).first())?.routineName ?? null;
}

async function call(db: LiftlogDB, path: string, method: Method, body: unknown, userId: string, fetchFn?: Fetch): Promise<RoutineShare[]> {
  const { shares } = await createApi(fetchFn)
    .send(method, `/api/routine-shares${path}`, body, routineSharesResponseSchema)
    .catch((e: unknown) => {
      throw e instanceof ApiError
        ? new Error(e.status === 403 ? "You can only share routines with friends." : "Couldn't reach the server. Check your connection and try again.")
        : e;
    });
  await db.transaction("rw", [db.routineShares, db.routines, db.routineExercises, db.routineExerciseTargets], () => applyShares(db, shares, userId));
  return shares;
}

export const shareRoutine = (db: LiftlogDB, userId: string, routineId: string, friendIds: string[], fetchFn?: Fetch) =>
  call(db, "", "POST", { routineId, friendIds }, userId, fetchFn);
/** What a friend wants to share, before accepting. Shown only, not stored. */
export const previewShare = (shareId: string, fetchFn?: Fetch) => createApi(fetchFn).get(`/api/routine-shares/${shareId}/preview`, routineSharePreviewSchema);
export const acceptShare = (db: LiftlogDB, userId: string, shareId: string, fetchFn?: Fetch) => call(db, `/${shareId}/accept`, "POST", undefined, userId, fetchFn);
export const declineShare = (db: LiftlogDB, userId: string, shareId: string, fetchFn?: Fetch) => call(db, `/${shareId}/decline`, "POST", undefined, userId, fetchFn);
/** The owner revokes a share, or the friend unsubscribes (the routine leaves this device at once). */
export const endShare = (db: LiftlogDB, userId: string, shareId: string, fetchFn?: Fetch) => call(db, `/${shareId}`, "DELETE", undefined, userId, fetchFn);

/** "Save as my own copy": the friend's routine as a new, independent draft (fresh ids on save). */
export function copyDraft(full: RoutineFull): RoutineDraft {
  const draft = toDraft(full);
  return { ...draft, id: undefined, exercises: draft.exercises.map((e) => ({ ...e, id: undefined })) };
}
