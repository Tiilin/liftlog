import { formatElapsed, isWorkingSet, type Workout } from "@liftlog/shared";
import { biggestFirst, computeAchievements } from "./achievements";
import { formatDistance, formatRate, inMetres, workoutActivity } from "./activities";
import type { LiftlogDB } from "./db";
import { workoutDetail } from "./history";
import { progressionOn, stepText, workoutSteps } from "./progression";
import { partResult } from "./sessions";
import { trainedMuscles } from "./muscles";
import { weekStart, workoutFacts } from "./profile-stats";
import type { FinishSummary, RewardSummary } from "./rewards";
import { finishedRoutineWorkouts } from "./routines";
import { wodFinish } from "./wods";
import { formatKg, loggedVolume } from "./workout-badges";

/**
 * The full-screen page after Finish (`workout/FinishPage.tsx`). Everything is derived on the phone
 * when the workout is finished and kept in `meta` until Done; nothing is synced. Copy is positive
 * only: a comparison appears only when this workout did better, never when it didn't.
 */

/** The facts that need the workout to be finished already. `rewards` must be computed before finishing. */
export async function finishPageFacts(db: LiftlogDB, workoutId: string, rewards: RewardSummary, weeklyGoal: number): Promise<FinishSummary | null> {
  const workout = await db.workouts.get(workoutId);
  if (!workout?.finishedAt) return null;
  const finished = await db.workouts.where("userId").equals(workout.userId).filter((w) => w.deletedAt === null && w.finishedAt !== null).toArray();
  const week = weekStart(new Date(workout.startedAt)).getTime();
  const facts = await workoutFacts(db, workout.userId);
  const achievements = biggestFirst(computeAchievements(facts, weeklyGoal).filter((a) => a.unlockedAt === workout.finishedAt))
    .map(({ id, title, description }) => ({ id, title, description }));

  const { exercises } = (await workoutDetail(db, workoutId))!;
  const previous = await previousRoutineWorkout(db, workout);
  const logged = await workoutActivity(db, workoutId);

  const steps = (await progressionOn(db)) ? await workoutSteps(db, workout) : new Map<string, never>();
  const next = exercises.flatMap(({ we, exercise }) => {
    const s = steps.get(we.exerciseId);
    return s && s.kind !== "light" ? [{ exercise: exercise?.name ?? "Exercise", goal: stepText(s), change: s.change, up: s.kind === "up" || s.kind === "reps" }] : [];
  });

  return {
    ...rewards,
    next,
    workoutId,
    ready: true,
    volumeKg: await loggedVolume(db, workoutId),
    durationMin: Math.max(0, (Date.parse(workout.finishedAt) - Date.parse(workout.startedAt)) / 60000),
    sets: exercises.reduce((n, e) => n + e.sets.filter(isWorkingSet).length, 0),
    routineName: workout.routineId ? ((await db.routines.get(workout.routineId))?.name ?? null) : null,
    variant: workout.variant,
    workoutNumber: finished.filter((w) => w.startedAt <= workout.startedAt).length,
    weekCount: finished.filter((w) => weekStart(new Date(w.startedAt)).getTime() === week).length,
    weeklyGoal,
    previousVolumeKg: previous ? await loggedVolume(db, previous.id) : null,
    wod: workout.wod?.result ? await wodFinish(db, workout, workout.wod, workout.wod.result) : undefined,
    session: workout.session
      ? { name: workout.session.name, parts: workout.session.parts.filter((p) => p.state === "done").map((p) => ({ kind: p.kind, name: p.name, result: partResult(p, workout, exercises.filter((e) => e.we.partId === p.id).reduce((n, e) => n + e.sets.length, 0)) })) }
      : undefined,
    muscles: logged || !exercises.length ? undefined : trainedMuscles(exercises),
    activity: logged
      ? {
          label: logged.activity.label,
          distance: logged.set.distanceM ? formatDistance(logged.activity, logged.set.distanceM) : null,
          time: formatElapsed((logged.set.durationSeconds ?? 0) * 1000),
          // "/100 m" doesn't fit beside the number, so it goes in the label.
          rate: formatRate(logged.activity, logged.set.distanceM, logged.set.durationSeconds)?.replace(" /100 m", "") ?? null,
          rateLabel: logged.activity.rate === "speed" ? "Speed" : inMetres(logged.activity) ? "Pace /100 m" : "Pace",
        }
      : undefined,
    achievements,
  };
}

/** The last finished workout of the same routine and variant (no variant counts as heavy, like "Previous"). */
async function previousRoutineWorkout(db: LiftlogDB, workout: Workout): Promise<Workout | null> {
  if (!workout.routineId) return null;
  const variant = workout.variant ?? "heavy";
  return (
    (await finishedRoutineWorkouts(db, workout.routineId)).find(
      (w) => w.id !== workout.id && w.startedAt < workout.startedAt && (w.variant ?? "heavy") === variant,
    ) ?? null
  );
}

const MILESTONES = new Set([10, 25]);
const isMilestone = (n: number) => MILESTONES.has(n) || (n >= 50 && n % 50 === 0);

/** Headline: weekly goal reached → new PRs → a round workout number → "Workout done". */
export function finishHeadline(s: FinishSummary): string {
  const goal = s.weeklyGoal ?? 0;
  if (goal > 0 && s.weekCount === goal) return "Weekly goal reached";
  if (s.prs.length) return `${s.prs.length} new ${s.prs.length === 1 ? "PR" : "PRs"}`;
  if (s.wod?.best) return "New best";
  const n = s.workoutNumber ?? 0;
  if (n === 1) return "First workout done";
  if (isMilestone(n)) return `Workout ${n} done`;
  if (s.session) return `${s.session.name} done`;
  if (s.wod) return `${s.wod.name} done`;
  return s.activity ? `${s.activity.label} done` : "Workout done";
}

/** Line under the headline: the routine's name and the workout's number. */
export function finishSubtitle(s: FinishSummary): string {
  const parts: string[] = [];
  if (s.activity) parts.push(s.activity.label);
  if (s.session) parts.push(s.session.name);
  else if (s.wod) parts.push(s.wod.name);
  if (s.routineName && s.routineName !== s.session?.name) parts.push(s.routineName);
  if (s.workoutNumber) parts.push(`Workout ${s.workoutNumber}`);
  return parts.join(" · ");
}

/** "+180 kg (+9 %) vs last heavy day" when this workout lifted more than the last one of its routine and variant; otherwise null. */
export function comparisonLine(s: FinishSummary): string | null {
  const now = s.volumeKg ?? 0;
  const before = s.previousVolumeKg ?? 0;
  if (before <= 0 || now <= before) return null;
  const since = s.variant ? `last ${s.variant} day` : "last time";
  // Whole percent; below 1 % it would read "+0 %", so the kg alone says it.
  const pct = Math.round(((now - before) / before) * 100);
  return `+${formatKg(now - before)}${pct >= 1 ? ` (+${pct} %)` : ""} vs ${since}`;
}

/** Weekly goal ring: how full it is now and just before this workout (0–1), and its label. */
export function weekRing(s: FinishSummary): { before: number; after: number; label: string } | null {
  const goal = s.weeklyGoal ?? 0;
  const count = s.weekCount ?? 0;
  if (goal <= 0 || count <= 0) return null;
  const label = count <= goal ? `${count} of ${goal} this week` : `${count} this week, goal ${goal}`;
  return { before: Math.min(1, (count - 1) / goal), after: Math.min(1, count / goal), label };
}

/** "48 min" or "1 h 12 min". */
export function formatDuration(min: number): string {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
