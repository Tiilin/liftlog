import type { TrackingType, WorkoutSet } from "@liftlog/shared";

export function parseDecimal(s: string): number | null {
  const v = s.trim().replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parseInteger(s: string): number | null {
  const n = parseDecimal(s);
  return n === null ? null : Math.round(n);
}

/** "1:30", "90" → 90 seconds. */
export function parseDuration(s: string): number | null {
  const v = s.trim();
  if (!v) return null;
  const m = v.match(/^(\d+):([0-5]?\d)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return parseInteger(v);
}

export function formatDuration(sec: number | null): string {
  if (sec == null) return "";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}:${String(s).padStart(2, "0")}` : String(s);
}

export const formatKg = (kg: number | null) => (kg == null ? "" : String(Math.round(kg * 100) / 100));

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Short text for the "Previous" column. */
export function formatPrevious(set: WorkoutSet | undefined, tracking: TrackingType): string {
  if (!set) return "–";
  switch (tracking) {
    case "weight_reps":
      return set.weightKg != null && set.reps != null ? `${formatKg(set.weightKg)} kg × ${set.reps}` : "–";
    case "reps_only":
      return set.reps != null ? `${set.reps} reps` : "–";
    case "duration":
      return set.durationSeconds != null ? formatDuration(set.durationSeconds) : "–";
    case "distance_duration":
      return set.distanceM != null ? `${formatKg(set.distanceM / 1000)} km` : "–";
  }
}

/** Workout length for summaries: "55 min", "1 h 5 min". */
export function formatWorkoutDuration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(min / 60);
  return h ? `${h} h ${min % 60} min` : `${min} min`;
}
