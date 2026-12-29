import { weekStart, type WorkoutFacts } from "./profile-stats";

/** One week of the tree: a light band for light and other training, a dark one for heavy days. */
export interface TreeRing {
  start: Date;
  workouts: number;
  heavy: number;
  minutes: number;
  volumeKg: number;
  records: number;
}

/** Every week from the first workout to this one, oldest first. Weeks without training are rings too. */
export function treeRings(facts: readonly WorkoutFacts[], now: Date): TreeRing[] {
  const current = weekStart(now);
  const first = facts.reduce((min, f) => Math.min(min, Date.parse(f.workout.startedAt)), current.getTime());
  const rings: TreeRing[] = [];
  const byWeek = new Map<number, TreeRing>();
  for (const d = weekStart(new Date(first)); d <= current; d.setDate(d.getDate() + 7)) {
    const ring = { start: new Date(d), workouts: 0, heavy: 0, minutes: 0, volumeKg: 0, records: 0 };
    rings.push(ring);
    byWeek.set(d.getTime(), ring);
  }
  for (const f of facts) {
    const ring = byWeek.get(weekStart(new Date(f.workout.startedAt)).getTime());
    if (!ring) continue;
    ring.workouts += 1;
    if (f.workout.variant === "heavy") ring.heavy += 1;
    ring.minutes += f.durationMin;
    ring.volumeKg += f.volumeKg;
    ring.records += f.records.length;
  }
  return rings;
}

/** How thick a week's ring is. A week off still leaves a thin one. */
export const ringWidth = (workouts: number) => 0.45 + 0.32 * Math.min(7, workouts);
