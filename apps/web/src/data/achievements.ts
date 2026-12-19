import { FALLBACK_ART, type BadgeArtKey, type BadgeTier } from "../badge-art";
import { weekStart, type WorkoutFacts } from "./profile-stats";

/**
 * Achievements are derived, never stored: replaying finished workouts in order
 * tells us what is unlocked and when. Only "which ones has the user already
 * celebrated" is kept (locally) so the unlock animation shows once.
 */

export type AchievementGroup = "workouts" | "streak" | "volume" | "records" | "time" | "variety" | "fun";

export interface AchievementDef {
  id: string;
  group: AchievementGroup;
  /** Illustration key (`badge-art.tsx`). */
  icon: BadgeArtKey;
  /** Medallion metal. */
  tier: BadgeTier;
  title: string;
  description: string;
  /** Target for the progress bar; omitted for one-off achievements. */
  target?: number;
  unit?: "workouts" | "weeks" | "kg" | "records" | "hours" | "exercises";
}

export interface AchievementState extends AchievementDef {
  unlockedAt: string | null;
  /** Progress toward `target` (capped at it). */
  value: number;
}

export const GROUP_LABEL: Record<AchievementGroup, string> = {
  workouts: "Workouts",
  streak: "Week streaks",
  volume: "Total lifted",
  records: "Personal records",
  time: "Time under the bar",
  variety: "Variety",
  fun: "Just for fun",
};

const workoutDefs: AchievementDef[] = [
  { id: "workouts-1", group: "workouts", icon: "party", tier: "bronze", title: "First rep", description: "Finish your first workout", target: 1, unit: "workouts" },
  { id: "workouts-10", group: "workouts", icon: "kettlebell", tier: "bronze", title: "Getting started", description: "Finish 10 workouts", target: 10, unit: "workouts" },
  { id: "workouts-25", group: "workouts", icon: "barbell", tier: "bronze", title: "Regular", description: "Finish 25 workouts", target: 25, unit: "workouts" },
  { id: "workouts-50", group: "workouts", icon: "medal-bronze", tier: "bronze", title: "Half century", description: "Finish 50 workouts", target: 50, unit: "workouts" },
  { id: "workouts-100", group: "workouts", icon: "medal-silver", tier: "silver", title: "Centurion", description: "Finish 100 workouts", target: 100, unit: "workouts" },
  { id: "workouts-250", group: "workouts", icon: "medal-gold", tier: "gold", title: "Lifer", description: "Finish 250 workouts", target: 250, unit: "workouts" },
  { id: "workouts-500", group: "workouts", icon: "crown", tier: "gold", title: "Iron legend", description: "Finish 500 workouts", target: 500, unit: "workouts" },
];

export const streakDefs = (goal: number): AchievementDef[] =>
  [
    [2, "flame", "bronze", "On a roll"],
    [4, "calendar-4", "bronze", "A month strong"],
    [12, "calendar-12", "silver", "Quarter"],
    [26, "bolt", "gold", "Half a year"],
    [52, "trophy", "gold", "Full year"],
  ].map(([n, icon, tier, title]) => ({
    id: `streak-${n}`,
    group: "streak" as const,
    icon: icon as BadgeArtKey,
    tier: tier as BadgeTier,
    title: title as string,
    description: `Hit your weekly goal (${goal} ${goal === 1 ? "workout" : "workouts"}) ${n} weeks in a row`,
    target: n as number,
    unit: "weeks" as const,
  }));

