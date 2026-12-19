import { metricsFor, type MetricDef, type MetricId, type TrackingType, type Workout, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { exerciseHistory } from "./history";
import { previousForWorkout } from "./routines";
import { workoutVolumeTier } from "./workout-badges";
import { effectiveTracking, trackingOverrides } from "./tracking";
import { listSets, listWorkoutExercises } from "./workouts";

/**
 * Rewards while logging (derived, nothing stored):
 * - "beat last time": a completed set beats the matching `previous` set (progressive overload)
 * - "PR": a completed set beats the all-time best for the exercise on a per-set history metric
 * A PR replaces the smaller beat-last-time reward.
 */
export type Reward = { kind: "beat"; label: string } | { kind: "pr"; metrics: MetricId[]; label: string };

const isWarmup = (s: WorkoutSet | undefined) => s?.setType === "warmup";
const kg = (n: number) => `${Math.round(n * 100) / 100} kg`;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The "↑ +2.5 kg"-style label when `set` beats `previous`, otherwise null. */
export function beatsPrevious(set: WorkoutSet, previous: WorkoutSet | undefined, tracking: TrackingType): string | null {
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
      return gt(set.durationSeconds, previous.durationSeconds) ? `+${clock(set.durationSeconds! - previous.durationSeconds!)}` : null;
    case "distance_duration": {
      if (gt(set.distanceM, previous.distanceM)) return `+${Math.round(set.distanceM! - previous.distanceM!) / 1000} km`;
      if (set.distanceM != null && set.distanceM === previous.distanceM && gt(previous.durationSeconds, set.durationSeconds) && set.durationSeconds! > 0) {
        return `−${clock(previous.durationSeconds! - set.durationSeconds!)}`;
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

/**
 * History metrics that are a best *single set* (so one set can beat them), per tracking type.
 * Same definitions as the history charts (`metricsFor`); totals like session volume are left out.
 */
const PER_SET: Partial<Record<MetricId, true>> = { e1rm: true, heaviest: true, bestSetVolume: true, bestReps: true, longest: true, heaviestCarry: true, longestCarry: true };
export function recordMetrics(tracking: TrackingType): MetricDef[] {
  return metricsFor(tracking).filter((m) => PER_SET[m.id]);
}

export type Bests = Partial<Record<MetricId, number>>;

/** All-time bests from finished sessions (all variants). Empty when the exercise has no history. */
export function bestsFrom(sessions: { sets: WorkoutSet[] }[], tracking: TrackingType): Bests {
  const all = sessions.flatMap((s) => s.sets);
  const out: Bests = {};
  for (const m of recordMetrics(tracking)) {
    const v = m.compute(all);
    if (v != null) out[m.id] = v;
  }
  return out;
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
export function rewardsFor(sets: WorkoutSet[], previous: (WorkoutSet | undefined)[], tracking: TrackingType, bests: Bests): Map<string, Reward> {
  const out = new Map<string, Reward>();
  const metrics = recordMetrics(tracking).filter((m) => bests[m.id] != null);
  const running: Bests = { ...bests };
  const order = sets
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.completedAt && !isWarmup(s))
    .sort((a, b) => a.s.completedAt!.localeCompare(b.s.completedAt!) || a.i - b.i);

  for (const { s, i } of order) {
    const beaten: MetricId[] = [];
    for (const m of metrics) {
      const v = m.compute([s]);
      if (v != null && v > running[m.id]!) {
        beaten.push(m.id);
        running[m.id] = v;
      }
    }
    if (beaten.length) {
      out.set(s.id, { kind: "pr", metrics: beaten, label: beaten.map((id) => metrics.find((m) => m.id === id)!.label).join(" · ") });
      continue;
    }
    const beat = beatsPrevious(s, previous[i], tracking);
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

/** Rewards across a whole workout (for the finished-workout summary). Call before finishing it. */
export async function workoutRewards(db: LiftlogDB, workout: Workout): Promise<RewardSummary> {
  const overrides = await trackingOverrides(db, workout.userId);
  const summary: RewardSummary = { beat: [], prs: [] };
  const wes: WorkoutExercise[] = await listWorkoutExercises(db, workout.id);
  for (const we of wes) {
    const exercise = await db.exercises.get(we.exerciseId);
    const tracking = effectiveTracking(exercise, overrides);
    const sets = await listSets(db, we.id);
    const previous = await previousForWorkout(db, workout, we.exerciseId);
    const bests = await exerciseBests(db, workout.userId, we.exerciseId, tracking);
    const name = exercise?.name ?? "Exercise";
    const rewards = rewardsFor(sets, previous, tracking, bests);
    for (const s of sets) {
      const r = rewards.get(s.id);
      if (r?.kind === "pr") summary.prs.push({ exercise: name, label: r.label });
      else if (r) summary.beat.push({ exercise: name, label: r.label });
    }
  }
  return summary;
}

const SUMMARY_KEY = "rewards.lastSummary";

export interface FinishSummary extends RewardSummary {
  workoutId: string;
  /** The workout's volume, for its "total lifted" badge (`workout-badges.ts`). */
  volumeKg?: number;
}

/** Kept locally (never synced) until dismissed, so the Workout tab can show it after finishing. */
export async function saveFinishSummary(db: LiftlogDB, workoutId: string, summary: RewardSummary, volumeKg = 0) {
  if (!summaryLine(summary) && !workoutVolumeTier(volumeKg)) return db.meta.delete(SUMMARY_KEY);
  await db.meta.put({ key: SUMMARY_KEY, value: JSON.stringify({ workoutId, ...summary, volumeKg }) });
}

export async function getFinishSummary(db: LiftlogDB): Promise<FinishSummary | null> {
  const raw = (await db.meta.get(SUMMARY_KEY))?.value;
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as FinishSummary;
    return Array.isArray(v.beat) && Array.isArray(v.prs) ? v : null;
  } catch {
    return null;
  }
}

export async function dismissFinishSummary(db: LiftlogDB) {
  await db.meta.delete(SUMMARY_KEY);
}
