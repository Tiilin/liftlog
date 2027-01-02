import { schema } from "@liftlog/db";
import {
  ALTERNATIONS,
  SET_TYPES,
  VARIANTS,
  bodyPartSets,
  buildRoutineRows,
  buildWorkoutRows,
  circuitLine,
  countsForMuscles,
  effectiveTracking,
  formatNames,
  formatSet,
  formatWodResult,
  isWorkingSet,
  itemAmount,
  moveLine,
  partResult,
  wodFormatLine,
  wodMoveLine,
  workoutPartners,
  workoutVolume,
  metricsFor,
  WEEK_PARITIES,
  type LoggedWod,
  type SessionPart,
  type SetLike,
  type TargetValues,
  type TrackingType,
  type WorkoutSet,
} from "@liftlog/shared";
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { AnyDb } from "../auth";
import { visibleExercises } from "../exercises";
import { toDbRow } from "../rows";
import { loadShares } from "../routine-shares";

/**
 * Data access for the MCP tools. Everything is scoped to one user. Reads use
 * the synced server copy; writes stamp synced_at so the phone pulls them.
 */

const { bodyWeights, exercisePrefs, exercises, routines, routineExercises, routineExerciseTargets, workouts, workoutExercises, workoutSets } = schema;
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const round = (n: number | null, step = 0.1) => (n == null ? null : Math.round(n / step) * step);

type SetRow = typeof workoutSets.$inferSelect;

/** A shared row (ISO timestamps) as Drizzle values, stamped so the phone pulls it on its next sync. */
const synced = (table: Parameters<typeof toDbRow>[0], row: object, now: Date) => ({ ...toDbRow(table, row), syncedAt: now }) as never;

/**
 * The user's own "Log as" choices (exercise_prefs), like `trackingOverrides()` in the app:
 * if two devices created a row for the same exercise, the newest wins.
 */
async function trackingOverrides(db: AnyDb, userId: string): Promise<Map<string, TrackingType | null>> {
  const rows = await db
    .select({ exerciseId: exercisePrefs.exerciseId, trackingType: exercisePrefs.trackingType })
    .from(exercisePrefs)
    .where(and(eq(exercisePrefs.userId, userId), isNull(exercisePrefs.deletedAt)))
    .orderBy(asc(exercisePrefs.updatedAt));
  return new Map(rows.map((r) => [r.exerciseId, r.trackingType]));
}
const toShared = (s: SetRow): WorkoutSet => ({
  ...s,
  completedAt: iso(s.completedAt),
  createdAt: s.createdAt.toISOString(),
  updatedAt: s.updatedAt.toISOString(),
  deletedAt: iso(s.deletedAt),
});

const setLabel = (s: SetRow, tracking: TrackingType) => formatSet(s, tracking, "long");

// ---------------------------------------------------------------- exercises

export const searchExercisesInput = z.object({
  query: z.string().optional().describe("Words in the exercise name, e.g. 'bench press' or 'romanian'"),
  muscle: z.string().optional().describe("Primary muscle, e.g. chest, quadriceps, hamstrings, lats, shoulders"),
  equipment: z.string().optional().describe("e.g. barbell, dumbbell, cable, machine, body only, kettlebells"),
  category: z.string().optional().describe("e.g. strength, stretching, yoga, cardio, plyometrics"),
  pregnancyFriendly: z
    .boolean()
    .optional()
    .describe("true = only exercises curated as commonly suitable during pregnancy (general guidance, not medical advice)"),
  calisthenics: z
    .boolean()
    .optional()
    .describe("true = only calisthenics: strength moves with your own body as the load (bars, rings, floor), across categories"),
  crossfit: z.boolean().optional().describe("true = only exercises common in functional fitness workouts (thruster, wall ball, clean, snatch, burpees, rowing), across categories"),
  limit: z.number().int().min(1).max(30).default(15),
});

