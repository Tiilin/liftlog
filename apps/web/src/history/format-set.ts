import { formatDuration, formatKg, type MetricDef } from "@liftlog/shared";

export { formatSet } from "@liftlog/shared";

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
    case "m":
      return `${v >= 1000 ? Math.round(v).toLocaleString() : formatKg(Math.round(v * 10) / 10)} m`;
  }
}
