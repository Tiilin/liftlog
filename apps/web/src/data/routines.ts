import {
  normalizeSupersets,
  suggestLightTargets,
  suggestVariant,
  type Alternation,
  type Routine,
  type RoutineExercise,
  type RoutineExerciseTarget,
  type Variant,
  type WeekParity,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { getActiveWorkout, getPreviousSets, listSets, listWorkoutExercises } from "./workouts";

type Clock = () => Date;
const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;
const uuid = () => crypto.randomUUID();

export interface TargetDraft {
  sets: number | null;
  reps: number | null;
  weightKg: number | null;
  durationSeconds?: number | null;
  distanceM?: number | null;
}

export interface RoutineDraft {
  id?: string;
  name: string;
  notes: string;
  variantsEnabled: boolean;
  alternation: Alternation;
  heavyWeekParity: WeekParity;
  /** lightAuto: editor-only flag – light targets follow heavy until edited by hand. */
  exercises: {
    id?: string;
    exerciseId: string;
    notes: string;
    /** Consecutive exercises with the same number form a superset. */
    supersetGroup: number | null;
    /** Variant scope: null/undefined = both heavy and light days, otherwise only that variant. */
    variant?: Variant | null;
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
  });
  return {
    id: full.routine.id,
    name: full.routine.name,
    notes: full.routine.notes ?? "",
    variantsEnabled: full.routine.variantsEnabled,
    alternation: full.routine.alternation,
    heavyWeekParity: full.routine.heavyWeekParity,
    exercises: full.exercises.map((e) => ({
      id: e.re.id,
      exerciseId: e.re.exerciseId,
      notes: e.re.notes ?? "",
      supersetGroup: e.re.supersetGroup ?? null,
      variant: e.re.variant ?? null,
      restSeconds: e.re.restSeconds ?? null,
      heavy: t(e.targets.heavy),
      light: t(e.targets.light),
    })),
  };
}

/** Create or replace a routine from an editor draft. Removed rows are soft-deleted. */
export async function saveRoutine(db: LiftlogDB, userId: string, draft: RoutineDraft, clock: Clock = () => new Date()): Promise<string> {
  const now = clock().toISOString();
  const routineId = draft.id ?? uuid();
  const groups = normalizeSupersets(draft.exercises.map((e) => e.supersetGroup));
  const text = (v: string | null | undefined) => v?.trim() || null;
  await db.transaction("rw", db.routines, db.routineExercises, db.routineExerciseTargets, async () => {
    const existing = await db.routines.get(routineId);
    await db.routines.put({
      id: routineId,
      userId,
      name: draft.name.trim() || "Routine",
      notes: text(draft.notes),
      variantsEnabled: draft.variantsEnabled,
      alternation: draft.alternation,
      heavyWeekParity: draft.heavyWeekParity,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    });

    const keep = new Set<string>();
    for (const [position, e] of draft.exercises.entries()) {
      const reId = e.id ?? uuid();
      keep.add(reId);
      const prev = await db.routineExercises.get(reId);
      // Scope only applies while the routine has heavy and light days.
      const scope = draft.variantsEnabled ? (e.variant ?? null) : null;
      // A light-only exercise that becomes "both" (variants turned off) keeps its light targets.
      const heavyDraft = !draft.variantsEnabled && e.variant === "light" ? e.light : e.heavy;
      await db.routineExercises.put({
        id: reId,
        userId,
        routineId,
        exerciseId: e.exerciseId,
        position,
        restSeconds: e.restSeconds !== undefined ? e.restSeconds : (prev?.restSeconds ?? null),
        notes: text(e.notes),
        supersetGroup: groups[position] ?? null,
        variant: scope,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      });
      const current = await db.routineExerciseTargets.where("routineExerciseId").equals(reId).filter(alive).toArray();
      for (const variant of ["heavy", "light"] as const) {
        const existingTarget = current.find((t) => t.variant === variant);
        const wanted = variant === "heavy" || draft.variantsEnabled;
        if (!wanted) {
          if (existingTarget) await db.routineExerciseTargets.update(existingTarget.id, { deletedAt: now, updatedAt: now });
          continue;
        }
        const d = variant === "heavy" ? heavyDraft : e.light;
        await db.routineExerciseTargets.put({
          id: existingTarget?.id ?? uuid(),
          userId,
          routineExerciseId: reId,
          variant,
          targetSets: d.sets,
          targetReps: d.reps,
          targetWeightKg: d.weightKg,
          targetDurationSeconds: d.durationSeconds ?? null,
          targetDistanceM: d.distanceM ?? null,
          createdAt: existingTarget?.createdAt ?? now,
          updatedAt: now,
          deletedAt: null,
        });
      }
    }

    const all = await db.routineExercises.where("routineId").equals(routineId).filter(alive).toArray();
    for (const re of all.filter((r) => !keep.has(r.id))) {
      await db.routineExercises.update(re.id, { deletedAt: now, updatedAt: now });
      const ts = await db.routineExerciseTargets.where("routineExerciseId").equals(re.id).filter(alive).toArray();
      for (const t of ts) await db.routineExerciseTargets.update(t.id, { deletedAt: now, updatedAt: now });
    }
  });
  return routineId;
}