export async function searchExercises(db: AnyDb, userId: string, input: z.infer<typeof searchExercisesInput>) {
  const conds = [visibleExercises(userId), isNull(exercises.deletedAt)];
  for (const word of (input.query ?? "").trim().split(/\s+/).filter(Boolean)) conds.push(ilike(exercises.name, `%${word}%`));
  if (input.muscle) conds.push(sql`${input.muscle.toLowerCase()} = any(${exercises.primaryMuscles})`);
  if (input.equipment) conds.push(eq(exercises.equipment, input.equipment.toLowerCase()));
  if (input.category) conds.push(eq(exercises.category, input.category.toLowerCase()));
  if (input.pregnancyFriendly) conds.push(eq(exercises.pregnancyFriendly, true));
  if (input.calisthenics) conds.push(eq(exercises.calisthenics, true));
  if (input.crossfit) conds.push(eq(exercises.crossfit, true));
  const [rows, overrides] = await Promise.all([
    db.select().from(exercises).where(and(...conds)).orderBy(asc(exercises.name)).limit(input.limit),
    trackingOverrides(db, userId),
  ]);
  return rows.map((e) => ({
    exerciseId: e.id,
    name: e.name,
    primaryMuscles: e.primaryMuscles,
    secondaryMuscles: e.secondaryMuscles,
    equipment: e.equipment,
    category: e.category,
    level: e.level,
    trackingType: effectiveTracking(e, overrides),
    pregnancyFriendly: e.pregnancyFriendly,
    calisthenics: e.calisthenics,
    crossfit: e.crossfit,
  }));
}

export async function getExercise(db: AnyDb, userId: string, exerciseId: string) {
  const [e] = await db
    .select()
    .from(exercises)
    .where(and(eq(exercises.id, exerciseId), visibleExercises(userId)));
  if (!e) return null;
  const overrides = await trackingOverrides(db, userId);
  return {
    exerciseId: e.id,
    name: e.name,
    category: e.category,
    primaryMuscles: e.primaryMuscles,
    secondaryMuscles: e.secondaryMuscles,
    equipment: e.equipment,
    level: e.level,
    mechanic: e.mechanic,
    force: e.force,
    trackingType: effectiveTracking(e, overrides),
    pregnancyFriendly: e.pregnancyFriendly,
    calisthenics: e.calisthenics,
    crossfit: e.crossfit,
    instructions: e.instructions,
  };
}

// ---------------------------------------------------------------- workouts

export const dateRangeInput = z.object({
  from: z.iso.date().optional().describe("First day, YYYY-MM-DD (inclusive)"),
  to: z.iso.date().optional().describe("Last day, YYYY-MM-DD (inclusive)"),
});

function rangeConds(from?: string, to?: string) {
  const c = [];
  if (from) c.push(gte(workouts.startedAt, new Date(`${from}T00:00:00Z`)));
  if (to) c.push(lte(workouts.startedAt, new Date(`${to}T23:59:59.999Z`)));
  return c;
}

async function loadWorkouts(db: AnyDb, userId: string, opts: { from?: string; to?: string; limit?: number; ids?: string[] }) {
  const ws = await db
    .select({ w: workouts, routineName: routines.name })
    .from(workouts)
    .leftJoin(routines, eq(routines.id, workouts.routineId))
    .where(
      and(
        eq(workouts.userId, userId),
        isNull(workouts.deletedAt),
        sql`${workouts.finishedAt} is not null`,
        ...rangeConds(opts.from, opts.to),
        ...(opts.ids ? [inArray(workouts.id, opts.ids)] : []),
      ),
    )
    .orderBy(desc(workouts.startedAt))
    .limit(opts.limit ?? 1000);
  if (!ws.length) return [];

  const overrides = await trackingOverrides(db, userId);
  const rawWes = await db
    .select({ we: workoutExercises, name: exercises.name, libraryTracking: exercises.trackingType, muscles: exercises.primaryMuscles, secondaryMuscles: exercises.secondaryMuscles, category: exercises.category })
    .from(workoutExercises)
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(and(inArray(workoutExercises.workoutId, ws.map((x) => x.w.id)), isNull(workoutExercises.deletedAt)))
    .orderBy(asc(workoutExercises.position));
  const wes = rawWes.map(({ libraryTracking, ...x }) => ({
    ...x,
    tracking: effectiveTracking({ id: x.we.exerciseId, trackingType: libraryTracking }, overrides),
  }));
  const sets = wes.length
    ? await db
        .select()
        .from(workoutSets)
        .where(and(inArray(workoutSets.workoutExerciseId, wes.map((x) => x.we.id)), isNull(workoutSets.deletedAt), sql`${workoutSets.completedAt} is not null`))
        .orderBy(asc(workoutSets.position))
    : [];

  return ws.map(({ w, routineName }) => ({
    workout: w,
    routineName,
    exercises: wes
      .filter((x) => x.we.workoutId === w.id)
      .map((x) => ({ ...x, sets: sets.filter((s) => s.workoutExerciseId === x.we.id) })),
  }));
}

