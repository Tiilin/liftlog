import type { Exercise, ExercisePref, TrackingType } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import type { LiftlogDB } from "./db";
import type { TargetDraft } from "./routines";

/**
 * How an exercise is logged: weight & reps, reps, time, or distance & time. The library guesses;
 * the user can override per exercise (synced, so it follows them to every device).
 * Two devices may each create a row for the same exercise; the newest one wins.
 */

export const TRACKING_LABEL: Record<TrackingType, string> = {
  weight_reps: "Weight & reps",
  reps_only: "Reps",
  duration: "Time",
  distance_duration: "Distance & time",
  weight_distance: "Weight & distance",
};

export async function trackingOverrides(db: LiftlogDB, userId: string): Promise<Map<string, TrackingType | null>> {
  const rows = (await db.exercisePrefs.where("userId").equals(userId).toArray())
    .filter((r) => !r.deletedAt)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  return new Map(rows.map((r) => [r.exerciseId, r.trackingType]));
}

export function effectiveTracking(exercise: Pick<Exercise, "id" | "trackingType"> | undefined, overrides: Map<string, TrackingType | null> | undefined): TrackingType {
  if (!exercise) return "weight_reps";
  return overrides?.get(exercise.id) ?? exercise.trackingType;
}

export function useTrackingOverrides(db: LiftlogDB, userId: string) {
  return useLiveQuery(() => trackingOverrides(db, userId), [userId]);
}

/** `null` goes back to the library's default. */
export async function setTracking(db: LiftlogDB, userId: string, exerciseId: string, trackingType: TrackingType | null, now = new Date()) {
  const stamp = now.toISOString();
  await db.transaction("rw", db.exercisePrefs, async () => {
    const existing = (await db.exercisePrefs.where("exerciseId").equals(exerciseId).toArray())
      .filter((r) => r.userId === userId && !r.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const [keep, ...dupes] = existing;
    for (const d of dupes) await db.exercisePrefs.update(d.id, { deletedAt: stamp, updatedAt: stamp });
    const row: ExercisePref = {
      id: keep?.id ?? crypto.randomUUID(),
      userId,
      exerciseId,
      trackingType,
      createdAt: keep?.createdAt ?? stamp,
      updatedAt: stamp,
      deletedAt: null,
    };
    await db.exercisePrefs.put(row);
  });
}

/** Starting targets when an exercise is added to a routine. */
export function defaultTarget(t: TrackingType): TargetDraft {
  switch (t) {
    case "reps_only":
      return { sets: 3, reps: 10, weightKg: null, durationSeconds: null, distanceM: null };
    case "duration":
      return { sets: 3, reps: null, weightKg: null, durationSeconds: 45, distanceM: null };
    case "distance_duration":
      return { sets: 1, reps: null, weightKg: null, durationSeconds: 20 * 60, distanceM: null };
    case "weight_distance":
      return { sets: 3, reps: null, weightKg: null, durationSeconds: null, distanceM: 20 };
    default:
      return { sets: 3, reps: 8, weightKg: null, durationSeconds: null, distanceM: null };
  }
}

const time = (s: number) => (s >= 60 ? (s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min` : `${s / 60} min`) : `${s} s`);
const km = (m: number) => `${Math.round(m / 100) / 10} km`;
const kg = (v: number) => `${Math.round(v * 100) / 100} kg`;
const m = (v: number) => `${Math.round(v * 10) / 10} m`;

/** "3 × 8 · 60 kg", "3 × 45 s", "20 min · 8 km" – empty when nothing is set. */
export function formatTarget(t: Partial<TargetDraft> | undefined, tracking: TrackingType): string {
  if (!t) return "";
  const sets = t.sets ?? null;
  const prefix = (inner: string) => (sets && sets > 1 ? `${sets} × ${inner}` : inner);
  switch (tracking) {
    case "duration":
      return t.durationSeconds ? prefix(time(t.durationSeconds)) : sets ? `${sets} × ?` : "";
    case "distance_duration": {
      const parts = [t.durationSeconds ? time(t.durationSeconds) : null, t.distanceM ? km(t.distanceM) : null].filter(Boolean).join(" · ");
      return parts ? prefix(parts) : sets ? `${sets} × ?` : "";
    }
    case "weight_distance": {
      const parts = [t.distanceM ? m(t.distanceM) : null, t.weightKg != null ? kg(t.weightKg) : null].filter(Boolean).join(" · ");
      return parts ? prefix(parts) : sets ? `${sets} × ?` : "";
    }
    case "reps_only":
      return sets || t.reps ? `${sets ?? "?"} × ${t.reps ?? "?"}` : "";
    default:
      return sets || t.reps ? `${sets ?? "?"} × ${t.reps ?? "?"}${t.weightKg != null ? ` · ${kg(t.weightKg)}` : ""}` : "";
  }
}
