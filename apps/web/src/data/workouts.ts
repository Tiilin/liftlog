import { isTaggedFriend, isWorkingSet, newSetRow, newWorkoutExerciseRow, newWorkoutRow, partnerSetColumns, setAsPartner, setVolume, toggleSupersetLink, workoutPartners, type PartnerNumbers, type PartnerValues, type SetType, type Workout, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { usualPlace } from "./place-rows";

/**
 * Local workout operations. Everything is written to IndexedDB first; the sync
 * layer (SPEC step 6) pushes rows with updatedAt newer than the last push.
 * Deletes are soft (deletedAt) so they can be synced.
 */

type Clock = () => Date;
const iso = (clock: Clock) => clock().toISOString();
const uuid = () => crypto.randomUUID();

const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;

export async function getActiveWorkout(db: LiftlogDB, userId: string): Promise<Workout | null> {
  const rows = await db.workouts.where("userId").equals(userId).filter((w) => alive(w) && w.finishedAt === null).toArray();
  rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return rows[0] ?? null;
}

export async function startWorkout(db: LiftlogDB, userId: string, clock: Clock = () => new Date()): Promise<Workout> {
  const existing = await getActiveWorkout(db, userId);
  if (existing) return existing;
  const now = iso(clock);
  const workout = { ...newWorkoutRow({ userId, now, newId: uuid }, { startedAt: now }), placeId: await usualPlace(db, userId, null) };
  await db.workouts.add(workout);
  return workout;
}

export async function listWorkoutExercises(db: LiftlogDB, workoutId: string): Promise<WorkoutExercise[]> {
  const rows = await db.workoutExercises.where("workoutId").equals(workoutId).filter(alive).toArray();
  return rows.sort((a, b) => a.position - b.position);
}

export async function listSets(db: LiftlogDB, workoutExerciseId: string): Promise<WorkoutSet[]> {
  const rows = await db.workoutSets.where("workoutExerciseId").equals(workoutExerciseId).filter(alive).toArray();
  return rows.sort((a, b) => a.position - b.position);
}

function newSet(userId: string, workoutExerciseId: string, position: number, now: string, from?: Partial<WorkoutSet>): WorkoutSet {
  return newSetRow({ userId, now, newId: uuid }, workoutExerciseId, position, { setType: from?.setType });
}

/**
 * Add exercises to a workout. Each gets as many empty sets as it had last time
 * (min 1), keeping set types, so the "previous" column lines up.
 */
export async function addExercises(
  db: LiftlogDB,
  workout: Workout,
  exerciseIds: string[],
  clock: Clock = () => new Date(),
  partId: string | null = null,
): Promise<void> {
  const now = iso(clock);
  await db.transaction("rw", db.workouts, db.workoutExercises, db.workoutSets, async () => {
    const current = await listWorkoutExercises(db, workout.id);
    let position = current.length ? Math.max(...current.map((c) => c.position)) + 1 : 0;
    for (const exerciseId of exerciseIds) {
      const we = newWorkoutExerciseRow({ userId: workout.userId, now, newId: uuid }, { workoutId: workout.id, exerciseId, position: position++, partId });
      await db.workoutExercises.add(we);
      const previous = await getPreviousSets(db, workout.userId, exerciseId, workout.id);
      const template = previous.length ? previous : [undefined];
      await db.workoutSets.bulkAdd(template.map((p, i) => newSet(workout.userId, we.id, i, now, p)));
    }
    await touchWorkout(db, workout.id, now);
  });
}

export async function addSet(db: LiftlogDB, workoutExercise: WorkoutExercise, clock: Clock = () => new Date()) {
  const now = iso(clock);
  const sets = await listSets(db, workoutExercise.id);
  const position = sets.length ? Math.max(...sets.map((s) => s.position)) + 1 : 0;
  await db.workoutSets.add(newSet(workoutExercise.userId, workoutExercise.id, position, now));
}

export type SetPatch = Partial<Pick<WorkoutSet, "setType" | "weightKg" | "reps" | "durationSeconds" | "distanceM" | "rpe" | "completedAt">>;

export async function updateSet(db: LiftlogDB, setId: string, patch: SetPatch, clock: Clock = () => new Date()) {
  await db.workoutSets.update(setId, { ...patch, updatedAt: iso(clock) });
}

type PartnerPatch = Partial<PartnerNumbers>;

/** The columns for a set after changing some friends' numbers, by user id. The others keep theirs. */
async function partnerPatch(db: LiftlogDB, set: WorkoutSet, changes: ReadonlyMap<string, PartnerPatch>) {
  const we = await db.workoutExercises.get(set.workoutExerciseId);
  const workout = we && (await db.workouts.get(we.workoutId));
  if (!workout) return {};
  return partnerSetColumns(new Map(workoutPartners(workout).filter(isTaggedFriend).map(({ userId }) => {
    const { partnerWeightKg, partnerReps } = setAsPartner(set, userId);
    return [userId, { partnerWeightKg, partnerReps, ...changes.get(userId) }];
  })));
}

/** Change a tagged friend's weight or reps on a set (issue #111). */
export async function updatePartnerSet(db: LiftlogDB, setId: string, friendId: string, patch: PartnerPatch, clock: Clock = () => new Date()) {
  await db.transaction("rw", db.workouts, db.workoutExercises, db.workoutSets, async () => {
    const set = await db.workoutSets.get(setId);
    if (set) await db.workoutSets.update(setId, { ...(await partnerPatch(db, set, new Map([[friendId, patch]]))), updatedAt: iso(clock) });
  });
}

/**
 * Toggle a set's completion. When completing a set with empty fields, take the
 * values from the matching previous set (Hevy behaviour: tap ✓ to repeat last time).
 * `partners` is given when the user logs friends' sets too (issue #111): what their empty fields
 * stand for, by user id.
 */
export async function toggleSetComplete(
  db: LiftlogDB,
  set: WorkoutSet,
  previous: WorkoutSet | undefined,
  clock: Clock = () => new Date(),
  partners?: ReadonlyMap<string, PartnerValues>,
) {
  // Re-read: an input may have just committed a value on blur.
  set = (await db.workoutSets.get(set.id)) ?? set;
  if (set.completedAt) {
    await updateSet(db, set.id, { completedAt: null }, clock);
    return;
  }
  const fill = <K extends keyof SetPatch>(k: K): SetPatch[K] => (set[k] ?? previous?.[k] ?? null) as SetPatch[K];
  const weightKg = fill("weightKg") ?? null;
  const reps = fill("reps") ?? null;
  const theirs = partners?.size ? await completedForPartners(db, set, partners, { weightKg, reps }) : {};
  await updateSet(
    db,
    set.id,
    {
      weightKg,
      reps,
      durationSeconds: fill("durationSeconds"),
      distanceM: fill("distanceM"),
      ...theirs,
      completedAt: iso(clock),
    },
    clock,
  );
}

/** Friends' numbers when the set is ticked: what was entered, else what their empty fields stood for. */
async function completedForPartners(db: LiftlogDB, set: WorkoutSet, partners: ReadonlyMap<string, PartnerValues>, own: { weightKg: number | null; reps: number | null }) {
  return partnerPatch(db, set, new Map([...partners].map(([userId, p]) => {
    const entered = setAsPartner(set, userId);
    const fill = p.same ? { partnerWeightKg: own.weightKg, partnerReps: own.reps } : p;
    return [userId, { partnerWeightKg: entered.partnerWeightKg ?? fill.partnerWeightKg, partnerReps: entered.partnerReps ?? fill.partnerReps }];
  })));
}

export async function deleteSet(db: LiftlogDB, setId: string, clock: Clock = () => new Date()) {
  const now = iso(clock);
  await db.workoutSets.update(setId, { deletedAt: now, updatedAt: now });
}

/** Undo `deleteSet`. */
export async function restoreSet(db: LiftlogDB, setId: string, clock: Clock = () => new Date()) {
  await db.workoutSets.update(setId, { deletedAt: null, updatedAt: iso(clock) });
}

export async function removeExercise(db: LiftlogDB, workoutExerciseId: string, clock: Clock = () => new Date()) {
  const now = iso(clock);
  await db.transaction("rw", db.workoutExercises, db.workoutSets, async () => {
    await db.workoutExercises.update(workoutExerciseId, { deletedAt: now, updatedAt: now });
    const sets = await listSets(db, workoutExerciseId);
    await Promise.all(sets.map((s) => db.workoutSets.update(s.id, { deletedAt: now, updatedAt: now })));
  });
}

export async function updateExerciseNotes(db: LiftlogDB, workoutExerciseId: string, notes: string, clock: Clock = () => new Date()) {
  await db.workoutExercises.update(workoutExerciseId, { notes: notes.trim() || null, updatedAt: iso(clock) });
}

/** Link (or unlink) a workout exercise with the next one in a superset. */
export async function toggleWorkoutSuperset(db: LiftlogDB, workoutExerciseId: string, clock: Clock = () => new Date()) {
  const now = iso(clock);
  await db.transaction("rw", db.workoutExercises, async () => {
    const we = await db.workoutExercises.get(workoutExerciseId);
    if (!we) return;
    const all = await listWorkoutExercises(db, we.workoutId);
    const i = all.findIndex((x) => x.id === workoutExerciseId);
    const next = toggleSupersetLink(all.map((x) => x.supersetGroup), i);
    for (const [k, x] of all.entries()) {
      if ((x.supersetGroup ?? null) !== next[k]) await db.workoutExercises.update(x.id, { supersetGroup: next[k] ?? null, updatedAt: now });
    }
  });
}

/** Count sets that are not completed, to warn before finishing. */
export async function countIncompleteSets(db: LiftlogDB, workoutId: string): Promise<number> {
  // Of a session only the sets in strength parts that were done or begun: the others are left as whole parts.
  const parts = (await db.workouts.get(workoutId))?.session?.parts;
  const rows = await Promise.all((await listWorkoutExercises(db, workoutId)).map(async (we) => ({ partId: we.partId, sets: await listSets(db, we.id) })));
  const begun = new Set(rows.filter((r) => r.sets.some((s) => s.completedAt)).map((r) => r.partId));
  return rows.reduce((n, { partId, sets }) => {
    const part = partId && parts?.find((p) => p.id === partId);
    if (part && (part.circuit || part.yoga || part.state === "skipped" || (!part.state && !begun.has(partId)))) return n;
    return n + sets.filter((s) => !s.completedAt).length;
  }, 0);
}

/**
 * Finish a workout: drop incomplete sets, drop exercises left without sets,
 * and stamp finishedAt. Returns false (and discards) if nothing was logged.
 */
export async function finishWorkout(db: LiftlogDB, workoutId: string, clock: Clock = () => new Date()): Promise<boolean> {
  const now = iso(clock);
  return db.transaction("rw", db.workouts, db.workoutExercises, db.workoutSets, async () => {
    let completed = 0;
    for (const we of await listWorkoutExercises(db, workoutId)) {
      const sets = await listSets(db, we.id);
      const done = sets.filter((s) => s.completedAt);
      completed += done.length;
      for (const s of sets.filter((s) => !s.completedAt)) {
        await db.workoutSets.update(s.id, { deletedAt: now, updatedAt: now });
      }
      if (!done.length) await db.workoutExercises.update(we.id, { deletedAt: now, updatedAt: now });
    }
    // A warm-up or a WOD has no sets.
    const partDone = !!(await db.workouts.get(workoutId))?.session?.parts.some((p) => p.state === "done");
    if (completed === 0 && !partDone) {
      await db.workouts.update(workoutId, { deletedAt: now, updatedAt: now });
      return false;
    }
    await db.workouts.update(workoutId, { finishedAt: now, updatedAt: now });
    return true;
  });
}

export async function discardWorkout(db: LiftlogDB, workoutId: string, clock: Clock = () => new Date()) {
  const now = iso(clock);
  await db.transaction("rw", db.workouts, db.workoutExercises, db.workoutSets, async () => {
    for (const we of await listWorkoutExercises(db, workoutId)) await removeExercise(db, we.id, clock);
    await db.workouts.update(workoutId, { deletedAt: now, updatedAt: now });
  });
}

async function touchWorkout(db: LiftlogDB, workoutId: string, now: string) {
  await db.workouts.update(workoutId, { updatedAt: now });
}

/** The part of the session an exercise belongs to. */
export const partOf = (workout: Pick<Workout, "session">, we: Pick<WorkoutExercise, "partId">) => workout.session?.parts.find((p) => p.id === we.partId);
/** Sets of a circuit are light and quick, so they never say what to lift in a strength part, nor the other way round. */
export const inCircuit = (workout: Pick<Workout, "session">, we: Pick<WorkoutExercise, "partId">): boolean => ((p) => !!(p?.circuit ?? p?.yoga))(partOf(workout, we));

/**
 * Sets from the most recent finished workout containing this exercise
 * (completed sets only, in order). `circuit`: from the last circuit it was in, else those don't count.
 */
export async function getPreviousSets(
  db: LiftlogDB,
  userId: string,
  exerciseId: string,
  excludeWorkoutId?: string,
  circuit = false,
): Promise<WorkoutSet[]> {
  const wes = await db.workoutExercises
    .where("exerciseId")
    .equals(exerciseId)
    .filter((we) => alive(we) && we.userId === userId && we.workoutId !== excludeWorkoutId)
    .toArray();
  if (!wes.length) return [];

  const workouts = await db.workouts.bulkGet([...new Set(wes.map((w) => w.workoutId))]);
  const finished = new Map(
    workouts.filter((w): w is Workout => !!w && alive(w) && w.finishedAt !== null).map((w) => [w.id, w]),
  );
  const candidates = wes
    .filter((we) => finished.has(we.workoutId) && inCircuit(finished.get(we.workoutId)!, we) === circuit)
    .sort((a, b) => finished.get(b.workoutId)!.startedAt.localeCompare(finished.get(a.workoutId)!.startedAt) || b.position - a.position);
  const latest = candidates[0];
  if (!latest) return [];
  return (await listSets(db, latest.id)).filter((s) => s.completedAt);
}

export interface WorkoutSummary {
  workout: Workout;
  exerciseCount: number;
  setCount: number;
  volumeKg: number;
}

export async function recentWorkouts(db: LiftlogDB, userId: string, limit = 10): Promise<WorkoutSummary[]> {
  const workouts = (await db.workouts.where("userId").equals(userId).filter((w) => alive(w) && w.finishedAt !== null).toArray())
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, limit);
  const out: WorkoutSummary[] = [];
  for (const workout of workouts) out.push(await summarizeWorkout(db, workout));
  return out;
}