export async function deleteRoutine(db: LiftlogDB, routineId: string, clock: Clock = () => new Date()) {
  const now = clock().toISOString();
  await db.routines.update(routineId, { deletedAt: now, updatedAt: now });
}

async function finishedRoutineWorkouts(db: LiftlogDB, routineId: string): Promise<Workout[]> {
  return (await db.workouts.where("routineId").equals(routineId).filter((w) => alive(w) && w.finishedAt !== null).toArray()).sort(
    (a, b) => b.startedAt.localeCompare(a.startedAt),
  );
}

export async function lastVariant(db: LiftlogDB, routineId: string): Promise<Variant | null> {
  return (await finishedRoutineWorkouts(db, routineId))[0]?.variant ?? null;
}

export async function suggestedVariant(db: LiftlogDB, routine: Routine, now: Date = new Date()): Promise<Variant> {
  return suggestVariant(routine, await lastVariant(db, routine.id), now);
}

/** Pseudo sets built from targets, used as "previous" before a variant has history. */
function targetSets(t: RoutineExerciseTarget | undefined, userId: string): WorkoutSet[] {
  const count = t?.targetSets ?? (t?.targetDurationSeconds || t?.targetDistanceM ? 1 : 0);
  if (!t || !count) return [];
  return Array.from({ length: count }, (_, i) => ({
    id: `target-${t.id}-${i}`,
    userId,
    workoutExerciseId: "",
    position: i,
    setType: "normal" as const,
    weightKg: t.targetWeightKg,
    reps: t.targetReps,
    durationSeconds: t.targetDurationSeconds ?? null,
    distanceM: t.targetDistanceM ?? null,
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
 */
export async function previousForWorkout(db: LiftlogDB, workout: Workout, exerciseId: string): Promise<WorkoutSet[]> {
  if (!workout.routineId) return getPreviousSets(db, workout.userId, exerciseId, workout.id);
  const variant = workout.variant ?? "heavy";
  for (const w of await finishedRoutineWorkouts(db, workout.routineId)) {
    if (w.id === workout.id || (w.variant ?? "heavy") !== variant) continue;
    const we = await db.workoutExercises
      .where("workoutId")
      .equals(w.id)
      .filter((x) => alive(x) && x.exerciseId === exerciseId)
      .first();
    if (!we) continue;
    const sets = (await listSets(db, we.id)).filter((s) => s.completedAt);
    if (sets.length) return sets;
  }
  // Prefer the row that applies to this variant when the same exercise is in the routine twice.
  const res = await db.routineExercises
    .where("routineId")
    .equals(workout.routineId)
    .filter((r) => alive(r) && r.exerciseId === exerciseId)
    .toArray();
  const re = res.find((r) => r.variant === variant) ?? res.find((r) => (r.variant ?? null) === null) ?? res[0];
  if (!re) return [];
  const t = await db.routineExerciseTargets
    .where("routineExerciseId")
    .equals(re.id)
    .filter((x) => alive(x) && x.variant === variant)
    .first();
  return targetSets(t, workout.userId);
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
  const workout: Workout = {
    id: uuid(),
    userId,
    routineId,
    variant: full.routine.variantsEnabled ? variant : null,
    startedAt: now,
    finishedAt: null,
    notes: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  await db.transaction("rw", [db.workouts, db.workoutExercises, db.workoutSets, db.routineExercises, db.routineExerciseTargets], async () => {
    await db.workouts.add(workout);
    for (const [position, { re, targets }] of exercisesForVariant(full, workout.variant ?? "heavy").entries()) {
      const we: WorkoutExercise = {
        id: uuid(),
        userId,
        workoutId: workout.id,
        exerciseId: re.exerciseId,
        position,
        // Carry the routine's exercise note and superset into the session.
        notes: re.notes ?? null,
        supersetGroup: re.supersetGroup ?? null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await db.workoutExercises.add(we);
      const target = targets[workout.variant ?? "heavy"];
      const prev = await previousForWorkout(db, workout, re.exerciseId);
      const count = target?.targetSets ?? (prev.length || 1);
      await db.workoutSets.bulkAdd(
        Array.from({ length: count }, (_, i) => ({
          id: uuid(),
          userId,
          workoutExerciseId: we.id,
          position: i,
          setType: prev[i]?.setType ?? "normal",
          weightKg: null,
          reps: null,
          durationSeconds: null,
          distanceM: null,
          rpe: null,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })),
      );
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
    exercises.push({ exerciseId: we.exerciseId, notes: we.notes ?? "", supersetGroup: we.supersetGroup ?? null, heavy, light: suggestLightTargets(heavy), lightAuto: true });
  }
  return { name, notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", exercises };
}
