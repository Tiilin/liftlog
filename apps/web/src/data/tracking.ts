import { heavyWords, isHeavyPlan } from "./heavy-plan";
import { effectiveTracking, formatClock, formatKg, type ExercisePref, type TargetSet, type TrackingType } from "@liftlog/shared";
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

export { effectiveTracking };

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

/** "8", "8–12", "" – the span of a value over the sets. */
function span(values: (number | null)[], format: (v: number) => string): string {
  const v = values.filter((x): x is number => x != null);
  if (!v.length) return "";
  const [lo, hi] = [Math.min(...v), Math.max(...v)];
  return lo === hi ? format(lo) : `${format(lo)}–${format(hi)}`;
}

/** A plan in words, as number and unit: 3 sets, 8–12 reps, 60 kg. Warm-ups are counted apart. */
export function describeSets(list: readonly TargetSet[], tracking: TrackingType): { value: string; unit: string }[] {
  if (isHeavyPlan(list)) return heavyWords(list);
  const working = list.filter((s) => s.setType !== "warmup");
  const warmups = list.length - working.length;
  const used = working.length ? working : list;
  const reps = span(used.flatMap((s) => [s.reps, s.repsMax]), String);
  const weight = span(used.map((s) => s.weightKg), formatKg);
  const seconds = used.map((s) => s.durationSeconds);
  const clocked = seconds.some((s) => s != null && s >= 60);
  const inMinutes = seconds.every((s) => s == null || (s >= 60 && s % 60 === 0));
  const duration = inMinutes ? span(seconds.map((s) => (s == null ? null : s / 60)), String) : span(seconds, clocked ? formatClock : String);
  const timeUnit = clocked ? "min" : "s";
  const distance = used.map((s) => s.distanceM);
  const parts: { value: string; unit: string }[] = [];
  if (working.length) parts.push({ value: String(working.length), unit: working.length === 1 ? "set" : "sets" });
  if (tracking === "weight_reps" || tracking === "reps_only") parts.push({ value: reps, unit: reps === "1" ? "rep" : "reps" });
  if (tracking === "duration" || tracking === "distance_duration") parts.push({ value: duration, unit: timeUnit });
  if (tracking === "distance_duration") parts.push({ value: span(distance.map((d) => (d == null ? null : d / 1000)), formatKg), unit: "km" });
  if (tracking === "weight_distance") parts.push({ value: span(distance, formatKg), unit: "m" });
  if (tracking === "weight_reps" || tracking === "weight_distance") parts.push({ value: weight, unit: "kg" });
  if (warmups) parts.push({ value: `+${warmups}`, unit: "warm-up" });
  return parts.filter((p) => p.value !== "");
}
