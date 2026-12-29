import type { Alternation, SetType, Variant, WeekParity } from "./enums";
import { normalizeSupersets } from "./superset";
import { suggestLight, targetFromSets, type Routine, type RoutineExercise, type RoutineExerciseTarget, type TargetValues } from "./routine";
import type { SessionPart } from "./session";
import type { Workout, WorkoutExercise, WorkoutSet } from "./workout";

/**
 * Pure builders for the rows behind a routine and a workout. The app writes them to Dexie and
 * the MCP tools insert them with Drizzle, so both follow the same rules (supersets, variant
 * scope, light targets, set defaults). Storage concerns stay with the caller: soft-deleting
 * rows that are gone, `synced_at`, converting timestamps.
 */

type AliveRow = { createdAt: string; deletedAt: string | null };

export interface RowContext {
  userId: string;
  /** ISO timestamp for createdAt/updatedAt of new and changed rows. */
  now: string;
  /** New ids (crypto.randomUUID in production, a counter in tests). */
  newId: () => string;
}

const text = (v: string | null | undefined) => v?.trim() || null;

// ------------------------------------------------------------------ routines

export interface RoutineInput {
  name: string;
  notes?: string | null;
  variantsEnabled: boolean;
  alternation: Alternation;
  heavyWeekParity: WeekParity;
  /** Where it is trained. Undefined keeps the saved place. */
  placeId?: string | null;
  /** For a session made of several parts. */
  parts?: SessionPart[] | null;
  type?: Routine["type"];
  exercises: {
    /** Keep an existing routine exercise (and its targets' ids); omit for a new one. */
    id?: string;
    exerciseId: string;
    notes?: string | null;
    /** Consecutive exercises with the same number form a superset. */
    supersetGroup?: number | null;
    /** Variant scope: null/undefined = both days. Ignored while variants are off. */
    variant?: Variant | null;
    /** The part it belongs to, in a session. */
    partId?: string | null;
    /** Undefined keeps the saved value (null for a new exercise). */
    restSeconds?: number | null;
    heavy: TargetValues;
    /** Omitted: suggested from heavy (≈75 % weight, more reps). */
    light?: TargetValues | null;
  }[];
}

/** What is stored now, so ids and createdAt survive an edit. */
export interface ExistingRoutine {
  routine?: Pick<Routine, "createdAt" | "placeId">;
  exercises?: ReadonlyMap<string, Pick<RoutineExercise, "createdAt" | "restSeconds">>;
  /** Live targets per routine exercise id. */
  targets?: ReadonlyMap<string, Partial<Record<Variant, Pick<RoutineExerciseTarget, "id" | "createdAt">>>>;
}

export interface RoutineRows {
  routine: Routine;
  routineExercises: RoutineExercise[];
  targets: RoutineExerciseTarget[];
  /** Existing targets that no longer apply (light targets after variants were turned off). */
  obsoleteTargetIds: string[];
}

export function buildRoutineRows(routineId: string, input: RoutineInput, ctx: RowContext, existing: ExistingRoutine = {}): RoutineRows {
  const { userId, now, newId } = ctx;
  const groups = normalizeSupersets(input.exercises.map((e) => e.supersetGroup ?? null));
  const alive = { updatedAt: now, deletedAt: null };
  const routine: Routine = {
    id: routineId,
    userId,
    name: input.name.trim() || "Routine",
    notes: text(input.notes),
    variantsEnabled: input.variantsEnabled,
    alternation: input.alternation,
    heavyWeekParity: input.heavyWeekParity,
    placeId: input.placeId !== undefined ? input.placeId : (existing.routine?.placeId ?? null),
    ...(input.parts ? { parts: input.parts } : {}),
    ...(input.type ? { type: input.type } : {}),
    createdAt: existing.routine?.createdAt ?? now,
    ...alive,
  };
  const routineExercises: RoutineExercise[] = [];
  const targets: RoutineExerciseTarget[] = [];
  const obsoleteTargetIds: string[] = [];

  for (const [position, e] of input.exercises.entries()) {
    const id = e.id ?? newId();
    const prev = existing.exercises?.get(id);
    routineExercises.push({
      id,
      userId,
      routineId,
      exerciseId: e.exerciseId,
      position,
      restSeconds: e.restSeconds !== undefined ? e.restSeconds : (prev?.restSeconds ?? null),
      notes: text(e.notes),
      supersetGroup: groups[position] ?? null,
      // Scope only applies while the routine has heavy and light days.
      variant: input.variantsEnabled ? (e.variant ?? null) : null,
      ...(e.partId ? { partId: e.partId } : {}),
      createdAt: prev?.createdAt ?? now,
      ...alive,
    });

    // A light-only exercise that becomes "both" (variants turned off) keeps its light targets.
    const heavy = !input.variantsEnabled && e.variant === "light" && e.light ? e.light : e.heavy;
    const current = existing.targets?.get(id) ?? {};
    const wanted: Partial<Record<Variant, TargetValues>> = { heavy };
    if (input.variantsEnabled) wanted.light = e.light ?? suggestLight(heavy);
    else if (current.light) obsoleteTargetIds.push(current.light.id);

    for (const variant of ["heavy", "light"] as const) {
      const input = wanted[variant];
      if (!input) continue;
      const t = input.list?.length ? targetFromSets(input.list) : input;
      targets.push({
        id: current[variant]?.id ?? newId(),
        userId,
        routineExerciseId: id,
        variant,
        targetSets: t.sets,
        targetReps: t.reps ?? null,
        targetWeightKg: t.weightKg ?? null,
        targetDurationSeconds: t.durationSeconds ?? null,
        targetDistanceM: t.distanceM ?? null,
        sets: t.list?.length ? t.list : null,
        createdAt: current[variant]?.createdAt ?? now,
        ...alive,
      });
    }
  }
  return { routine, routineExercises, targets, obsoleteTargetIds };
}

