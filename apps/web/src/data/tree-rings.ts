import { isoWeek } from "@liftlog/shared";
import { weekStart, type WorkoutFacts } from "./profile-stats";
import { sportOf } from "./training-profile";

/**
 * Every kind of training grows a wood of its own. In this order from the inside of a ring and out,
 * so that heavy days end it with the dark edge a real ring has.
 */
export const WOODS = ["skiing", "light", "calisthenics", "yoga", "swimming", "cycling", "running", "crossfit", "heavy"] as const;
export type Wood = (typeof WOODS)[number];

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

const woodOf = (f: WorkoutFacts): Wood => {
  if (f.workout.variant === "heavy") return "heavy";
  const sport = sportOf(f);
  // A walk is on foot too.
  return sport === "strength" ? "light" : (sport ?? "running");
};

/** Every year as a tree, oldest first. Weeks without training are rings too. */
export function treeYears(facts: readonly WorkoutFacts[], now: Date): TreeYear[] {
  const current = weekStart(now);
  const first = facts.reduce((min, f) => Math.min(min, Date.parse(f.workout.startedAt)), current.getTime());
  const years: TreeYear[] = [];
  const byWeek = new Map<number, TreeRing>();
  for (const d = weekStart(new Date(first)); d <= current; d.setDate(d.getDate() + 7)) {
    const year = yearOf(d);
    if (years.at(-1)?.year !== year) years.push({ year, weeks: isoWeek(new Date(year, 11, 28)), rings: [], current: year === yearOf(current) });
    const ring: TreeRing = { start: new Date(d), workouts: 0, woods: {}, minutes: 0, volumeKg: 0, records: 0 };
    years.at(-1)!.rings.push(ring);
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

/** How thick a week's ring is. A week off still leaves a thin one. */
export const ringWidth = (workouts: number) => 0.45 + 0.32 * Math.min(7, workouts);
