import type { TrackingType } from "./enums";
import { estimatedOneRepMax, type WorkoutSet } from "./workout";

/**
 * Progress metrics, all derived from logged sets (nothing stored – SPEC step 4).
 * Warm-up sets never count.
 */
export type MetricId =
  | "e1rm"
  | "heaviest"
  | "bestSetVolume"
  | "volume"
  | "totalReps"
  | "bestReps"
  | "longest"
  | "totalTime"
  | "distance"
  | "heaviestCarry"
  | "longestCarry"
  | "carryDistance";

export interface MetricDef {
  id: MetricId;
  label: string;
  unit: "kg" | "reps" | "time" | "km" | "m";
  compute: (sets: WorkoutSet[]) => number | null;
}

const working = (sets: WorkoutSet[]) => sets.filter((s) => s.setType !== "warmup" && s.completedAt);
const maxOf = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.max(...v) : null;
};
const sumOf = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};

const DEFS: Record<MetricId, MetricDef> = {
  e1rm: { id: "e1rm", label: "Est. 1RM", unit: "kg", compute: (s) => maxOf(working(s).map((x) => estimatedOneRepMax(x.weightKg, x.reps))) },
  heaviest: { id: "heaviest", label: "Heaviest", unit: "kg", compute: (s) => maxOf(working(s).map((x) => (x.reps ? x.weightKg : null))) },
  bestSetVolume: { id: "bestSetVolume", label: "Best set", unit: "kg", compute: (s) => maxOf(working(s).map((x) => (x.weightKg != null && x.reps != null ? x.weightKg * x.reps : null))) },
  volume: { id: "volume", label: "Volume", unit: "kg", compute: (s) => sumOf(working(s).map((x) => (x.weightKg != null && x.reps != null ? x.weightKg * x.reps : null))) },
  totalReps: { id: "totalReps", label: "Reps", unit: "reps", compute: (s) => sumOf(working(s).map((x) => x.reps)) },
  bestReps: { id: "bestReps", label: "Most reps", unit: "reps", compute: (s) => maxOf(working(s).map((x) => x.reps)) },
  longest: { id: "longest", label: "Longest", unit: "time", compute: (s) => maxOf(working(s).map((x) => x.durationSeconds)) },
  totalTime: { id: "totalTime", label: "Total time", unit: "time", compute: (s) => sumOf(working(s).map((x) => x.durationSeconds)) },
  distance: { id: "distance", label: "Distance", unit: "km", compute: (s) => { const m = sumOf(working(s).map((x) => x.distanceM)); return m == null ? null : m / 1000; } },
  // Weight & distance (carries, sled): the load moved, and how far. Not kg × reps volume.
  heaviestCarry: { id: "heaviestCarry", label: "Heaviest", unit: "kg", compute: (s) => maxOf(working(s).map((x) => (x.distanceM ? x.weightKg : null))) },
  longestCarry: { id: "longestCarry", label: "Longest distance", unit: "m", compute: (s) => maxOf(working(s).map((x) => x.distanceM)) },
  carryDistance: { id: "carryDistance", label: "Total distance", unit: "m", compute: (s) => sumOf(working(s).map((x) => x.distanceM)) },
};

/** Metrics offered per tracking type; the first is the default. */
export function metricsFor(tracking: TrackingType): MetricDef[] {
  const ids: Record<TrackingType, MetricId[]> = {
    weight_reps: ["e1rm", "heaviest", "bestSetVolume", "volume", "totalReps"],
    reps_only: ["bestReps", "totalReps"],
    duration: ["longest", "totalTime"],
    distance_duration: ["distance", "totalTime"],
    weight_distance: ["heaviestCarry", "longestCarry", "carryDistance"],
  };
  return ids[tracking].map((id) => DEFS[id]);
}
