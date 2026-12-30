import { formatKg, formatTime, isWorkingSet, type Exercise, type TargetSet, type TrackingType, type Variant, type Workout, type WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { exerciseGoals, followGoal, WINDOW, type Goal } from "./goals";
import { isHeavyPlan } from "./heavy-plan";
import { bool, localSetting } from "./local-setting";
import { placeOfRoutine, weightsAt } from "./places";
import { doneFor, exercisesForVariant, finishedRoutineWorkouts, getRoutineFull, plannedSets, type RoutineFull } from "./routines";
import { effectiveTracking, trackingOverrides } from "./tracking";
import { listSets } from "./workouts";

/**
 * Smart progression: what to aim for next, from the routine's plan and the last sessions of the
 * same day. Derived on the phone, nothing stored. The plan decides sets and reps, the sessions
 * decide the weight.
 *
 * The aim is sets that end with 2 to 3 reps left (ACSM 2026), never sets to failure:
 *
 * - every set reached the top of its reps: more weight, back to the low end. Without a range the
 *   last set shows there is more to give, by one extra rep or an RPE of 8 or lower
 * - within the rep range: same weight, one more rep where there is room
 * - RPE 9 or more: the same once more before moving on
 * - a set fell short: same weight again
 * - short two sessions in a row: about 10 % lighter, then build back up
 * - light days follow the heavy day, at the share the routine plans
 *
 * Plans with different weights in one exercise (pyramids, drop sets) get no suggestion.
 * How often the weight may go up is decided by the goal, see goals.ts.
 */
export type StepKind = "up" | "reps" | "same" | "lighter" | "light";

export interface Session {
  startedAt: string;
  /** Working sets only. */
  sets: WorkoutSet[];
}

export interface NextStep {
  kind: StepKind;
  tracking: TrackingType;
  weightKg: number | null;
  /** Reps to aim for, set by set. Seconds for timed exercises. */
  goals: number[];
  /** "+2.5 kg", "+2 reps". Null when nothing changes. */
  change: string | null;
  reason: string;
  /** Newest first. */
  sessions: Session[];
  /** What each set had to reach. */
  need: { low: number; top: number }[];
  /** The goal it follows. Null when none is set, undefined where goals don't apply (light days, body weight, time). */
  goal?: Goal | null;
}

const progression = localSetting("settings.progression", true, bool);
export const useProgression = progression.use;
export const progressionOn = progression.get;
export const setProgression = progression.set;

/** Set for a workout exercise where the user chose last time's numbers instead. */
export const skipStep = (workoutExerciseId: string) => localSetting(`progression.skip.${workoutExerciseId}`, false, bool);

const LOWER_BODY = ["quadriceps", "hamstrings", "glutes", "lower back"];

/** The smallest sensible jump for the equipment. 5 kg only where it is 5 % or less. */
export function weightStep(exercise: Pick<Exercise, "equipment" | "primaryMuscles"> | undefined, weightKg: number): number {
  if (exercise?.equipment === "dumbbell") return 2;
  if (weightKg >= 100 && exercise?.equipment === "barbell" && exercise.primaryMuscles.some((m) => LOWER_BODY.includes(m))) return 5;
  return 2.5;
}

/** Reps to reach at `kg` before `low` reps at the next weight are within reach (Epley). */
export const repsToJump = (low: number, kg: number, nextKg: number): number => Math.min(20, Math.ceil(30 * ((nextKg * (1 + low / 30)) / kg - 1)));

const roundTo = (kg: number, step: number) => Math.round(kg / step) * step;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const signed = (n: number) => `${n > 0 ? "+" : "−"}${formatKg(Math.abs(n))} kg`;
/** Sessions shown with a suggestion. */
const SHOWN = 3;
const EXTRA_REPS = 2;
/** RPE 8 leaves 2 reps, RPE 9 only one. */
const EASY_RPE = 8;
const HARD_RPE = 9;
const total = (s: Session) => s.sets.reduce((n, x) => n + (x.reps ?? 0), 0);

/** The working sets of a plan with one weight, or null for pyramids and drop sets. */
function evenPlan(plan: TargetSet[]): TargetSet[] | null {
  const working = plan.filter((s) => s.setType !== "warmup");
  // The weight of a heavy set is found on the day, see heavy-set.ts.
  if (isHeavyPlan(plan)) return null;
  const weights = new Set(working.map((s) => s.weightKg));
  return working.length && weights.size === 1 && working.every((s) => s.setType !== "dropset") ? working : null;
}

export function nextStep(sessions: Session[], plan: TargetSet[], exercise: Exercise | undefined, tracking: TrackingType, /** The weights there are, when they are few. */ weights: number[] | null = null): NextStep | null {
  const working = evenPlan(plan);
  const last = sessions[0];
  if (!last?.sets.length || !working) return null;
  const base = { tracking, sessions };

  if (tracking === "duration") {
    const need = working.map((s) => ({ low: s.durationSeconds ?? 0, top: s.durationSeconds ?? 0 }));
    const times = last.sets.map((s) => s.durationSeconds ?? 0);
    const best = Math.min(...times);
    if (!best) return null;
    const ok = times.length >= need.length && times.every((t, i) => t >= (need[i]?.low ?? 0));
    const goals = need.map((n) => (ok ? best + 5 : Math.max(best, n.low)));
    return { ...base, need, weightKg: null, goals, kind: ok ? "reps" : "same", change: ok ? "+5 s" : null, reason: ok ? `You held every set for ${formatTime(best)} last time.` : "One more go at the same time." };
  }
  if (tracking !== "weight_reps" && tracking !== "reps_only") return null;
  if (working.some((s) => s.reps == null)) return null;

  const weighted = tracking === "weight_reps";
  const weightKg = weighted ? Math.max(...last.sets.map((s) => s.weightKg ?? 0)) : null;
  if (weighted && !weightKg) return null;
  const heavier = weights?.find((w) => w > (weightKg ?? 0));
  const heaviest = !!weights && heavier === undefined;
  const step = heavier !== undefined ? heavier - weightKg! : weightStep(exercise, weightKg ?? 0);
  // From 8 to 10 kg is a big jump: earn it with extra reps first.
  const bigJump = weighted && !heaviest && step / weightKg! > 0.1;
  const lastRpe = last.sets.at(-1)?.rpe;
  const easy = lastRpe != null && lastRpe <= EASY_RPE;
  const fixed = working.at(-1)!.repsMax == null && !bigJump;
  const jumpReps = (s: TargetSet) => (weights ? Math.max(0, repsToJump(s.reps!, weightKg!, weightKg! + step) - (s.repsMax ?? s.reps!)) : EXTRA_REPS);
  const extra = (i: number) => (bigJump ? jumpReps(working[i]!) : fixed && !easy && i === working.length - 1 ? 1 : 0);
  const need = working.map((s, i) => ({ low: s.reps!, top: (s.repsMax ?? s.reps!) + extra(i) }));
  // A set with less weight than the heaviest one doesn't count towards it.
  const repsOf = (session: Session) => {
    const top = Math.max(...session.sets.map((s) => s.weightKg ?? 0));
    return need.map((_, i) => (weighted && (session.sets[i]?.weightKg ?? 0) < top ? 0 : (session.sets[i]?.reps ?? 0)));
  };
  const reps = repsOf(last);
  const reached = (session: Session, bound: "low" | "top") => repsOf(session).every((n, i) => n >= need[i]![bound]);
  const lows = need.map((n) => n.low);

  // Close to the limit: the same once more. Repeated already, then move on.
  const before = sessions[1];
  const beforeKg = before && Math.max(...before.sets.map((s) => s.weightKg ?? 0));
  const repeated = !!before && (!weighted || beforeKg === weightKg) && total(before) >= total(last);
  const hardest = Math.max(...last.sets.map((s) => s.rpe ?? 0));
  if (hardest >= HARD_RPE && !repeated && reached(last, "low")) {
    return { ...base, need, weightKg, goals: reps, kind: "same", change: null, reason: `Strong work, close to your limit (RPE ${hardest}). Same again, with a little more left in the tank.` };
  }

  // Body weight: one more rep on the set with the fewest.
  if (!weighted) {
    const weakest = reps.lastIndexOf(Math.min(...reps));
    const goals = reps.map((r, i) => (i === weakest ? r + 1 : r));
    return { ...base, need, weightKg, goals, kind: "reps", change: "+1 rep", reason: `You did ${reps.join(", ")} last time. Aim for one more.` };
  }

  if (reached(last, "top") && heaviest) {
    return { ...base, need, weightKg, goals: reps.map((r) => r + 1), kind: "reps", change: "+1 rep", reason: `${formatKg(weightKg)} kg is the heaviest you have here, so go for one more rep.` };
  }
  if (reached(last, "top")) {
    const why = easy ? `All your reps at ${formatKg(weightKg)} kg, with some to spare (RPE ${lastRpe}).` : fixed ? `You had an extra rep in you at ${formatKg(weightKg)} kg.` : `You got all your reps at ${formatKg(weightKg)} kg last time.`;
    return { ...base, need, weightKg: weightKg! + step, goals: lows, kind: "up", change: signed(step), reason: why };
  }
  if (reached(last, "low")) {
    const goals = reps.map((r, i) => Math.min(r + 1, need[i]!.top));
    const more = goals.reduce((n, g, i) => n + Math.max(0, g - reps[i]!), 0);
    const why = bigJump ? `The next step is ${formatKg(weightKg! + step)} kg, a big jump. A few more reps first.` : fixed ? "All your reps. If the last set feels good, add one, and the weight goes up next time." : `You are inside your rep range. At ${need[0]!.top} on every set the weight goes up.`;
    return { ...base, need, weightKg, goals, kind: "reps", change: `+${plural(more, "rep")}`, reason: why };
  }
  if (before && beforeKg === weightKg && !reached(before, "low")) {
    const lighter = weights ? ([...weights].reverse().find((w) => w <= weightKg! * 0.95) ?? weightKg!) : Math.min(roundTo(weightKg! * 0.9, step), weightKg! - step);
    return { ...base, need, weightKg: lighter, goals: lows, kind: "lighter", change: signed(lighter - weightKg!), reason: `${formatKg(weightKg)} kg has been tough twice in a row. A lighter day, then build up past it.` };
  }
  return { ...base, need, weightKg, goals: lows, kind: "same", change: null, reason: `So close at ${formatKg(weightKg)} kg. Same weight again.` };
}

/** A light day at the same share of the heavy weight as in the plan. */
function lightStep(light: Session[], heavy: Session[], plan: TargetSet[], heavyPlan: TargetSet[], exercise: Exercise | undefined): NextStep | null {
  const working = evenPlan(plan);
  if (!working) return null;
  const planned = working[0]?.weightKg;
  const plannedHeavy = evenPlan(heavyPlan)?.[0]?.weightKg;
  const heavyKg = Math.max(0, ...(heavy[0]?.sets ?? []).map((s) => s.weightKg ?? 0));
  if (!planned || !plannedHeavy || !heavyKg || working.some((s) => s.reps == null)) return null;
  const share = planned / plannedHeavy;
  const weightKg = roundTo(heavyKg * share, exercise?.equipment === "dumbbell" ? 2 : 2.5);
  const lastKg = Math.max(0, ...(light[0]?.sets ?? []).map((s) => s.weightKg ?? 0));
  const diff = lastKg ? weightKg - lastKg : 0;
  return {
    kind: "light",
    tracking: "weight_reps",
    weightKg,
    goals: working.map((s) => s.reps!),
    change: diff ? signed(diff) : null,
    reason: `About ${Math.round(share * 20) * 5} % of your last heavy day (${formatKg(heavyKg)} kg). It should feel easy.`,
    sessions: light,
    need: working.map((s) => ({ low: s.reps!, top: s.repsMax ?? s.reps! })),
  };
}

/** Newest first: the last three sessions, and all within the last half year. */
async function sessionsOf(db: LiftlogDB, workouts: Workout[], exerciseId: string, routineId: string): Promise<Session[]> {
  const rows = (await db.workoutExercises.where("exerciseId").equals(exerciseId).toArray()).filter((x) => !x.deletedAt);
  const since = new Date(Date.now() - WINDOW).toISOString();
  const out: Session[] = [];
  for (const w of workouts) {
    if (out.length >= SHOWN && w.startedAt < since) break;
    const id = rows.filter((x) => x.workoutId === w.id && doneFor(w, x, routineId)).at(-1)?.id;
    const sets = id ? (await listSets(db, id)).filter(isWorkingSet) : [];
    if (sets.length) out.push({ startedAt: w.startedAt, sets });
  }
  return out;
}

/** The next step for every exercise of one day of a routine, by exercise id. The user's own data, also for a friend's routine. */
async function stepsFor(db: LiftlogDB, userId: string, full: RoutineFull, day: Variant, goals: ReadonlyMap<string, Goal>): Promise<Map<string, NextStep>> {
  const steps = new Map<string, NextStep>();
  const place = await placeOfRoutine(db, userId, full.routine.id);
  const overrides = await trackingOverrides(db, userId);
  const done = await finishedRoutineWorkouts(db, full.routine.id);
  const on = (v: Variant) => done.filter((w) => (w.variant ?? "heavy") === v);
  for (const { re, targets } of exercisesForVariant(full, day)) {
    const target = targets[day];
    if (!target) continue;
    const exercise = await db.exercises.get(re.exerciseId);
    const tracking = effectiveTracking(exercise, overrides);
    const history = await sessionsOf(db, on(day), re.exerciseId, full.routine.id);
    const sessions = history.slice(0, SHOWN);
    if (day === "light" && re.variant === null && targets.heavy && tracking === "weight_reps") {
      const step = lightStep(sessions, await sessionsOf(db, on("heavy"), re.exerciseId, full.routine.id), plannedSets(target), plannedSets(targets.heavy), exercise);
      if (step) steps.set(re.exerciseId, step);
      continue;
    }
    const step = nextStep(sessions, plannedSets(target), exercise, tracking, weightsAt(place, exercise));
    if (step) steps.set(re.exerciseId, tracking === "weight_reps" ? followGoal(step, goals.get(re.exerciseId) ?? null, history) : step);
  }
  return steps;
}

// The goals are read first in each of these: Dexie's live queries don't see reads that come after
// the `Promise.all` in getRoutineFull, and a changed goal has to show right away.

export async function routineSteps(db: LiftlogDB, userId: string, full: RoutineFull, day: Variant): Promise<Map<string, NextStep>> {
  return stepsFor(db, userId, full, day, await exerciseGoals(db, userId));
}

export async function workoutSteps(db: LiftlogDB, workout: Workout): Promise<Map<string, NextStep>> {
  const goals = await exerciseGoals(db, workout.userId);
  const steps = new Map<string, NextStep>();
  const from = [{ routineId: workout.routineId, variant: workout.variant }, ...(workout.session?.parts ?? [])];
  for (const { routineId, variant } of from) {
    const full = routineId ? await getRoutineFull(db, routineId) : null;
    if (full) for (const [id, step] of await stepsFor(db, workout.userId, full, variant ?? "heavy", goals)) steps.set(id, step);
  }
  return steps;
}

/** The heaviest weight of the last session. */
export const lastKg = (step: NextStep) => Math.max(0, ...(step.sessions[0]?.sets ?? []).map((s) => s.weightKg ?? 0));

/** The step of every exercise that can have a goal, from the routine where it was done last. */
export async function goalSteps(db: LiftlogDB, userId: string): Promise<Map<string, NextStep>> {
  const goals = await exerciseGoals(db, userId);
  const steps = new Map<string, NextStep>();
  // Friends' shared routines too, when the user trains them.
  for (const { id } of await db.routines.filter((r) => !r.deletedAt).toArray()) {
    const full = await getRoutineFull(db, id);
    if (!full) continue;
    for (const day of ["heavy", "light"] as const) {
      for (const [exerciseId, step] of await stepsFor(db, userId, full, day, goals)) {
        const other = steps.get(exerciseId);
        if (step.goal !== undefined && (!other || step.sessions[0]!.startedAt > other.sessions[0]!.startedAt)) steps.set(exerciseId, step);
      }
    }
  }
  return steps;
}

/** "87.5 kg × 5", "14 kg × 12, 12, 11", "10, 9, 9 reps", "1:20". */
export function stepText(step: Pick<NextStep, "tracking" | "weightKg" | "goals">): string {
  const even = step.goals.every((g) => g === step.goals[0]);
  if (step.tracking === "duration") return (even ? step.goals.slice(0, 1) : step.goals).map(formatTime).join(", ");
  const reps = even ? String(step.goals[0]) : step.goals.join(", ");
  return step.weightKg == null ? `${reps} reps` : `${formatKg(step.weightKg)} kg × ${reps}`;
}

/** What the empty fields stand for when following the step: last time's sets with the new numbers. Warm-ups stay. */
export function fillFrom(step: NextStep, sets: WorkoutSet[], previous: (WorkoutSet | undefined)[]): (WorkoutSet | undefined)[] {
  let n = 0;
  return sets.map((s, i) => {
    const p = previous[i];
    if (s.setType === "warmup") return p;
    const goal = step.goals[Math.min(n++, step.goals.length - 1)]!;
    const from = p ?? s;
    return step.tracking === "duration" ? { ...from, durationSeconds: goal } : { ...from, weightKg: step.weightKg, reps: goal };
  });
}
