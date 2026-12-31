import type { GoalSport, RaceGoal, TrainingProfile } from "@liftlog/shared";
import type { WorkoutFacts } from "./profile-stats";
import { weekStart } from "./profile-stats";
import { sportOf } from "./training-profile";

/**
 * The way to a race or a distance with a date (issue #219), counted backwards from the day: build
 * up, get closer to the real thing, ease off, the day itself and easy weeks after it. Worked out
 * from the goal and what has been done, never stored, so a missed week changes the plan by itself.
 */

export const GOAL_PHASES = ["wait", "build", "close", "ease", "race", "after"] as const;
export type GoalPhase = (typeof GOAL_PHASES)[number];

export interface GoalWeek {
  /** The Monday, YYYY-MM-DD. */
  monday: string;
  phase: GoalPhase;
  /** An easier week in between. */
  easy: boolean;
  /** The longest session of the week, in metres. */
  longM: number;
}
export interface GoalPlan {
  goal: RaceGoal;
  /** From the week the plan starts to the last easy one after the day. */
  weeks: GoalWeek[];
  /** Before the plan starts: the first Monday of it. */
  startsOn: string;
  /** The longest session it leads up to. */
  peakM: number;
  /** Whether that is long enough to finish well. */
  enough: boolean;
  /** Already used to going far enough, so there is nothing to build up. */
  steady: boolean;
}