/** Index live stored rows into the shape `buildRoutineRows` reuses. */
export function existingRoutine(
  routine: Pick<Routine, "createdAt" | "placeId"> | undefined,
  exercises: readonly (Pick<RoutineExercise, "id" | "createdAt" | "restSeconds"> & Pick<AliveRow, "deletedAt">)[],
  targets: readonly (Pick<RoutineExerciseTarget, "id" | "routineExerciseId" | "variant" | "createdAt"> & Pick<AliveRow, "deletedAt">)[],
): ExistingRoutine {
  const byRe = new Map<string, Partial<Record<Variant, Pick<RoutineExerciseTarget, "id" | "createdAt">>>>();
  for (const t of targets) if (t.deletedAt === null) byRe.set(t.routineExerciseId, { ...byRe.get(t.routineExerciseId), [t.variant]: t });
  return {
    routine,
    exercises: new Map(exercises.filter((e) => e.deletedAt === null).map((e) => [e.id, e])),
    targets: byRe,
  };
}

// ------------------------------------------------------------------ workouts

export type SetValues = Partial<Pick<WorkoutSet, "setType" | "weightKg" | "reps" | "durationSeconds" | "distanceM" | "rpe" | "completedAt">>;

export function newWorkoutRow(
  ctx: RowContext,
  fields: Pick<Workout, "startedAt"> & Partial<Pick<Workout, "id" | "routineId" | "variant" | "finishedAt" | "notes">>,
): Workout {
  return {
    id: fields.id ?? ctx.newId(),
    userId: ctx.userId,
    routineId: fields.routineId ?? null,
    variant: fields.variant ?? null,
    startedAt: fields.startedAt,
    finishedAt: fields.finishedAt ?? null,
    notes: text(fields.notes),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
  };
}

export function newWorkoutExerciseRow(
  ctx: RowContext,
  fields: Pick<WorkoutExercise, "workoutId" | "exerciseId" | "position"> & Partial<Pick<WorkoutExercise, "notes" | "supersetGroup" | "partId">>,
): WorkoutExercise {
  return {
    id: ctx.newId(),
    userId: ctx.userId,
    workoutId: fields.workoutId,
    exerciseId: fields.exerciseId,
    position: fields.position,
    notes: text(fields.notes),
    supersetGroup: fields.supersetGroup ?? null,
    ...(fields.partId ? { partId: fields.partId } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
  };
}

/** A set row; empty and not completed unless values are given. */
export function newSetRow(ctx: RowContext, workoutExerciseId: string, position: number, values: SetValues = {}): WorkoutSet {
  return {
    id: ctx.newId(),
    userId: ctx.userId,
    workoutExerciseId,
    position,
    setType: values.setType ?? ("normal" satisfies SetType),
    weightKg: values.weightKg ?? null,
    reps: values.reps ?? null,
    durationSeconds: values.durationSeconds ?? null,
    distanceM: values.distanceM ?? null,
    rpe: values.rpe ?? null,
    completedAt: values.completedAt ?? null,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
  };
}

export interface WorkoutInput {
  id?: string;
  routineId?: string | null;
  variant?: Variant | null;
  startedAt: string;
  finishedAt?: string | null;
  notes?: string | null;
  exercises: { exerciseId: string; notes?: string | null; supersetGroup?: number | null; sets: SetValues[] }[];
}

export interface WorkoutRows {
  workout: Workout;
  workoutExercises: WorkoutExercise[];
  workoutSets: WorkoutSet[];
}

/** A whole workout: exercises in order, supersets normalized (A, B, C…), sets as given. */
export function buildWorkoutRows(input: WorkoutInput, ctx: RowContext): WorkoutRows {
  const workout = newWorkoutRow(ctx, input);
  const groups = normalizeSupersets(input.exercises.map((e) => e.supersetGroup ?? null));
  const workoutExercises: WorkoutExercise[] = [];
  const workoutSets: WorkoutSet[] = [];
  for (const [position, e] of input.exercises.entries()) {
    const we = newWorkoutExerciseRow(ctx, { workoutId: workout.id, exerciseId: e.exerciseId, position, notes: e.notes, supersetGroup: groups[position] ?? null });
    workoutExercises.push(we);
    e.sets.forEach((s, i) => workoutSets.push(newSetRow(ctx, we.id, i, s)));
  }
  return { workout, workoutExercises, workoutSets };
}