// Rough real-world weights, rounded so the joke lands rather than the decimals.
const volumeDefs: AchievementDef[] = [
  [1_000, "car", "bronze", "Small car", "Lift 1 tonne in total – about a small car"],
  [6_000, "elephant", "bronze", "Elephant", "Lift 6 tonnes in total – about an African elephant"],
  [40_000, "truck", "silver", "Loaded truck", "Lift 40 tonnes in total – about a fully loaded truck"],
  [150_000, "whale", "gold", "Blue whale", "Lift 150 tonnes in total – about a blue whale"],
  [1_000_000, "tower", "gold", "Megaton-ish", "Lift 1,000 tonnes in total"],
].map(([kg, icon, tier, title, description]) => ({
  id: `volume-${kg}`,
  group: "volume" as const,
  icon: icon as BadgeArtKey,
  tier: tier as BadgeTier,
  title: title as string,
  description: description as string,
  target: kg as number,
  unit: "kg" as const,
}));

const recordDefs: AchievementDef[] = [
  { id: "records-1", group: "records", icon: "chart-up", tier: "bronze", title: "New best", description: "Beat your heaviest weight on an exercise", target: 1, unit: "records" },
  { id: "records-10", group: "records", icon: "rocket", tier: "silver", title: "Climbing", description: "Set 10 personal records", target: 10, unit: "records" },
  { id: "records-50", group: "records", icon: "star", tier: "gold", title: "Record breaker", description: "Set 50 personal records", target: 50, unit: "records" },
];

const timeDefs: AchievementDef[] = [
  { id: "hours-10", group: "time", icon: "stopwatch", tier: "bronze", title: "Ten hours", description: "Train for 10 hours in total", target: 10, unit: "hours" },
  { id: "hours-50", group: "time", icon: "hourglass", tier: "silver", title: "Fifty hours", description: "Train for 50 hours in total", target: 50, unit: "hours" },
  { id: "hours-100", group: "time", icon: "clock", tier: "gold", title: "Hundred hours", description: "Train for 100 hours in total", target: 100, unit: "hours" },
];

const varietyDefs: AchievementDef[] = [
  { id: "variety-10", group: "variety", icon: "puzzle", tier: "bronze", title: "Explorer", description: "Train 10 different exercises", target: 10, unit: "exercises" },
  { id: "variety-25", group: "variety", icon: "map", tier: "silver", title: "Well rounded", description: "Train 25 different exercises", target: 25, unit: "exercises" },
  { id: "variety-50", group: "variety", icon: "compass", tier: "gold", title: "Try everything", description: "Train 50 different exercises", target: 50, unit: "exercises" },
];

const funDefs: AchievementDef[] = [
  { id: "early-bird", group: "fun", icon: "sunrise", tier: "silver", title: "Early bird", description: "Start a workout before 7:00" },
  { id: "night-owl", group: "fun", icon: "owl", tier: "silver", title: "Night owl", description: "Start a workout after 21:00" },
  { id: "weekend", group: "fun", icon: "sofa", tier: "silver", title: "No days off", description: "Train on both Saturday and Sunday of the same weekend" },
  { id: "heavy-light", group: "fun", icon: "wave", tier: "silver", title: "Wave rider", description: "Do both the heavy and the light variant of a routine" },
];

export function achievementDefs(goal: number): AchievementDef[] {
  return [...workoutDefs, ...streakDefs(goal), ...volumeDefs, ...recordDefs, ...timeDefs, ...varietyDefs, ...funDefs];
}

const looks = new Map(achievementDefs(1).map((d) => [d.id, { icon: d.icon, tier: d.tier }]));

/**
 * Art and tier for an achievement id, e.g. one in a friend's published summary. Looked up by id
 * rather than trusting the summary's `icon`, which older apps filled with an emoji.
 */
export function achievementLook(id: string): { icon: BadgeArtKey; tier: BadgeTier } {
  return looks.get(id) ?? { icon: FALLBACK_ART, tier: "gold" };
}