/** Who the workout was done with: "Anna and Björn". */
const withNames = (w: Parameters<typeof workoutPartners>[0]) => {
  const names = workoutPartners(w).map((p) => p.name);
  return names.length ? { with: formatNames(names) } : {};
};

/** A workout of the day has a result and moves instead of sets. */
const wodInfo = (w: LoggedWod | null) =>
  w?.result
    ? { wod: { name: w.name, format: wodFormatLine(w), ...(w.level ? { level: w.level } : {}), moves: w.moves.map((m) => wodMoveLine(w, m)), result: formatWodResult(w, w.result) } }
    : {};

/** Stretching right after the workout. It isn't part of its sets or its time. */
const stretchInfo = (w: Pick<typeof workouts.$inferSelect, "stretch">) => (w.stretch ? { stretchedAfter: { seconds: w.stretch.seconds, stretches: w.stretch.names } } : {});
/** A session is made of parts: the exercises say which one they were in, and here is how each went. */
const sessionInfo = (w: Pick<typeof workouts.$inferSelect, "session" | "wod">, done: { we: Pick<typeof workoutExercises.$inferSelect, "partId">; sets: SetLike[] }[]) =>
  w.session
    ? {
        session: {
          name: w.session.name,
          parts: w.session.parts.map((p) => {
            const result = p.state === "done" && partResult(p, w, done.filter((e) => e.we.partId === p.id).reduce((n, e) => n + e.sets.filter(isWorkingSet).length, 0));
            return { name: p.name, kind: p.kind, state: p.state ?? "not done", ...(result ? { result } : {}) };
          }),
        },
      }
    : {};
const inPart = (parts: SessionPart[] | null | undefined, partId: string | null) => {
  const part = partId && parts?.find((p) => p.id === partId);
  return part ? { part: part.name } : {};
};

export const listWorkoutsInput = dateRangeInput.extend({ limit: z.number().int().min(1).max(30).default(10).describe("Max workouts to return (newest first)") });

export async function listWorkouts(db: AnyDb, userId: string, input: z.infer<typeof listWorkoutsInput>) {
  const ws = await loadWorkouts(db, userId, input);
  return ws.map(({ workout: w, routineName, exercises: ex }) => ({
    workoutId: w.id,
    date: w.startedAt.toISOString(),
    durationMinutes: w.finishedAt ? Math.round((w.finishedAt.getTime() - w.startedAt.getTime()) / 60000) : null,
    routine: routineName,
    variant: w.variant,
    ...withNames(w),
    ...wodInfo(w.wod),
    ...sessionInfo(w, ex),
    ...stretchInfo(w),
    volumeKg: Math.round(workoutVolume(ex.flatMap((e) => e.sets))),
    exercises: ex.map((e) => ({ name: e.name, ...inPart(w.session?.parts, e.we.partId), sets: e.sets.map((s) => setLabel(s, e.tracking)) })),
  }));
}

export async function getWorkout(db: AnyDb, userId: string, workoutId: string) {
  const [w] = await loadWorkouts(db, userId, { ids: [workoutId], limit: 1 });
  if (!w) return null;
  return {
    workoutId: w.workout.id,
    startedAt: w.workout.startedAt.toISOString(),
    finishedAt: iso(w.workout.finishedAt),
    routine: w.routineName,
    variant: w.workout.variant,
    ...withNames(w.workout),
    ...wodInfo(w.workout.wod),
    ...sessionInfo(w.workout, w.exercises),
    ...stretchInfo(w.workout),
    notes: w.workout.notes,
    exercises: w.exercises.map((e) => ({
      exerciseId: e.we.exerciseId,
      name: e.name,
      ...inPart(w.workout.session?.parts, e.we.partId),
      ...(e.we.notes ? { notes: e.we.notes } : {}),
      ...(e.we.supersetGroup ? { supersetGroup: e.we.supersetGroup } : {}),
      sets: e.sets.map((s) => ({
        setType: s.setType,
        weightKg: s.weightKg,
        reps: s.reps,
        durationSeconds: s.durationSeconds,
        distanceM: s.distanceM,
        rpe: s.rpe,
      })),
    })),
  };
}

// ---------------------------------------------------------------- progress

export const exerciseProgressInput = dateRangeInput.extend({
  exerciseId: z.uuid(),
  variant: z.enum(["heavy", "light"]).optional().describe("Only sessions from heavy or light routine days"),
});

