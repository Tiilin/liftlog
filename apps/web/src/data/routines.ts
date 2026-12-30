import {
  buildRoutineRows,
  normalizeSupersets,
  existingRoutine,
  expandTarget,
  newSetRow,
  newWorkoutExerciseRow,
  newWorkoutRow,
  suggestLight,
  suggestVariant,
  type Alternation,
  type Routine,
  type RoutineExercise,
  type RoutineExerciseTarget,
  type SessionPart,
  type SetType,
  type TargetSet,
  type Variant,
  type WeekParity,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from "@liftlog/shared";
import { usualPlace } from "./place-rows";
import type { LiftlogDB } from "./db";
import { getActiveWorkout, getPreviousSets, listSets, listWorkoutExercises, partOf } from "./workouts";

type Clock = () => Date;
const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;
const uuid = () => crypto.randomUUID();

export interface TargetDraft {
  sets: number | null;
  reps: number | null;
  weightKg: number | null;
  durationSeconds?: number | null;
  distanceM?: number | null;
  /** The plan set by set; without it every set has the values above. */
  list?: TargetSet[] | null;
}

export interface RoutineDraft {
  id?: string;
  name: string;
  notes: string;
  variantsEnabled: boolean;
  alternation: Alternation;
  heavyWeekParity: WeekParity;
  /** Where it is trained. Undefined keeps the saved place. */
  placeId?: string | null;
  /** For a session made of several parts (issue #217). */
  parts?: SessionPart[] | null;
  type?: Routine["type"];
  /** lightAuto: editor-only flag – light targets follow heavy until edited by hand. */
  exercises: {
    id?: string;
    exerciseId: string;
    notes: string;
    /** Consecutive exercises with the same number form a superset. */
    supersetGroup: number | null;
    /** Variant scope: null/undefined = both heavy and light days, otherwise only that variant. */
    variant?: Variant | null;
    partId?: string | null;
    /** Rest between sets; null = the exercise's own rest (or the default). Undefined keeps the saved value. */
    restSeconds?: number | null;
    heavy: TargetDraft;
    light: TargetDraft;
    lightAuto?: boolean;
  }[];
}

export interface RoutineFull {
  routine: Routine;
  exercises: { re: RoutineExercise; targets: Partial<Record<Variant, RoutineExerciseTarget>> }[];
}

export async function listRoutines(db: LiftlogDB, userId: string): Promise<RoutineFull[]> {
  const routines = (await db.routines.where("userId").equals(userId).filter(alive).toArray()).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return Promise.all(routines.map((r) => getRoutineFull(db, r.id) as Promise<RoutineFull>));
}

export async function getRoutineFull(db: LiftlogDB, routineId: string): Promise<RoutineFull | null> {
  const routine = await db.routines.get(routineId);
  if (!routine || !alive(routine)) return null;
  const res = (await db.routineExercises.where("routineId").equals(routineId).filter(alive).toArray()).sort(
    (a, b) => a.position - b.position,
  );
  const exercises = await Promise.all(
    res.map(async (re) => {
      const ts = await db.routineExerciseTargets.where("routineExerciseId").equals(re.id).filter(alive).toArray();
      return { re, targets: Object.fromEntries(ts.map((t) => [t.variant, t])) as RoutineFull["exercises"][number]["targets"] };
    }),
  );
  return { routine, exercises };
}

/** A routine from loose rows that aren't in Dexie (a friend's routine that hasn't been accepted). */
export function toRoutineFull(routine: Routine, routineExercises: RoutineExercise[], targets: RoutineExerciseTarget[]): RoutineFull {
  const exercises = [...routineExercises].sort((a, b) => a.position - b.position);
  return {
    routine,
    exercises: exercises.map((re) => ({ re, targets: Object.fromEntries(targets.filter((t) => t.routineExerciseId === re.id).map((t) => [t.variant, t])) })),
  };
}

/**
 * The routine's exercises for one session: "both" exercises plus those scoped to `variant`,
 * in routine order. Routines without variants use every exercise. A superset is only kept
 * when at least two of its exercises are in the session (groups are renumbered).
 */
export function exercisesForVariant(full: RoutineFull, variant: Variant): RoutineFull["exercises"] {
  const picked = full.routine.variantsEnabled ? full.exercises.filter((e) => (e.re.variant ?? null) === null || e.re.variant === variant) : full.exercises;
  const groups = normalizeSupersets(picked.map((e) => e.re.supersetGroup));
  return picked.map((e, i) => ((e.re.supersetGroup ?? null) === groups[i] ? e : { ...e, re: { ...e.re, supersetGroup: groups[i] ?? null } }));
}

export function toDraft(full: RoutineFull): RoutineDraft {
  const t = (x: RoutineExerciseTarget | undefined): TargetDraft => ({
    sets: x?.targetSets ?? null,
    reps: x?.targetReps ?? null,
    weightKg: x?.targetWeightKg ?? null,
    durationSeconds: x?.targetDurationSeconds ?? null,
    distanceM: x?.targetDistanceM ?? null,
    list: x?.sets ?? null,
  });
  return {
    id: full.routine.id,
    name: full.routine.name,
    notes: full.routine.notes ?? "",
    variantsEnabled: full.routine.variantsEnabled,
    alternation: full.routine.alternation,
    heavyWeekParity: full.routine.heavyWeekParity,
    parts: full.routine.parts ?? null,
    type: full.routine.type ?? null,
    exercises: full.exercises.map((e) => ({
      id: e.re.id,
      exerciseId: e.re.exerciseId,
      notes: e.re.notes ?? "",
      supersetGroup: e.re.supersetGroup ?? null,
      variant: e.re.variant ?? null,
      partId: e.re.partId ?? null,
      restSeconds: e.re.restSeconds ?? null,
      heavy: t(e.targets.heavy),
      light: t(e.targets.light),
    })),
  };
}

/** Create or replace a routine from an editor draft (rows built by `buildRoutineRows`). Removed rows are soft-deleted. */
export async function saveRoutine(db: LiftlogDB, userId: string, draft: RoutineDraft, clock: Clock = () => new Date()): Promise<string> {
  const now = clock().toISOString();
  const routineId = draft.id ?? uuid();
  await db.transaction("rw", db.routines, db.routineExercises, db.routineExerciseTargets, async () => {
    const stored = await db.routineExercises.where("routineId").equals(routineId).toArray();
    const storedTargets = await db.routineExerciseTargets.where("routineExerciseId").anyOf(stored.map((re) => re.id)).toArray();
    const rows = buildRoutineRows(routineId, draft, { userId, now, newId: uuid }, existingRoutine(await db.routines.get(routineId), stored, storedTargets));

    await db.routines.put(rows.routine);
    await db.routineExercises.bulkPut(rows.routineExercises);
    await db.routineExerciseTargets.bulkPut(rows.targets);
    const removed = { deletedAt: now, updatedAt: now };
    for (const id of rows.obsoleteTargetIds) await db.routineExerciseTargets.update(id, removed);

    const keep = new Set(rows.routineExercises.map((re) => re.id));
    for (const re of stored.filter((r) => alive(r) && !keep.has(r.id))) {
      await db.routineExercises.update(re.id, removed);
      for (const t of storedTargets.filter((t) => alive(t) && t.routineExerciseId === re.id)) await db.routineExerciseTargets.update(t.id, removed);
    }
  });
  return routineId;
}

export async function deleteRoutine(db: LiftlogDB, routineId: string, clock: Clock = () => new Date()) {
  const now = clock().toISOString();
  await db.routines.update(routineId, { deletedAt: now, updatedAt: now });
}

export async function finishedRoutineWorkouts(db: LiftlogDB, routineId: string): Promise<Workout[]> {
  // Also the sessions it was a part of, which had a day of their own for it.
  const inSession = (w: Workout) => w.session?.parts.find((p) => p.routineId === routineId && p.state === "done");
  const alone = await db.workouts.where("routineId").equals(routineId).filter((w) => alive(w) && w.finishedAt !== null).toArray();
  const within = (await db.workouts.filter((w) => w.routineId !== routineId && alive(w) && w.finishedAt !== null && !!inSession(w)).toArray()).map((w) => ({ ...w, variant: inSession(w)!.variant ?? null }));
  return [...alone, ...within].sort(
    (a, b) => b.startedAt.localeCompare(a.startedAt),
  );
}

/** Whether an exercise in a workout was done as this routine's: not in a circuit, or in a part that is another routine. */
export function doneFor(workout: Workout, we: Pick<WorkoutExercise, "partId">, routineId: string): boolean {
  const part = partOf(workout, we);
  return !part || (!part.circuit && !part.yoga && (part.routineId ?? workout.routineId) === routineId);
}

export async function lastVariant(db: LiftlogDB, routineId: string): Promise<Variant | null> {
  return (await finishedRoutineWorkouts(db, routineId))[0]?.variant ?? null;
}

export async function suggestedVariant(db: LiftlogDB, routine: Routine, now: Date = new Date()): Promise<Variant> {
  // Only the days that take turns look at the history.
  const last = routine.variantsEnabled && routine.alternation === "per_session" ? await lastVariant(db, routine.id) : null;
  return suggestVariant(routine, last, now);
}

/** The sets a stored target asks for. */
export function plannedSets(t: RoutineExerciseTarget): TargetSet[] {
  return expandTarget({ sets: t.targetSets, reps: t.targetReps, weightKg: t.targetWeightKg, durationSeconds: t.targetDurationSeconds, distanceM: t.targetDistanceM, list: t.sets });
}

/** Pseudo sets built from targets, used as "previous" before a variant has history. */
function targetSets(t: RoutineExerciseTarget | undefined, userId: string): WorkoutSet[] {
  const count = t?.targetSets ?? (t?.targetDurationSeconds || t?.targetDistanceM ? 1 : 0);
  if (!t || !count) return [];
  return plannedSets(t).map((s, i) => ({
    id: `target-${t.id}-${i}`,
    userId,
    workoutExerciseId: "",
    position: i,
    setType: s.setType,
    weightKg: s.weightKg,
    reps: s.reps,
    durationSeconds: s.durationSeconds,
    distanceM: s.distanceM,
    rpe: null,
    completedAt: null,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    deletedAt: null,
  }));
}

/**
 * What to show in the "Previous" column for an exercise in a workout.
 * Routine workouts: the last session of the same routine AND variant, else the
 * routine's targets for that variant (never values from the other variant).
 * Free workouts: the last time the exercise was done anywhere.
 * In a session it is the part (`partId`) that says which of these it is.
 */
export async function previousForWorkout(db: LiftlogDB, workout: Workout, exerciseId: string, partId?: string | null): Promise<WorkoutSet[]> {
  const part = partOf(workout, { partId });
  if (part?.circuit || part?.yoga) return getPreviousSets(db, workout.userId, exerciseId, workout.id, true);
  if (part?.routineId && part.routineId !== workout.routineId) return previousForWorkout(db, { ...workout, session: null, routineId: part.routineId, variant: part.variant ?? null }, exerciseId);
  if (!workout.routineId) return getPreviousSets(db, workout.userId, exerciseId, workout.id);
  const { routineId } = workout;
  const variant = workout.variant ?? "heavy";
  const target = await routineTarget(db, routineId, exerciseId, variant);
  for (const w of await finishedRoutineWorkouts(db, routineId)) {
    if (w.id === workout.id || (w.variant ?? "heavy") !== variant) continue;
    const we = await db.workoutExercises
      .where("workoutId")
      .equals(w.id)
      .filter((x) => alive(x) && x.exerciseId === exerciseId && doneFor(w, x, routineId))
      .first();
    if (!we) continue;
    const sets = (await listSets(db, we.id)).filter((s) => s.completedAt);
    if (sets.length) return target?.sets ? alignToPlan(sets, targetSets(target, workout.userId)) : sets;
  }
  return targetSets(target, workout.userId);
}

/** Last time's sets in the plan's order: warm-ups beside warm-ups, and the plan itself where last time had no such set. */
function alignToPlan(last: WorkoutSet[], plan: WorkoutSet[]): WorkoutSet[] {
  const warmups = last.filter((s) => s.setType === "warmup");
  const working = last.filter((s) => s.setType !== "warmup");
  const aligned = plan.map((p) => (p.setType === "warmup" ? warmups : working).shift() ?? p);
  return [...aligned, ...working];
}

async function routineTarget(db: LiftlogDB, routineId: string, exerciseId: string, variant: Variant): Promise<RoutineExerciseTarget | undefined> {
  // Prefer the row that applies to this variant when the same exercise is in the routine twice.
  const res = await db.routineExercises
    .where("routineId")
    .equals(routineId)
    .filter((r) => alive(r) && r.exerciseId === exerciseId)
    .toArray();
  const re = res.find((r) => r.variant === variant) ?? res.find((r) => (r.variant ?? null) === null) ?? res[0];
  if (!re) return undefined;
  return db.routineExerciseTargets
    .where("routineExerciseId")
    .equals(re.id)
    .filter((x) => alive(x) && x.variant === variant)
    .first();
}

/** Set types for a plan without a set list: the planned number of working sets, plus last time's warm-ups where they were. */
function startTypes(last: SetType[], planned: number | null): SetType[] {
  if (planned === null) return last.length ? last : ["normal"];
  const types: SetType[] = [];
  let left = planned;
  for (const type of last) {
    if (left === 0) break;
    types.push(type);
    if (type !== "warmup") left--;
  }
  return [...types, ...Array.from({ length: left }, () => "normal" as const)];
}

/** Start a workout from a routine in the chosen variant. */
export async function startRoutineWorkout(
  db: LiftlogDB,
  userId: string,
  routineId: string,
  variant: Variant,
  clock: Clock = () => new Date(),
): Promise<Workout> {
  const active = await getActiveWorkout(db, userId);
  if (active) return active;
  const full = await getRoutineFull(db, routineId);
  if (!full) throw new Error("Routine not found");
  const now = clock().toISOString();
  const ctx = { userId, now, newId: uuid };
  const workout = { ...newWorkoutRow(ctx, { routineId, variant: full.routine.variantsEnabled ? variant : null, startedAt: now }), placeId: await usualPlace(db, userId, routineId) };
  await db.transaction("rw", [db.workouts, db.workoutExercises, db.workoutSets, db.routineExercises, db.routineExerciseTargets], async () => {
    await db.workouts.add(workout);
    for (const [position, { re, targets }] of exercisesForVariant(full, workout.variant ?? "heavy").entries()) {
      // Carry the routine's exercise note and superset into the session.
      const we = newWorkoutExerciseRow(ctx, { workoutId: workout.id, exerciseId: re.exerciseId, position, notes: re.notes, supersetGroup: re.supersetGroup });
      await db.workoutExercises.add(we);
      const target = targets[workout.variant ?? "heavy"];
      const prev = await previousForWorkout(db, workout, re.exerciseId);
      const types = target?.sets?.map((x) => x.setType) ?? startTypes(prev.map((x) => x.setType), target?.targetSets ?? null);
      await db.workoutSets.bulkAdd(types.map((setType, i) => newSetRow(ctx, we.id, i, { setType })));
    }
  });
  return workout;
}

/**
 * A routine draft from a logged workout ("Save as routine"): same exercises, order, supersets and
 * notes; targets from what was actually done – number of working sets, the most common reps,
 * the heaviest weight, the longest time and distance. Warm-ups don't count.
 */
export async function draftFromWorkout(db: LiftlogDB, workoutId: string): Promise<RoutineDraft | null> {
  const workout = await db.workouts.get(workoutId);
  if (!workout || workout.deletedAt) return null;
  const routine = workout.routineId ? await db.routines.get(workout.routineId) : undefined;
  const firstLine = workout.notes?.split("\n")[0]?.trim() ?? "";
  const name = routine && !routine.deletedAt ? `${routine.name} (copy)` : firstLine && firstLine.length <= 40 ? firstLine : "";

  const exercises: RoutineDraft["exercises"] = [];
  for (const we of await listWorkoutExercises(db, workoutId)) {
    const all = await listSets(db, we.id);
    const done = all.filter((x) => x.completedAt);
    const pool = (done.length ? done : all).filter((x) => x.setType !== "warmup");
    const sets = pool.length || null;
    const max = (k: "weightKg" | "durationSeconds" | "distanceM") => {
      const v = pool.map((x) => x[k]).filter((n): n is number => n != null && n > 0);
      return v.length ? Math.max(...v) : null;
    };
    const repsCount = new Map<number, number>();
    for (const x of pool) if (x.reps != null && x.reps > 0) repsCount.set(x.reps, (repsCount.get(x.reps) ?? 0) + 1);
    // Most common reps; ties go to the higher number.
    const reps = [...repsCount.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
    const heavy: TargetDraft = { sets, reps, weightKg: max("weightKg"), durationSeconds: max("durationSeconds"), distanceM: max("distanceM") };
    exercises.push({ exerciseId: we.exerciseId, partId: we.partId ?? null, notes: we.notes ?? "", supersetGroup: we.supersetGroup ?? null, heavy, light: suggestLight(heavy), lightAuto: true });
  }
  return { name, notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", exercises };
}