/** Exercise and set counts and volume of one workout, for a workout card. */
export async function summarizeWorkout(db: LiftlogDB, workout: Workout): Promise<WorkoutSummary> {
  const wes = await listWorkoutExercises(db, workout.id);
  let setCount = 0;
  let volumeKg = 0;
  for (const we of wes) {
    for (const s of await listSets(db, we.id)) {
      setCount += 1;
      if (isWorkingSet(s)) volumeKg += setVolume(s) ?? 0;
    }
  }
  return { workout, exerciseCount: wes.length, setCount, volumeKg };
}

/** Exercises from the most recent finished workouts, newest first, without duplicates. */
export async function recentExerciseIds(db: LiftlogDB, userId: string, limit = 10): Promise<string[]> {
  const workouts = (await db.workouts.where("userId").equals(userId).filter((w) => alive(w) && w.finishedAt !== null).toArray())
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const ids: string[] = [];
  for (const w of workouts) {
    for (const we of await listWorkoutExercises(db, w.id)) {
      if (!ids.includes(we.exerciseId)) ids.push(we.exerciseId);
      if (ids.length >= limit) return ids;
    }
  }
  return ids;
}

export const SET_TYPE_LABEL: Record<SetType, string> = {
  normal: "Normal",
  warmup: "Warm-up",
  dropset: "Drop set",
  failure: "Failure",
};