export async function exerciseProgress(db: AnyDb, userId: string, input: z.infer<typeof exerciseProgressInput>) {
  const ex = await getExercise(db, userId, input.exerciseId);
  if (!ex) return null;
  const ws = await loadWorkouts(db, userId, input);
  const metrics = metricsFor(ex.trackingType);
  const sessions = ws
    .filter((w) => !input.variant || w.workout.variant === input.variant)
    .map((w) => ({ w, sets: w.exercises.filter((e) => e.we.exerciseId === input.exerciseId).flatMap((e) => e.sets) }))
    .filter((x) => x.sets.length)
    .reverse()
    .map(({ w, sets }) => ({
      date: w.workout.startedAt.toISOString().slice(0, 10),
      variant: w.workout.variant,
      sets: sets.map((s) => setLabel(s, ex.trackingType)),
      ...Object.fromEntries(metrics.map((m) => [m.id, round(m.compute(sets.map(toShared)))])),
    }));
  const best = Object.fromEntries(
    metrics.map((m) => {
      const vals = sessions.map((s) => s[m.id as keyof typeof s] as number | null).filter((v): v is number => v != null);
      return [m.id, vals.length ? Math.max(...vals) : null];
    }),
  );
  return {
    exercise: ex.name,
    trackingType: ex.trackingType,
    metrics: metrics.map((m) => ({ id: m.id, label: m.label, unit: m.unit })),
    best,
    sessions,
  };
}

// ---------------------------------------------------------------- body weight

export const listBodyWeightsInput = dateRangeInput.extend({
  limit: z.number().int().min(1).max(400).default(60).describe("Max weigh-ins to return (newest first)"),
});

/** Body weights to 0.1 kg (avoids float noise like 0.30000000000000004). */
const kg1 = (n: number) => Math.round(n * 10) / 10;

async function loadBodyWeights(db: AnyDb, userId: string, opts: { from?: string; to?: string; limit: number }) {
  const conds = [eq(bodyWeights.userId, userId), isNull(bodyWeights.deletedAt)];
  if (opts.from) conds.push(gte(bodyWeights.measuredAt, new Date(`${opts.from}T00:00:00Z`)));
  if (opts.to) conds.push(lte(bodyWeights.measuredAt, new Date(`${opts.to}T23:59:59.999Z`)));
  return db
    .select({ measuredAt: bodyWeights.measuredAt, weightKg: bodyWeights.weightKg, notes: bodyWeights.notes })
    .from(bodyWeights)
    .where(and(...conds))
    .orderBy(desc(bodyWeights.measuredAt))
    .limit(opts.limit);
}

/** Weigh-ins, newest first. */
export async function listBodyWeights(db: AnyDb, userId: string, input: z.infer<typeof listBodyWeightsInput>) {
  const rows = await loadBodyWeights(db, userId, input);
  return rows.map((r) => ({ date: r.measuredAt.toISOString(), weightKg: kg1(r.weightKg), ...(r.notes ? { notes: r.notes } : {}) }));
}

/** First and last weigh-in in the period (or the latest overall when no period is given). */
async function bodyWeightTrend(db: AnyDb, userId: string, input: z.infer<typeof dateRangeInput>) {
  const rows = await loadBodyWeights(db, userId, { ...input, limit: 400 });
  const last = rows[0];
  const first = rows.at(-1);
  if (!last || !first) return null;
  return {
    weighIns: rows.length,
    firstKg: kg1(first.weightKg),
    firstDate: first.measuredAt.toISOString().slice(0, 10),
    lastKg: kg1(last.weightKg),
    lastDate: last.measuredAt.toISOString().slice(0, 10),
    changeKg: kg1(last.weightKg - first.weightKg),
  };
}

