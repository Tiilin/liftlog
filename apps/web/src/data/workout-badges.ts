import type { WorkoutSet } from "@liftlog/shared";
import type { BadgeArtKey } from "../badge-art";
import type { LiftlogDB } from "./db";
import { listSets, listWorkoutExercises } from "./workouts";

/**
 * "Total lifted" for a single workout: the workout's volume compared with a real-world object.
 * Derived from the workout's own sets and shown only with that workout (detail page and the
 * finished-workout summary). Deliberately not an achievement: not in `/achievements`, never celebrated.
 */
export interface WorkoutVolumeTier {
  kg: number;
  /** Illustration key (`badge-art.tsx`). */
  icon: BadgeArtKey;
  title: string;
  /** Completes "You lifted …" / "about …". */
  object: string;
}

// Rough real-world weights, rounded so the joke lands rather than the decimals.
export const WORKOUT_VOLUME_TIERS: readonly WorkoutVolumeTier[] = [
  { kg: 500, icon: "piano", title: "Grand piano", object: "a grand piano" },
  { kg: 1_000, icon: "bison", title: "Bison", object: "a bison" },
  { kg: 2_500, icon: "hippo", title: "Hippo", object: "a hippo" },
  { kg: 4_000, icon: "camper-van", title: "Camper van", object: "a camper van" },
  { kg: 8_000, icon: "t-rex", title: "T. rex", object: "a T. rex" },
  { kg: 12_000, icon: "bus", title: "City bus", object: "a city bus" },
  { kg: 20_000, icon: "fire-engine", title: "Fire engine", object: "a fire engine" },
];

/** Weight × reps over working sets (warm-ups and sets without weight or reps don't count). */
export function workoutVolume(sets: readonly WorkoutSet[]): number {
  return sets.reduce((a, s) => (s.setType !== "warmup" && s.weightKg != null && s.reps != null ? a + s.weightKg * s.reps : a), 0);
}

/** Volume of a workout's completed working sets, read from Dexie. */
export async function loggedVolume(db: LiftlogDB, workoutId: string): Promise<number> {
  let kg = 0;
  for (const we of await listWorkoutExercises(db, workoutId)) kg += workoutVolume((await listSets(db, we.id)).filter((s) => s.completedAt));
  return kg;
}

/** The highest tier `volumeKg` reaches, or null below the first one. */
export function workoutVolumeTier(volumeKg: number): WorkoutVolumeTier | null {
  let best: WorkoutVolumeTier | null = null;
  for (const t of WORKOUT_VOLUME_TIERS) if (volumeKg >= t.kg) best = t;
  return best;
}

export const formatKg = (kg: number) => `${Math.round(kg).toLocaleString("en-US")} kg`;
