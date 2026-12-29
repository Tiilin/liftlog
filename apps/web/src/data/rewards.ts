import { PART_KINDS, MUSCLE_GROUPS, formatClock, formatKg, VARIANTS, type MetricId, type TrackingType, type Workout, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import { z } from "zod";
import { activityFor, inMetres } from "./activities";
import type { LiftlogDB } from "./db";
import { exerciseHistory } from "./history";
import { json, localSetting } from "./local-setting";
import { beatenMetrics, bestsFrom, raiseBests, type Bests } from "./records";
import { previousForWorkout } from "./routines";
import { effectiveTracking, trackingOverrides } from "./tracking";
import { listSets, listWorkoutExercises } from "./workouts";

/**
 * Rewards while logging (derived, nothing stored):
 * - "beat last time": a completed set beats the matching `previous` set (progressive overload)
 * - "PR": a completed set beats the all-time best for the exercise (defined in `records.ts`)
 * A PR replaces the smaller beat-last-time reward.
 */
export type Reward = { kind: "beat"; label: string } | { kind: "pr"; metrics: MetricId[]; label: string };

const isWarmup = (s: WorkoutSet | undefined) => s?.setType === "warmup";
const kg = (n: number) => `${formatKg(n)} kg`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The "↑ +2.5 kg"-style label when `set` beats `previous`, otherwise null. `metres`: a swim, so "+100 m" instead of "+0.1 km". */
export function beatsPrevious(set: WorkoutSet, previous: WorkoutSet | undefined, tracking: TrackingType, metres = false): string | null {
  if (!previous || !set.completedAt || isWarmup(set) || isWarmup(previous)) return null;
  const gt = (a: number | null, b: number | null) => a != null && b != null && a > b;
  const gte = (a: number | null, b: number | null) => a != null && b != null && a >= b;

  switch (tracking) {
    case "weight_reps": {
      // Bodyweight-style sets may leave weight empty: treat that as 0 on both sides.
      const w = set.weightKg ?? 0;
      const pw = previous.weightKg ?? 0;
      const moreWeight = w > pw && gte(set.reps, previous.reps);
      const moreReps = gt(set.reps, previous.reps) && w >= pw;
      if (!moreWeight && !moreReps) return null;
      const parts: string[] = [];
      if (w > pw) parts.push(`+${kg(w - pw)}`);
      if (gt(set.reps, previous.reps)) parts.push(`+${plural(set.reps! - previous.reps!, "rep")}`);
      return parts.join(" · ");
    }
    case "reps_only":
      return gt(set.reps, previous.reps) ? `+${plural(set.reps! - previous.reps!, "rep")}` : null;
    case "duration":
      return gt(set.durationSeconds, previous.durationSeconds) ? `+${formatClock(set.durationSeconds! - previous.durationSeconds!)}` : null;
    case "distance_duration": {
      if (gt(set.distanceM, previous.distanceM)) {
        const more = Math.round(set.distanceM! - previous.distanceM!);
        return metres ? `+${more.toLocaleString()} m` : `+${more / 1000} km`;
      }
      if (set.distanceM != null && set.distanceM === previous.distanceM && gt(previous.durationSeconds, set.durationSeconds) && set.durationSeconds! > 0) {
        return `−${formatClock(previous.durationSeconds! - set.durationSeconds!)}`;
      }
      return null;
    }
    case "weight_distance": {
      // Heavier over at least the same distance, or further with at least the same load.
      const w = set.weightKg ?? 0;
      const pw = previous.weightKg ?? 0;
      const moreWeight = w > pw && gte(set.distanceM, previous.distanceM);
      const further = gt(set.distanceM, previous.distanceM) && w >= pw;
      if (!moreWeight && !further) return null;
      const parts: string[] = [];
      if (w > pw) parts.push(`+${kg(w - pw)}`);
      if (gt(set.distanceM, previous.distanceM)) parts.push(`+${Math.round((set.distanceM! - previous.distanceM!) * 10) / 10} m`);
      return parts.join(" · ");
    }
  }
}

export async function exerciseBests(db: LiftlogDB, userId: string, exerciseId: string, tracking: TrackingType): Promise<Bests> {
  return bestsFrom(await exerciseHistory(db, userId, exerciseId), tracking);
}

/**
 * Rewards for one exercise's sets in the current workout, keyed by set id.
 * `previous[i]` matches `sets[i]` (as on screen). A set is a PR when it beats the all-time best and
 * every set completed before it in this workout, so the bar keeps rising within a session.
 * Nothing counts as a PR for an exercise without history (there is nothing to beat yet).
 */
export function rewardsFor(sets: WorkoutSet[], previous: (WorkoutSet | undefined)[], tracking: TrackingType, bests: Bests, metres = false): Map<string, Reward> {
  const out = new Map<string, Reward>();
  let running = bests;
  const order = sets
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.completedAt && !isWarmup(s))
    .sort((a, b) => a.s.completedAt!.localeCompare(b.s.completedAt!) || a.i - b.i);

  for (const { s, i } of order) {
    const now = bestsFrom([{ sets: [s] }], tracking);
    const beaten = beatenMetrics(now, running, tracking);
    if (beaten.length) {
      running = raiseBests(running, now);
      out.set(s.id, { kind: "pr", metrics: beaten.map((m) => m.id), label: beaten.map((m) => m.label).join(" · ") });
      continue;
    }
    const beat = beatsPrevious(s, previous[i], tracking, metres);
    if (beat) out.set(s.id, { kind: "beat", label: beat });
  }
  return out;
}