export async function trainingSummary(db: AnyDb, userId: string, input: z.infer<typeof dateRangeInput>) {
  const ws = await loadWorkouts(db, userId, input);
  const setsByMuscle: Record<string, number> = {};
  const trained: Parameters<typeof bodyPartSets>[0][number][] = [];
  const byExercise: Record<string, { sessions: number; workingSets: number; volumeKg: number }> = {};
  const weeks = new Set<string>();
  let workingSets = 0;
  let volume = 0;
  for (const w of ws) {
    const d = w.workout.startedAt;
    weeks.add(`${d.getUTCFullYear()}-${Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 604800000)}`);
    for (const e of w.exercises) {
      const working = e.sets.filter((s) => s.setType !== "warmup");
      workingSets += working.length;
      volume += workoutVolume(e.sets);
      if (countsForMuscles(e)) for (const m of e.muscles) setsByMuscle[m] = (setsByMuscle[m] ?? 0) + working.length;
      trained.push({ name: e.name, category: e.category, primaryMuscles: e.muscles, secondaryMuscles: e.secondaryMuscles, sets: working.length });
      const b = (byExercise[e.name] ??= { sessions: 0, workingSets: 0, volumeKg: 0 });
      b.sessions += 1;
      b.workingSets += working.length;
      b.volumeKg += workoutVolume(e.sets);
    }
  }
  const first = ws.at(-1)?.workout.startedAt;
  const last = ws[0]?.workout.startedAt;
  const spanWeeks = first && last ? Math.max(1, (last.getTime() - first.getTime()) / 604800000) : 1;
  return {
    period: { from: input.from ?? iso(first ?? null)?.slice(0, 10) ?? null, to: input.to ?? iso(last ?? null)?.slice(0, 10) ?? null },
    workouts: ws.length,
    workoutsPerWeek: Math.round((ws.length / spanWeeks) * 10) / 10,
    workingSets,
    volumeKg: Math.round(volume),
    workingSetsPerPrimaryMuscle: Object.fromEntries(Object.entries(setsByMuscle).sort((a, b) => b[1] - a[1])),
    workingSetsPerMuscleGroup: Object.fromEntries(Object.entries(bodyPartSets(trained)).map(([part, s]) => [part, s.total])),
    exercises: Object.entries(byExercise)
      .sort((a, b) => b[1].workingSets - a[1].workingSets)
      .map(([name, v]) => ({ name, ...v, volumeKg: Math.round(v.volumeKg) })),
    heavyDays: ws.filter((w) => w.workout.variant === "heavy").length,
    lightDays: ws.filter((w) => w.workout.variant === "light").length,
    bodyWeight: await bodyWeightTrend(db, userId, input),
  };
}

// ---------------------------------------------------------------- routines

/** Routines friends share with the user (accepted, still open), by routine id, with the owner's name. */
async function sharedRoutineOwners(db: AnyDb, userId: string): Promise<Map<string, string>> {
  const shares = await loadShares(db, and(eq(schema.routineShares.friendId, userId), isNotNull(schema.routineShares.acceptedAt), isNull(schema.routineShares.endedAt)));
  return new Map(shares.map((s) => [s.routineId, s.ownerName]));
}

/** What a part holds, in words. One that is a routine is described by that routine. */
const partInfo = (p: SessionPart, names: ReadonlyMap<string, string>) =>
  p.routineId
    ? { kind: p.kind, routineId: p.routineId, name: names.get(p.routineId) ?? `${p.name} (deleted)` }
    : {
        kind: p.kind,
        name: p.name,
        ...(p.circuit ? { circuit: circuitLine(p.circuit), moves: p.circuit.moves.map((m, i) => [m.name, moveLine(p.circuit!, i)].filter(Boolean).join(", ")) } : {}),
        ...(p.yoga ? { yoga: `${p.yoga.style}, ${p.yoga.minutes} min`, poses: [...new Set(p.yoga.steps.map((s) => s.name))] } : {}),
        ...(p.items?.length ? { items: p.items.map((i) => [i.name, itemAmount(i)].filter(Boolean).join(", ")) } : {}),
        ...(p.kind === "wod" ? { wod: p.wod ? [`${p.wod.name}, ${wodFormatLine(p.wod)}`, ...p.wod.moves.map((m) => wodMoveLine(p.wod!, m))] : "The WOD of the day" } : {}),
      };