/** Replay finished workouts (any order) and report every achievement's state. */
export function computeAchievements(facts: readonly WorkoutFacts[], goal: number): AchievementState[] {
  const defs = achievementDefs(goal);
  const unlocked = new Map<string, string>();
  const progress = new Map<string, number>();
  const sorted = [...facts].sort((a, b) => a.workout.startedAt.localeCompare(b.workout.startedAt));

  let workouts = 0;
  let volume = 0;
  let minutes = 0;
  let records = 0;
  let bestStreak = 0;
  const exercises = new Set<string>();
  const bestKg = new Map<string, number>();
  const perWeek = new Map<number, number>();
  const metWeeks = new Set<number>();
  const weekendDays = new Map<number, Set<number>>();
  const variants = new Map<string, Set<string>>();

  for (const f of sorted) {
    const w = f.workout;
    const start = new Date(w.startedAt);
    const at = w.finishedAt ?? w.startedAt;
    workouts += 1;
    volume += f.volumeKg;
    minutes += f.durationMin;

    for (const [id, kg] of Object.entries(f.bestKgByExercise)) {
      const prev = bestKg.get(id);
      if (prev !== undefined && kg > prev) records += 1;
      if (prev === undefined || kg > prev) bestKg.set(id, kg);
    }
    for (const id of Object.keys(f.bestKgByExercise)) exercises.add(id);

    // Week goal: a week counts once it reaches the goal; streak = consecutive met weeks ending here.
    const wk = weekStart(start).getTime();
    perWeek.set(wk, (perWeek.get(wk) ?? 0) + 1);
    if (perWeek.get(wk)! >= goal && !metWeeks.has(wk)) {
      metWeeks.add(wk);
      let run = 0;
      // Step by calendar days (not ms) so daylight-saving weeks don't break the chain.
      for (const c = new Date(wk); metWeeks.has(c.getTime()); c.setDate(c.getDate() - 7)) run += 1;
      bestStreak = Math.max(bestStreak, run);
    }

    const day = start.getDay();
    if (day === 6 || day === 0) {
      const days = weekendDays.get(wk) ?? new Set<number>();
      days.add(day);
      weekendDays.set(wk, days);
    }
    if (w.routineId && w.variant) {
      const v = variants.get(w.routineId) ?? new Set<string>();
      v.add(w.variant);
      variants.set(w.routineId, v);
    }

    const hour = start.getHours();
    const values: Record<string, number> = {
      workouts,
      weeks: bestStreak,
      kg: volume,
      records,
      hours: minutes / 60,
      exercises: exercises.size,
    };
    for (const d of defs) {
      if (unlocked.has(d.id)) continue;
      let done: boolean;
      if (d.unit) {
        done = values[d.unit]! >= d.target!;
      } else if (d.id === "early-bird") done = hour < 7;
      else if (d.id === "night-owl") done = hour >= 21;
      else if (d.id === "weekend") done = (weekendDays.get(wk)?.size ?? 0) === 2;
      else done = w.routineId !== null && (variants.get(w.routineId)?.size ?? 0) >= 2;
      if (done) unlocked.set(d.id, at);
    }
    for (const d of defs) if (d.unit) progress.set(d.id, values[d.unit]!);
  }

  return defs.map((d) => ({
    ...d,
    unlockedAt: unlocked.get(d.id) ?? null,
    value: d.target ? Math.min(d.target, progress.get(d.id) ?? 0) : unlocked.has(d.id) ? 1 : 0,
  }));
}

/** Unlocked ones, most recent first. */
export function recentlyUnlocked(states: readonly AchievementState[]): AchievementState[] {
  return states.filter((s) => s.unlockedAt).sort((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!));
}

export function formatProgress(s: AchievementState): string {
  const v = s.value;
  switch (s.unit) {
    case "kg": {
      const t = (kg: number) => (s.target! < 10_000 ? (kg / 1000).toFixed(1) : Math.floor(kg / 1000).toLocaleString());
      return `${t(v)} / ${t(s.target!)} t`;
    }
    case "hours":
      return `${Math.floor(v)} / ${s.target} h`;
    default:
      return `${Math.floor(v)} / ${s.target}`;
  }
}
