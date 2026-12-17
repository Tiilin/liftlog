import type { TrackingType, WorkoutSet } from "@liftlog/shared";
import type { MetricDef } from "@liftlog/shared";
import { formatDuration, formatKg } from "../workout/format";

export function formatSet(s: WorkoutSet, tracking: TrackingType): string {
  const tag = s.setType === "warmup" ? "W " : s.setType === "dropset" ? "D " : s.setType === "failure" ? "F " : "";
  const rpe = s.rpe != null ? ` @${s.rpe}` : "";
  switch (tracking) {
    case "weight_reps":
      return `${tag}${formatKg(s.weightKg)} kg × ${s.reps ?? "–"}${rpe}`;
    case "reps_only":
      return `${tag}${s.reps ?? "–"} reps${rpe}`;
    case "duration":
      return `${tag}${formatDuration(s.durationSeconds) || "–"}${rpe}`;
    case "distance_duration":
      return `${tag}${s.distanceM != null ? formatKg(s.distanceM / 1000) : "–"} km · ${formatDuration(s.durationSeconds) || "–"}`;
  }
}

export function formatMetric(v: number, unit: MetricDef["unit"]): string {
  switch (unit) {
    case "kg":
      return `${v >= 1000 ? Math.round(v).toLocaleString() : formatKg(Math.round(v * 10) / 10)} kg`;
    case "reps":
      return `${Math.round(v)} reps`;
    case "time":
      return formatDuration(Math.round(v));
    case "km":
      return `${formatKg(Math.round(v * 100) / 100)} km`;
  }
}