/** The user's routines, then routines friends share with them (read-only, `sharedBy` = the owner's name). */
export async function listRoutines(db: AnyDb, userId: string) {
  const shared = await sharedRoutineOwners(db, userId);
  const rs = (
    await db
      .select()
      .from(routines)
      .where(and(isNull(routines.deletedAt), shared.size ? or(eq(routines.userId, userId), inArray(routines.id, [...shared.keys()])) : eq(routines.userId, userId)))
      .orderBy(asc(routines.name))
  ).sort((a, b) => Number(a.userId !== userId) - Number(b.userId !== userId));
  if (!rs.length) return [];
  const res = await db
    .select({ re: routineExercises, name: exercises.name })
    .from(routineExercises)
    .innerJoin(exercises, eq(exercises.id, routineExercises.exerciseId))
    .where(and(inArray(routineExercises.routineId, rs.map((r) => r.id)), isNull(routineExercises.deletedAt)))
    .orderBy(asc(routineExercises.position));
  const ts = res.length
    ? await db
        .select()
        .from(routineExerciseTargets)
        .where(and(inArray(routineExerciseTargets.routineExerciseId, res.map((r) => r.re.id)), isNull(routineExerciseTargets.deletedAt)))
    : [];
  const target = (reId: string, v: "heavy" | "light") => {
    const t = ts.find((x) => x.routineExerciseId === reId && x.variant === v);
    if (!t) return null;
    // Compact: only the fields this target uses.
    const out: Record<string, unknown> = { sets: t.targetSets, reps: t.targetReps, weightKg: t.targetWeightKg };
    if (t.targetDurationSeconds != null) out.durationSeconds = t.targetDurationSeconds;
    if (t.targetDistanceM != null) out.distanceM = t.targetDistanceM;
    // Only when the sets differ. Same field names as in targetInput.
    if (t.sets) out.setList = t.sets.map(({ setType, ...values }) => ({ type: setType, ...Object.fromEntries(Object.entries(values).filter(([, v]) => v != null)) }));
    return out;
  };
  const linked = rs.flatMap((r) => r.parts?.flatMap((p) => p.routineId ?? []) ?? []);
  const names = new Map(linked.length ? (await db.select({ id: routines.id, name: routines.name }).from(routines).where(and(inArray(routines.id, linked), isNull(routines.deletedAt)))).map((r) => [r.id, r.name]) : []);
  return rs.map((r) => ({
    routineId: r.id,
    name: r.name,
    // Without a type it is what most are: exercises with sets.
    ...(r.type ? { type: r.type } : {}),
    ...(r.parts ? { parts: r.parts.map((p) => partInfo(p, names)) } : {}),
    // A friend's routine: can be used for workouts, but only its owner can change it.
    ...(r.userId !== userId ? { sharedBy: shared.get(r.id) ?? "a friend", readOnly: true } : {}),
    notes: r.notes,
    variantsEnabled: r.variantsEnabled,
    alternation: r.alternation,
    heavyWeekParity: r.heavyWeekParity,
    exercises: res
      .filter((x) => x.re.routineId === r.id)
      .map((x) => ({
        exerciseId: x.re.exerciseId,
        name: x.name,
        ...inPart(r.parts, x.re.partId),
        // Omitted when empty to keep results compact.
        ...(x.re.notes ? { notes: x.re.notes } : {}),
        ...(x.re.supersetGroup ? { supersetGroup: x.re.supersetGroup } : {}),
        ...(x.re.restSeconds != null ? { restSeconds: x.re.restSeconds } : {}),
        ...(r.variantsEnabled && x.re.variant ? { onlyOn: x.re.variant } : {}),
        heavy: target(x.re.id, "heavy"),
        light: r.variantsEnabled ? target(x.re.id, "light") : null,
      })),
  }));
}

const plannedSetInput = z.object({
  type: z.enum(SET_TYPES).default("normal"),
  reps: z.number().int().min(1).max(100).nullable().optional(),
  repsMax: z.number().int().min(1).max(100).nullable().optional().describe("Upper end of a rep range; reps is the lower end (8 to 12: reps 8, repsMax 12)"),
  weightKg: z.number().min(0).max(1000).nullable().optional(),
  durationSeconds: z.number().int().min(1).max(36_000).nullable().optional(),
  distanceM: z.number().min(0).max(1_000_000).nullable().optional(),
});

const targetInput = z.object({
  sets: z.number().int().min(1).max(20),
  reps: z.number().int().min(1).max(100).nullable().optional().describe("Leave out for timed exercises, cardio and weight & distance (carries, sled)"),
  weightKg: z.number().min(0).max(1000).nullable().optional(),
  durationSeconds: z.number().int().min(1).max(36_000).nullable().optional().describe("Per set, for timed exercises (plank) and cardio"),
  distanceM: z.number().min(0).max(1_000_000).nullable().optional().describe("Per set in metres, for cardio and weight & distance exercises (carries, sled: with weightKg)"),
  setList: z
    .array(plannedSetInput)
    .min(1)
    .max(20)
    .nullable()
    .optional()
    .describe("Every set in order, warm-ups included, when the sets differ (warm-ups, rep ranges, pyramids, drop sets). Replaces the values above. Leave out when all sets are the same"),
});

/** A tool's target as the shared builders take it. */
const toTarget = ({ setList, ...totals }: z.infer<typeof targetInput>): TargetValues => ({
  ...totals,
  list: setList?.map((s) => ({ setType: s.type, reps: s.reps ?? null, repsMax: s.repsMax ?? null, weightKg: s.weightKg ?? null, durationSeconds: s.durationSeconds ?? null, distanceM: s.distanceM ?? null })),
});

