import { isoWeek, type ProfileSummary, type Wood } from "@liftlog/shared";
import { weekStart, type WorkoutFacts } from "./profile-stats";
import { sportOf } from "./training-profile";

/** One week of a tree. */
export interface TreeRing {
  start: Date;
  workouts: number;
  /** Workouts by the wood they became. */
  woods: Partial<Record<Wood, number>>;
  minutes: number;
  volumeKg: number;
  records: number;
}

/** A year of training: a ring for every week of it that has come, from the very first workout. */
export interface TreeYear {
  year: number;
  /** Weeks in the year: 52, or 53 in some. */
  weeks: number;
  rings: TreeRing[];
  /** The last ring is this week and still grows. */
  current: boolean;
}

/** A week belongs to the year its Thursday is in, like week numbers do. */
const yearOf = (monday: Date) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3).getFullYear();

export const woodOf = (f: WorkoutFacts): Wood => {
  if (f.workout.variant === "heavy") return "heavy";
  const sport = sportOf(f);
  // A walk is on foot too.
  return sport === "strength" ? "light" : (sport ?? "running");
};

const weeksIn = (year: number) => isoWeek(new Date(year, 11, 28));
const emptyRing = (start: Date): TreeRing => ({ start, workouts: 0, woods: {}, minutes: 0, volumeKg: 0, records: 0 });

/** Where the week goes: in the last tree, or a new one when a year begins. */
function ringsOf(years: TreeYear[], week: Date, current: Date): TreeRing[] {
  const year = yearOf(week);
  if (years.at(-1)?.year !== year) years.push({ year, weeks: weeksIn(year), rings: [], current: year === yearOf(current) });
  return years.at(-1)!.rings;
}

/** A tree from half a year or more gets its whole size. One with fewer weeks stays smaller, or each ring would be as thick as a finger. */
const HALF_YEAR = 26;

/**
 * How much wood a tree has room for: `weeks` rings fill the trunk, and `left` of them are still to come.
 * Counted from the first ring, so someone who starts in the autumn also has a real tree by New Year.
 */
export function trunkOf(t: TreeYear): { weeks: number; left: number } {
  const left = t.current ? t.weeks - isoWeek(t.rings.at(-1)!.start) + 1 : 0;
  return { weeks: Math.max(HALF_YEAR, t.rings.length - (t.current ? 1 : 0) + left), left };
}

/** Every year as a tree, oldest first. Weeks without training are rings too. */
export function treeYears(facts: readonly WorkoutFacts[], now: Date): TreeYear[] {
  const current = weekStart(now);
  const first = facts.reduce((min, f) => Math.min(min, Date.parse(f.workout.startedAt)), current.getTime());
  const years: TreeYear[] = [];
  const byWeek = new Map<number, TreeRing>();
  for (const d = weekStart(new Date(first)); d <= current; d.setDate(d.getDate() + 7)) {
    const ring: TreeRing = emptyRing(new Date(d));
    ringsOf(years, d, current).push(ring);
    byWeek.set(d.getTime(), ring);
  }
  for (const f of facts) {
    const ring = byWeek.get(weekStart(new Date(f.workout.startedAt)).getTime());
    if (!ring) continue;
    const wood = woodOf(f);
    ring.workouts += 1;
    ring.woods[wood] = (ring.woods[wood] ?? 0) + 1;
    ring.minutes += f.durationMin;
    ring.volumeKg += f.volumeKg;
    ring.records += f.records.length;
  }
  return years;
}

/** The part of the trees friends get. */
export const sharedTrees = (facts: readonly WorkoutFacts[], now: Date): NonNullable<ProfileSummary["trees"]> => treeYears(facts, now).map((t) => ({ year: t.year, rings: t.rings.map((r) => r.woods) }));

/** A friend's trees, oldest first, from what they last shared. Empty when their app doesn't share them yet. */
export function friendTrees(s: ProfileSummary, now: Date): TreeYear[] {
  const shared = (s.trees ?? []).flatMap((t) => t.rings);
  if (!shared.length) return [];
  const current = weekStart(now);
  const d = new Date(`${s.weekStart}T00:00:00`);
  d.setDate(d.getDate() - 7 * (shared.length - 1));
  const years: TreeYear[] = [];
  // Weeks since they last opened the app are rings too, still without anything in them.
  for (let i = 0; d <= current; i++, d.setDate(d.getDate() + 7)) {
    const woods = shared[i] ?? {};
    ringsOf(years, d, current).push({ ...emptyRing(new Date(d)), woods, workouts: Object.values(woods).reduce((a, b) => a + b, 0) });
  }
  return years;
}

/** How thick a week's ring is. A week off still leaves a thin one. */
export const ringWidth = (workouts: number) => 0.45 + 0.32 * Math.min(7, workouts);
