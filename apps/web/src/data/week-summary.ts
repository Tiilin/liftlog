import type { AchievementState } from "./achievements";
import { muscleDistribution, weekStart, weekStreak, type WorkoutFacts } from "./profile-stats";
import { mergeRecords, type ExerciseRecord } from "./records";

/**
 * "Your week" (`/week`, opened by the Friday summary push). Derived on the phone from finished
 * local workouts. Copy follows the notification rules: lead with what the user did, never
 * mention a missed goal, a broken streak or friends.
 */

export interface WeekSummary {
  start: Date;
  /** Monday of the following week (exclusive). */
  end: Date;
  isCurrent: boolean;
  /** Oldest first. */
  workouts: WorkoutFacts[];
  minutes: number;
  volumeKg: number;
  reps: number;
  /** The week's personal records, one entry per exercise (the subline counts one per exercise and workout). */
  prs: ExerciseRecord[];
  goal: number;
  goalMet: boolean;
  /** Weeks in a row meeting the goal, up to this week; only set when this week's goal is met. */
  streak: number;
  badges: AchievementState[];
  /** Top muscles by working sets. */
  muscles: [string, number][];
  headline: string;
  subline: string;
}

/** Monday of the week `offset` weeks before the one containing `now`. */
export function weekStartBefore(now: Date, offset: number): Date {
  const d = weekStart(now);
  d.setDate(d.getDate() - 7 * offset);
  return d;
}

export function summarizeWeek(facts: readonly WorkoutFacts[], achievements: readonly AchievementState[], goal: number, start: Date, now: Date): WeekSummary {
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const inWeek = (iso: string) => {
    const t = Date.parse(iso);
    return t >= start.getTime() && t < end.getTime();
  };
  const oldestFirst = [...facts].sort((a, b) => a.workout.startedAt.localeCompare(b.workout.startedAt));
  const workouts = oldestFirst.filter((f) => inWeek(f.workout.startedAt));

  const prs = new Map<string, ExerciseRecord>();
  for (const r of workouts.flatMap((f) => f.records)) {
    const earlier = prs.get(r.exerciseId);
    prs.set(r.exerciseId, earlier ? mergeRecords(earlier, r) : r);
  }
  const prCount = workouts.reduce((a, f) => a + f.records.length, 0);

  const n = workouts.length;
  const goalMet = n >= goal;
  const streak = goalMet ? weekStreak([...facts], start, goal) : 0;
  const isCurrent = weekStart(now).getTime() === start.getTime();

  let headline: string;
  let subline: string;
  if (n === 0) {
    headline = isCurrent ? "A fresh week ahead" : "A rest week";
    subline = isCurrent ? "Whenever you're ready, your next session is waiting. You've got this." : "Rest is part of training too.";
  } else {
    headline = `${n} workout${n === 1 ? "" : "s"} ${isCurrent ? "this week" : "that week"}`;
    subline = goalMet
      ? streak >= 2
        ? `Weekly goal reached – ${streak} weeks in a row`
        : "Weekly goal reached"
      : prCount
        ? `${prCount} new personal record${prCount === 1 ? "" : "s"}`
        : "Every session counts. Nice work!";
  }

  return {
    start,
    end,
    isCurrent,
    workouts,
    minutes: workouts.reduce((a, f) => a + f.durationMin, 0),
    volumeKg: workouts.reduce((a, f) => a + f.volumeKg, 0),
    reps: workouts.reduce((a, f) => a + f.reps, 0),
    prs: [...prs.values()],
    goal,
    goalMet,
    streak,
    badges: achievements.filter((a) => a.unlockedAt && inWeek(a.unlockedAt)).sort((a, b) => a.unlockedAt!.localeCompare(b.unlockedAt!)),
    muscles: muscleDistribution(workouts, start).slice(0, 5),
    headline,
    subline,
  };
}
