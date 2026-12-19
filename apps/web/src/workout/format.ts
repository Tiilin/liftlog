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

/** Carry/sled distance: "20 m", "12.5 m". */
export const formatMeters = (m: number | null) => (m == null ? "" : `${Math.round(m * 10) / 10} m`);

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Always m:ss ("0:45"), for time input fields. */
export function formatClock(sec: number | null): string {
  if (sec == null) return "";
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** Time with a unit when it'd be ambiguous: "45 s", "1:30", "25:00". */
export function formatTime(sec: number | null): string {
  if (sec == null) return "";
  return sec < 60 ? `${sec} s` : formatDuration(sec);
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
      return set.durationSeconds != null ? formatTime(set.durationSeconds) : "–";
    case "distance_duration": {
      const parts = [set.distanceM != null ? `${formatKg(Math.round(set.distanceM / 10) / 100)} km` : null, set.durationSeconds != null ? formatTime(set.durationSeconds) : null].filter(Boolean);
      return parts.length ? parts.join(" · ") : "–";
    }
    case "weight_distance":
      return set.distanceM != null ? `${set.weightKg != null ? `${formatKg(set.weightKg)} kg × ` : ""}${formatMeters(set.distanceM)}` : "–";
  }
}

/** Workout length for summaries: "55 min", "1 h 5 min". */
export function formatWorkoutDuration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(min / 60);
  return h ? `${h} h ${min % 60} min` : `${min} min`;
}
