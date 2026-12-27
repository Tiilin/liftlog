import type { SetType, TrackingType } from "./enums";

/** Number and set formatting shared by the app and the MCP tools. */

/** "62.5", "" for null. Used for kg, but also km and m values. */
export const formatKg = (kg: number | null) => (kg == null ? "" : String(Math.round(kg * 100) / 100));

/** "Anna", "Anna and Björn", "Anna, Björn and Kim". */
export const formatNames = (names: readonly string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`);

/** Carry/sled distance: "20 m", "12.5 m". */
export const formatMeters = (m: number | null) => (m == null ? "" : `${Math.round(m * 10) / 10} m`);

/** "1:30", or plain seconds under a minute ("45"). */
export function formatDuration(sec: number | null): string {
  if (sec == null) return "";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}:${String(s).padStart(2, "0")}` : String(s);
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

export interface FormatSetInput {
  setType: SetType;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
  rpe: number | null;
}

/**
 * One set as text, by how the exercise is logged. `short` (the app): "W 60 kg × 8 @8".
 * `long` (the MCP tools, read by Claude): "warmup 60 kg × 8 @RPE 8".
 */
export function formatSet(s: FormatSetInput, tracking: TrackingType, style: "short" | "long" = "short"): string {
  const tag =
    s.setType === "normal" ? "" : style === "long" ? `${s.setType} ` : s.setType === "warmup" ? "W " : s.setType === "dropset" ? "D " : "F ";
  const rpe = s.rpe == null ? "" : style === "long" ? ` @RPE ${s.rpe}` : ` @${s.rpe}`;
  switch (tracking) {
    case "weight_reps":
      return `${tag}${formatKg(s.weightKg) || "–"} kg × ${s.reps ?? "–"}${rpe}`;
    case "reps_only":
      return `${tag}${s.reps ?? "–"} reps${rpe}`;
    case "duration":
      return `${tag}${formatTime(s.durationSeconds) || "–"}${rpe}`;
    case "distance_duration": {
      const parts = [s.distanceM != null ? `${formatKg(Math.round(s.distanceM / 10) / 100)} km` : null, s.durationSeconds != null ? formatTime(s.durationSeconds) : null].filter(Boolean);
      return `${tag}${parts.join(" · ") || "–"}`;
    }
    case "weight_distance":
      return `${tag}${formatKg(s.weightKg) || "–"} kg × ${s.distanceM != null ? formatMeters(s.distanceM) : "–"}${rpe}`;
  }
}

/**
 * All sets of an exercise on one line: "3 × 8 @ 60 kg" when they are the same, otherwise each one
 * ("60 kg × 8, 62.5 kg × 6").
 */
export function formatSets(sets: readonly FormatSetInput[], tracking: TrackingType): string {
  const each = sets.map((s) => formatSet(s, tracking));
  const first = sets[0];
  if (!first || each.length === 1 || each.some((s) => s !== each[0]) || first.setType !== "normal") return each.join(", ");
  if (tracking === "weight_reps" && first.weightKg != null && first.reps != null) return `${sets.length} × ${first.reps} @ ${formatKg(first.weightKg)} kg`;
  if (tracking === "weight_distance" && first.weightKg != null && first.distanceM != null) return `${sets.length} × ${formatMeters(first.distanceM)} @ ${formatKg(first.weightKg)} kg`;
  return `${sets.length} × ${each[0]}`;
}

/** Two people's total: "12.4 t", or "840 kg" below a tonne. */
export const formatTogether = (kg: number): string => (Math.round(kg) >= 1000 ? `${Math.round(kg / 100) / 10} t` : `${Math.round(kg)} kg`);

/** A clock: "4:32", "1:02:05". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
