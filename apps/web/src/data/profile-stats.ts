import type { Workout, WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { listSets, listWorkoutExercises } from "./workouts";

/** Aggregates for the profile page, all derived from finished local workouts. */

export interface WorkoutFacts {
  workout: Workout;
  durationMin: number;
  volumeKg: number;
  reps: number;
  /** Working (non warm-up) sets per primary muscle. */
  muscleSets: Record<string, number>;
}

const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;
const working = (s: WorkoutSet) => s.setType !== "warmup" && s.completedAt !== null;

export async function workoutFacts(db: LiftlogDB, userId: string): Promise<WorkoutFacts[]> {
  const workouts = (await db.workouts.where("userId").equals(userId).filter((w) => alive(w) && w.finishedAt !== null).toArray()).sort(
    (a, b) => b.startedAt.localeCompare(a.startedAt),
  );
  const out: WorkoutFacts[] = [];
  for (const workout of workouts) {
    let volumeKg = 0;
    let reps = 0;
    const muscleSets: Record<string, number> = {};
    for (const we of await listWorkoutExercises(db, workout.id)) {
      const ex = await db.exercises.get(we.exerciseId);
      for (const s of (await listSets(db, we.id)).filter(working)) {
        if (s.weightKg != null && s.reps != null) volumeKg += s.weightKg * s.reps;
        reps += s.reps ?? 0;
        for (const m of ex?.primaryMuscles ?? []) muscleSets[m] = (muscleSets[m] ?? 0) + 1;
      }
    }
    const durationMin = Math.max(0, (Date.parse(workout.finishedAt!) - Date.parse(workout.startedAt)) / 60000);
    out.push({ workout, durationMin, volumeKg, reps, muscleSets });
  }
  return out;
}

/** Monday 00:00 local time of the week containing `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export interface WeekBucket {
  start: Date;
  workouts: number;
  durationMin: number;
  volumeKg: number;
  reps: number;
}

/** The last `weeks` weeks (oldest first), including empty ones. */
export function weeklyBuckets(facts: WorkoutFacts[], now: Date, weeks = 12): WeekBucket[] {
  const current = weekStart(now);
  const buckets: WeekBucket[] = Array.from({ length: weeks }, (_, i) => {
    const start = new Date(current);
    start.setDate(start.getDate() - 7 * (weeks - 1 - i));
    return { start, workouts: 0, durationMin: 0, volumeKg: 0, reps: 0 };
  });
  for (const f of facts) {
    const ws = weekStart(new Date(f.workout.startedAt)).getTime();
    const b = buckets.find((x) => x.start.getTime() === ws);
    if (!b) continue;
    b.workouts += 1;
    b.durationMin += f.durationMin;
    b.volumeKg += f.volumeKg;
    b.reps += f.reps;
  }
  return buckets;
}

/** Consecutive weeks with at least one workout, counting back from this week (or last week if none yet this week). */
export function weekStreak(facts: WorkoutFacts[], now: Date): number {
  const weeks = new Set(facts.map((f) => weekStart(new Date(f.workout.startedAt)).getTime()));
  const cursor = weekStart(now);
  if (!weeks.has(cursor.getTime())) cursor.setDate(cursor.getDate() - 7);
  let streak = 0;
  while (weeks.has(cursor.getTime())) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return streak;
}

/** Working sets per primary muscle since `since`, largest first. */
export function muscleDistribution(facts: WorkoutFacts[], since: Date): [string, number][] {
  const total: Record<string, number> = {};
  for (const f of facts) {
    if (Date.parse(f.workout.startedAt) < since.getTime()) continue;
    for (const [m, n] of Object.entries(f.muscleSets)) total[m] = (total[m] ?? 0) + n;
  }
  return Object.entries(total).sort((a, b) => b[1] - a[1]);
}

/** yyyy-mm-dd (local) → workouts that day. */
export function workoutsByDay(facts: WorkoutFacts[]): Map<string, WorkoutFacts[]> {
  const map = new Map<string, WorkoutFacts[]>();
  for (const f of facts) {
    const key = localDayKey(new Date(f.workout.startedAt));
    map.set(key, [...(map.get(key) ?? []), f]);
  }
  return map;
}

export const localDayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