export interface RewardSummary {
  beat: { exercise: string; label: string }[];
  prs: { exercise: string; label: string }[];
}

/** "4 sets beat last time · 1 new PR", or null when there is nothing to celebrate. */
export function summaryLine(s: RewardSummary): string | null {
  const parts: string[] = [];
  if (s.beat.length) parts.push(`${plural(s.beat.length, "set")} beat last time`);
  if (s.prs.length) parts.push(`${s.prs.length} new ${s.prs.length === 1 ? "PR" : "PRs"}`);
  return parts.length ? parts.join(" · ") : null;
}

/** Rewards across a whole workout (for the finish page): PRs once per exercise. Call before finishing it. */
export async function workoutRewards(db: LiftlogDB, workout: Workout): Promise<RewardSummary> {
  const overrides = await trackingOverrides(db, workout.userId);
  const summary: RewardSummary = { beat: [], prs: [] };
  const prs = new Map<string, { exercise: string; labels: Set<string> }>();
  const wes: WorkoutExercise[] = await listWorkoutExercises(db, workout.id);
  for (const we of wes) {
    const exercise = await db.exercises.get(we.exerciseId);
    const tracking = effectiveTracking(exercise, overrides);
    const sets = await listSets(db, we.id);
    const previous = await previousForWorkout(db, workout, we.exerciseId, we.partId);
    const bests = await exerciseBests(db, workout.userId, we.exerciseId, tracking);
    const name = exercise?.name ?? "Exercise";
    const activity = activityFor(exercise);
    const rewards = rewardsFor(sets, previous, tracking, bests, activity !== null && inMetres(activity));
    for (const s of sets) {
      const r = rewards.get(s.id);
      if (r?.kind === "pr") {
        const pr = prs.get(we.exerciseId) ?? { exercise: name, labels: new Set() };
        for (const label of r.label.split(" · ")) pr.labels.add(label);
        prs.set(we.exerciseId, pr);
      } else if (r) summary.beat.push({ exercise: name, label: r.label });
    }
  }
  summary.prs = [...prs.values()].map((p) => ({ exercise: p.exercise, label: [...p.labels].join(" · ") }));
  return summary;
}

const line = z.object({ exercise: z.string(), label: z.string() });
// Fields after volumeKg are optional so a summary saved by an older build still reads.
const finishSummarySchema = z.object({
  workoutId: z.string(),
  beat: z.array(line),
  prs: z.array(line),
  /** False while the finish page facts are still being worked out (saved early so the achievement popup waits). */
  ready: z.boolean().optional(),
  /** The workout's volume, for its "total lifted" badge (`workout-badges.ts`). */
  volumeKg: z.number().optional(),
  durationMin: z.number().optional(),
  /** Completed working sets. */
  sets: z.number().optional(),
  routineName: z.string().nullable().optional(),
  variant: z.enum(VARIANTS).nullable().optional(),
  /** This workout's number among all finished workouts (1 = the first). */
  workoutNumber: z.number().optional(),
  /** Finished workouts in this workout's week, itself included, and the weekly goal at the time. */
  weekCount: z.number().optional(),
  weeklyGoal: z.number().optional(),
  /** Volume of the previous finished workout of the same routine and variant, if any. */
  previousVolumeKg: z.number().nullable().optional(),
  /** A run or ride: shown with its distance and pace or speed instead of sets and muscles. */
  activity: z.object({ label: z.string(), distance: z.string().nullable(), time: z.string(), rate: z.string().nullable(), rateLabel: z.string() }).optional(),
  /** A workout of the day: its result, and how much better it went than the best before. */
  wod: z.object({ name: z.string(), day: z.string().nullable(), stats: z.array(z.tuple([z.string(), z.string()])), best: z.boolean(), compare: z.string().nullable() }).optional(),
  /** A session made of parts: what was done, in order. */
  session: z.object({ name: z.string(), parts: z.array(z.object({ kind: z.enum(PART_KINDS), name: z.string(), result: z.string() })) }).optional(),
  /** Muscles trained in this workout, for the muscle map. */
  muscles: z.object({ primary: z.array(z.enum(MUSCLE_GROUPS)), secondary: z.array(z.enum(MUSCLE_GROUPS)) }).optional(),
  /** What to aim for the next time this day comes up (smart progression). */
  next: z.array(z.object({ exercise: z.string(), goal: z.string(), change: z.string().nullable(), up: z.boolean() })).optional(),
  /** Achievements this workout unlocked; shown on the finish page instead of the popup. */
  achievements: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })).optional(),
});

/** What the full-screen finish page shows (`workout/FinishPage.tsx`). */
export type FinishSummary = z.infer<typeof finishSummarySchema>;

/** Kept locally (never synced) until Done, so the Workout tab can show the finish page. */
export const lastSummary = localSetting<FinishSummary, null>("rewards.lastSummary", null, json(finishSummarySchema));

export const saveFinishSummary = (db: LiftlogDB, summary: FinishSummary) => lastSummary.set(summary, db);
export const getFinishSummary = (db: LiftlogDB): Promise<FinishSummary | null> => lastSummary.get(db);
export const dismissFinishSummary = (db: LiftlogDB) => lastSummary.clear(db);