const DAY = 86_400_000;
const at = (day: string) => new Date(`${day}T12:00:00`);
export const dayKey = (d: Date) => d.toLocaleDateString("sv-SE");
export const mondayOf = (day: string) => dayKey(weekStart(at(day)));
export const addDays = (day: string, n: number) => {
  const d = at(day);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
export const daysBetween = (a: string, b: string) => Math.round((at(b).getTime() - at(a).getTime()) / DAY);
const weeksBetween = (a: string, b: string) => Math.round(daysBetween(a, b) / 7);

export const DISTANCES: Record<GoalSport, { m: number; label: string; about: string }[]> = {
  running: [
    { m: 5_000, label: "5 km", about: "A good first one" },
    { m: 10_000, label: "10 km", about: "An hour or so for many" },
    { m: 21_098, label: "Half marathon", about: "21.1 km" },
    { m: 42_195, label: "Marathon", about: "42.2 km" },
  ],
  cycling: [
    { m: 50_000, label: "50 km", about: "A long morning" },
    { m: 100_000, label: "100 km", about: "A day out" },
    { m: 150_000, label: "150 km", about: "Most of a day" },
    { m: 315_000, label: "315 km", about: "As far as Vätternrundan" },
  ],
  swimming: [
    { m: 1_000, label: "1 km", about: "40 lengths of a 25 m pool" },
    { m: 2_000, label: "2 km", about: "80 lengths of a 25 m pool" },
    { m: 3_000, label: "3 km", about: "As far as Vansbrosimningen" },
  ],
  skiing: [
    { m: 30_000, label: "30 km", about: "As far as Kortvasan" },
    { m: 45_000, label: "45 km", about: "Half of Vasaloppet" },
    { m: 90_000, label: "90 km", about: "As far as Vasaloppet" },
  ],
};
/** The longest that can be typed in. */
export const MAX_GOAL_KM: Record<GoalSport, number> = { running: 100, cycling: 600, swimming: 25, skiing: 220 };

/** Race length in km: longest session before it, the least that will do, weeks of ease before the race week, and weeks the plan is worth starting. */
type Anchor = [km: number, peak: number, least: number, ease: number, weeks: number];
const ANCHORS: Record<GoalSport, Anchor[]> = {
  running: [[0, 1, 0.5, 0, 6], [5, 7, 4, 0, 8], [10, 13, 7.5, 1, 10], [21.1, 18, 15, 1, 14], [42.2, 31, 26, 2, 20], [100, 48, 38, 2, 26]],
  cycling: [[0, 5, 3, 0, 6], [50, 45, 30, 0, 8], [100, 80, 60, 1, 12], [150, 110, 85, 2, 16], [315, 190, 140, 2, 24], [600, 260, 190, 2, 28]],
  swimming: [[0, 0.3, 0.2, 0, 6], [1, 1.2, 0.7, 0, 8], [2, 2.2, 1.4, 1, 10], [3, 3, 2.1, 1, 12], [10, 8, 6, 2, 20], [25, 16, 12, 2, 26]],
  skiing: [[0, 3, 2, 0, 6], [30, 28, 18, 1, 10], [45, 38, 27, 1, 14], [90, 60, 42, 2, 22], [220, 95, 70, 2, 28]],
};
function needs(goal: Pick<RaceGoal, "sport" | "distanceM">) {
  const km = goal.distanceM / 1000;
  const list = ANCHORS[goal.sport];
  const i = Math.max(1, list.findIndex((a) => a[0] >= km) < 0 ? list.length - 1 : list.findIndex((a) => a[0] >= km));
  const [a, b] = [list[i - 1]!, list[i]!];
  const share = Math.min(1, (km - a[0]) / (b[0] - a[0]));
  const mid = (n: 1 | 2 | 3 | 4) => a[n] + (b[n] - a[n]) * share;
  return { peakM: mid(1) * 1000, leastM: mid(2) * 1000, ease: Math.round(mid(3)), weeks: Math.round(mid(4)), after: km >= list[3]![0] ? 2 : 1 };
}

/**
 * A run more than 10 % longer than the longest of the last 30 days came with more injuries in 5,200
 * runners (Frandsen et al. 2025, PMC12421110). Nobody has studied it for the others, so they get the same.
 * What every rule here builds on, and which are only judgement: plan-evidence.ts.
 */
const GROWTH = 1.1;
/** Setting a goal early gives a slower build-up, up to this much longer than what is needed. */
const EARLY = 1.6;
const EASY_EVERY = 4;
const EASY_SHARE = 0.7;
/** The last weeks before easing off are spent on what the day will be like. */
const MOST_CLOSE = 5;

/** What to start from without anything done lately. */
const FROM: Record<GoalSport, number> = { running: 3_000, cycling: 15_000, swimming: 400, skiing: 6_000 };
export const startFrom = (sport: GoalSport, recentM: number) => Math.max(recentM, FROM[sport]);

const step = (sport: GoalSport) => (sport === "running" ? 500 : sport === "swimming" ? 100 : 1000);
export const roundM = (sport: GoalSport, m: number) => Math.max(step(sport), Math.floor(m / step(sport) + 0.05) * step(sport));

/** The longest session in the sport in the `days` before `day`, in metres or seconds. */
export function longestBefore(facts: readonly WorkoutFacts[], sport: GoalSport, day: string, days = 30, what: "distanceM" | "durationSeconds" = "distanceM"): number {
  const end = at(day).getTime(), from = end - days * DAY;
  return Math.max(0, ...facts.filter((f) => sportOf(f) === sport && Date.parse(f.workout.startedAt) >= from && Date.parse(f.workout.startedAt) <= end).map((f) => f.logged?.set[what] ?? 0));
}

/** What to go on from: the last month, or half of what was done the months before when there was a break. */
export const footing = (facts: readonly WorkoutFacts[], sport: GoalSport, day: string) => Math.max(longestBefore(facts, sport, day), longestBefore(facts, sport, day, 100) / 2);

/** The long session of `n` weeks in a row that lead up to `peakM`, never growing faster than is kind to the body. */
function growth(sport: GoalSport, fromM: number, peakM: number, n: number): { m: number; easy: boolean }[] {
  // Counted from the end, so the last week before easing off is never an easy one.
  const easyAt = (i: number) => n - 1 - i > 0 && (n - 1 - i) % EASY_EVERY === EASY_EVERY - 1 && i > 0;
  const grows = Array.from({ length: n }, (_, i) => i).filter((i) => !easyAt(i)).length;
  const by = Math.min(GROWTH, Math.max(1, (peakM / fromM) ** (1 / Math.max(1, grows))));
  let best = Math.min(fromM, peakM * 1.15);
  return Array.from({ length: n }, (_, i) => {
    if (easyAt(i)) return { m: best * EASY_SHARE, easy: true };
    best *= by;
    return { m: best, easy: false };
  });
}

/** `loggedM`: the longest of the last 30 days, so what was missed or done extra moves the rest of the plan. */
export function goalPlan(goal: RaceGoal, today: string, loggedM = 0): GoalPlan {
  // What it started from may have been told instead of logged, and still counts for its 30 days.
  const recentM = daysBetween(goal.createdOn, today) <= 30 ? Math.max(loggedM, goal.startM) : loggedM;
  const { peakM, leastM, ease, weeks, after } = needs(goal);
  const raceMonday = mondayOf(goal.date);
  const setMonday = mondayOf(goal.createdOn);
  // A far-off day doesn't need a plan yet, unless there is a long way to go.
  const slow = Math.ceil((Math.log(peakM / Math.max(goal.startM, 1)) / Math.log(GROWTH)) * (EASY_EVERY / (EASY_EVERY - 1))) + ease;
  const from = addDays(raceMonday, -7 * Math.max(Math.round(weeks * EARLY), slow));
  const startsOn = from > setMonday ? from : setMonday;
  const before = Math.max(0, weeksBetween(startsOn, raceMonday));
  const eased = Math.min(ease, Math.max(0, before - 1));
  const building = before - eased;
  const close = Math.min(MOST_CLOSE, Math.floor(building / 2));

  const plan = growth(goal.sport, goal.startM, peakM, building);
  const now = weeksBetween(startsOn, mondayOf(today));
  // Behind or ahead of the plan by more than a week's worth: the rest is made again from here.
  if (now > 0 && now < building) {
    const planned = Math.max(...plan.slice(0, now).map((w) => w.m));
    if (Math.abs(recentM - planned) > planned * 0.08) {
      const rest = growth(goal.sport, Math.max(recentM, FROM[goal.sport]), peakM, building - now);
      plan.splice(now, building - now, ...rest);
    }
  }
  const top = Math.max(now <= 0 ? goal.startM : 0, ...plan.slice(Math.max(0, now)).map((w) => w.m), now >= building ? recentM : 0);
  const longest = Math.max(...plan.map((w) => w.m), goal.startM);
  const week = (i: number, phase: GoalPhase, m: number, easy = false): GoalWeek => ({ monday: addDays(startsOn, 7 * i), phase, easy, longM: phase === "race" ? goal.distanceM : roundM(goal.sport, m) });
  return {
    goal,
    startsOn,
    peakM: roundM(goal.sport, longest),
    steady: goal.startM >= peakM,
    enough: top >= leastM * 0.98,
    weeks: [
      ...plan.map((w, i) => week(i, i < building - close ? "build" : "close", w.m, w.easy)),
      ...Array.from({ length: eased }, (_, i) => week(building + i, "ease", longest * (eased - i === 2 ? 0.55 : 0.45))),
      week(before, "race", 0),
      ...Array.from({ length: after }, (_, i) => week(before + 1 + i, "after", longest * (i ? 0.4 : 0.25))),
    ],
  };
}

export const weekOf = (plan: GoalPlan, today: string): GoalWeek | null => plan.weeks.find((w) => w.monday === mondayOf(today)) ?? null;
export const weeksLeft = (goal: Pick<RaceGoal, "date">, today: string) => Math.max(0, weeksBetween(mondayOf(today), mondayOf(goal.date)));

/** What to do about a day that is too close: a distance that can be done by then, and when this one could be. */
export function kinder(goal: RaceGoal, today: string, fits: (date: string) => boolean = () => true): { shorter: { m: number; label: string } | null; later: string | null } {
  const ok = (g: RaceGoal) => goalPlan({ ...g, createdOn: today }, today).enough;
  const shorter = DISTANCES[goal.sport].filter((d) => d.m < goal.distanceM && ok({ ...goal, distanceM: d.m })).at(-1) ?? null;
  let later: string | null = null;
  for (let w = 1; w <= 104 && !later; w++) if (fits(addDays(goal.date, 7 * w)) && ok({ ...goal, date: addDays(goal.date, 7 * w) })) later = addDays(goal.date, 7 * w);
  // Out of season until next winter: then the same weekend a year later, when the race is on again.
  if (later && daysBetween(goal.date, later) > 120 && fits(addDays(goal.date, 364))) later = addDays(goal.date, 364);
  return { shorter, later };
}

/**
 * Finishing time from a run lately, with Riegel's formula. Only for running, where the course matters least, and
 * only up to a half marathon: for a marathon it was 10 minutes or more too fast for half of the runners
 * (Vickers & Vertosick 2016, PMC5000509).
 */
export function likelySeconds(facts: readonly WorkoutFacts[], goal: Pick<RaceGoal, "sport" | "distanceM">, today: string): number | null {
  if (goal.sport !== "running" || goal.distanceM > 21_100) return null;
  const since = at(today).getTime() - 60 * DAY;
  const all = facts.flatMap((f) => {
    const { distanceM: m, durationSeconds: s } = f.logged?.set ?? {};
    return f.logged?.activity.slug === "Running_Outdoor" && Date.parse(f.workout.startedAt) >= since && m && s && m >= 3000 ? [s * (goal.distanceM / m) ** 1.06] : [];
  });
  return all.length ? Math.round(Math.min(...all) / 60) * 60 : null;
}

/** The goal the plan is made for: the first that hasn't been, or is still being recovered from. */
export function currentGoal(profile: Pick<TrainingProfile, "goals"> | null | undefined, today: string): RaceGoal | null {
  const goals = profile?.goals ?? [];
  // Easy weeks belong to the race that was, until they are over.
  const resting = goals.find((g) => g.date <= today && today < addDays(mondayOf(g.date), 7 * (1 + needs(g).after)));
  return resting ?? goals.find((g) => !g.result && g.date >= today) ?? null;
}
/** A day that has been and nothing was said about yet. */
export const askAbout = (profile: Pick<TrainingProfile, "goals"> | null | undefined, today: string): RaceGoal | null => (profile?.goals ?? []).find((g) => !g.result && g.date <= today) ?? null;
/** Whether a workout is the race: its sport, on the day, and about as far. */
export const isRace = (goal: RaceGoal, f: WorkoutFacts) => sportOf(f) === goal.sport && dayKey(new Date(f.workout.startedAt)) === goal.date && (f.logged?.set.distanceM ?? 0) >= goal.distanceM * 0.9;

/** Every change to the goals goes through here: the ones to come first, in the order they matter. */
export const withGoal = (goals: readonly RaceGoal[] | undefined, goal: RaceGoal, first: boolean): RaceGoal[] => {
  const rest = (goals ?? []).filter((g) => g.id !== goal.id);
  return first ? [goal, ...rest] : [...rest, goal];
};