export const routineInput = z.object({
  name: z.string().min(1).max(80),
  notes: z.string().max(2000).nullable().optional().describe("Routine-level notes, e.g. warm-up"),
  variantsEnabled: z.boolean().default(false).describe("Separate heavy and light targets, alternating between them"),
  alternation: z.enum(ALTERNATIONS).default("weekly").describe("weekly = by ISO week, per_session = every other session, manual"),
  heavyWeekParity: z.enum(WEEK_PARITIES).default("even").describe("For weekly alternation: heavy in even or odd ISO weeks"),
  exercises: z
    .array(
      z.object({
        exerciseId: z.uuid().describe("From search_exercises"),
        notes: z.string().max(2000).nullable().optional().describe("Note shown on this exercise during the workout (form cues, setup, rep range)"),
        supersetGroup: z
          .number()
          .int()
          .min(1)
          .max(20)
          .nullable()
          .optional()
          .describe("Give consecutive exercises the same number to make them a superset (done back to back, rest after the last)"),
        restSeconds: z.number().int().min(0).max(600).nullable().optional().describe("Planned rest between sets"),
        onlyOn: z
          .enum(VARIANTS)
          .nullable()
          .optional()
          .describe("With variants on: do this exercise only on heavy or only on light days (e.g. squats heavy, leg press light). Leave out for both"),
        heavy: targetInput.describe("Targets for heavy days (or the only targets when variants are off)"),
        light: targetInput.optional().describe("Light-day targets; suggested from heavy (≈75 % weight, more reps) if omitted"),
      }),
    )
    .min(1)
    .max(20),
});

/** Create or replace a routine. Rows get fresh timestamps so the phone pulls them on next sync. */
export async function saveRoutine(db: AnyDb, userId: string, input: z.infer<typeof routineInput>, routineId?: string) {
  const ids = input.exercises.map((e) => e.exerciseId);
  const known = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(and(inArray(exercises.id, ids), visibleExercises(userId)));
  const missing = ids.filter((id) => !known.some((k) => k.id === id));
  if (missing.length) throw new Error(`Unknown exerciseId: ${missing.join(", ")}. Use search_exercises to find IDs.`);

  const now = new Date();
  const id = routineId ?? crypto.randomUUID();
  await db.transaction(async (tx) => {
    let createdAt: string | undefined;
    if (routineId) {
      const [existing] = await tx.select().from(routines).where(and(eq(routines.id, routineId), eq(routines.userId, userId), isNull(routines.deletedAt)));
      if (!existing) {
        const owner = (await sharedRoutineOwners(tx, userId)).get(routineId);
        throw new Error(owner ? `This routine is shared by ${owner} and only they can change it. Use create_routine to make your own version.` : "Routine not found");
      }
      if (existing.type) throw new Error("This one is made of parts (a session, a circuit, guided yoga, a WOD, a warm-up, a skill or a cool-down) and can only be changed in the app. Use create_routine for a new list of exercises.");
      createdAt = existing.createdAt.toISOString();
      // Replace the exercise list: soft-delete the old rows so devices drop them.
      const old = await tx.select({ id: routineExercises.id }).from(routineExercises).where(and(eq(routineExercises.routineId, routineId), isNull(routineExercises.deletedAt)));
      if (old.length) {
        await tx.update(routineExercises).set({ deletedAt: now, updatedAt: now, syncedAt: now }).where(inArray(routineExercises.id, old.map((o) => o.id)));
        await tx
          .update(routineExerciseTargets)
          .set({ deletedAt: now, updatedAt: now, syncedAt: now })
          .where(and(inArray(routineExerciseTargets.routineExerciseId, old.map((o) => o.id)), isNull(routineExerciseTargets.deletedAt)));
      }
    }
    // Same rules as the app's editor (packages/shared buildRoutineRows): supersets, scope, light targets.
    const rows = buildRoutineRows(
      id,
      { ...input, exercises: input.exercises.map(({ onlyOn, heavy, light, ...e }) => ({ ...e, variant: onlyOn ?? null, heavy: toTarget(heavy), light: light && toTarget(light) })) },
      { userId, now: now.toISOString(), newId: () => crypto.randomUUID() },
      createdAt ? { routine: { createdAt } } : {},
    );
    if (routineId) {
      const { name, notes, variantsEnabled, alternation, heavyWeekParity, updatedAt } = rows.routine;
      await tx.update(routines).set(synced(routines, { name, notes, variantsEnabled, alternation, heavyWeekParity, updatedAt }, now)).where(eq(routines.id, routineId));
    } else {
      await tx.insert(routines).values(synced(routines, rows.routine, now));
    }
    if (rows.routineExercises.length) await tx.insert(routineExercises).values(rows.routineExercises.map((r) => synced(routineExercises, r, now)));
    if (rows.targets.length) await tx.insert(routineExerciseTargets).values(rows.targets.map((t) => synced(routineExerciseTargets, t, now)));
  });
  return (await listRoutines(db, userId)).find((r) => r.routineId === id)!;
}

// ---------------------------------------------------------------- log a past workout

const loggedSetInput = z.object({
  type: z.enum(["normal", "warmup", "dropset", "failure"]).default("normal"),
  weightKg: z.number().nonnegative().max(1000).optional(),
  reps: z.number().int().nonnegative().max(1000).optional(),
  durationSeconds: z.number().int().nonnegative().max(86_400).optional(),
  distanceM: z.number().nonnegative().max(1_000_000).optional(),
  rpe: z.number().min(1).max(10).optional(),
});

export const logWorkoutInput = z.object({
  startedAt: z.iso
    .datetime({ offset: true })
    .describe("When the workout started, ISO 8601 with the user's UTC offset, e.g. 2026-12-17T18:30:00+01:00"),
  durationMinutes: z.number().int().min(1).max(600).default(60).describe("How long it lasted; ask or estimate ~60 if unknown"),
  notes: z.string().max(2000).optional(),
  exercises: z
    .array(
      z.object({
        exerciseId: z.uuid(),
        notes: z.string().max(1000).optional(),
        supersetGroup: z.number().int().positive().optional(),
        sets: z.array(loggedSetInput).min(1).max(50),
      }),
    )
    .min(1)
    .max(30),
});

/** Adds a finished workout (e.g. one the user forgot to log). Refuses a second workout starting in the same minute. */
export async function logWorkout(db: AnyDb, userId: string, input: z.infer<typeof logWorkoutInput>) {
  const started = new Date(input.startedAt);
  const now = new Date();
  if (started.getTime() > now.getTime() + 5 * 60_000) throw new Error("startedAt is in the future. Only finished workouts can be logged.");
  if (started.getFullYear() < 2000) throw new Error("startedAt looks wrong (before 2000).");
  const finished = new Date(Math.min(started.getTime() + input.durationMinutes * 60_000, now.getTime()));

  const ids = [...new Set(input.exercises.map((e) => e.exerciseId))];
  const known = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(and(inArray(exercises.id, ids), visibleExercises(userId)));
  const missing = ids.filter((id) => !known.some((k) => k.id === id));
  if (missing.length) throw new Error(`Unknown exerciseId: ${missing.join(", ")}. Use search_exercises to find IDs.`);

  const minute = new Date(Math.floor(started.getTime() / 60_000) * 60_000);
  const [clash] = await db
    .select({ id: workouts.id })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNull(workouts.deletedAt), gte(workouts.startedAt, minute), lte(workouts.startedAt, new Date(minute.getTime() + 59_999))));
  if (clash) throw new Error(`A workout already starts at that time (workoutId ${clash.id}). Use get_workout to look at it.`);

  const rows = buildWorkoutRows(
    {
      startedAt: started.toISOString(),
      finishedAt: finished.toISOString(),
      notes: input.notes,
      exercises: input.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        notes: e.notes,
        supersetGroup: e.supersetGroup,
        sets: e.sets.map(({ type, ...v }) => ({ ...v, setType: type, completedAt: finished.toISOString() })),
      })),
    },
    { userId, now: now.toISOString(), newId: () => crypto.randomUUID() },
  );
  await db.transaction(async (tx) => {
    await tx.insert(workouts).values(synced(workouts, rows.workout, now));
    await tx.insert(workoutExercises).values(rows.workoutExercises.map((r) => synced(workoutExercises, r, now)));
    await tx.insert(workoutSets).values(rows.workoutSets.map((r) => synced(workoutSets, r, now)));
  });
  const workoutId = rows.workout.id;
  const setCount = rows.workoutSets.length;
  const volumeKg = workoutVolume(rows.workoutSets);
  return { workoutId, startedAt: started.toISOString(), finishedAt: finished.toISOString(), exercises: input.exercises.length, sets: setCount, volumeKg: Math.round(volumeKg) };
}
