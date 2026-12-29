import { formatWodResult, wodFormatLine, wodMoveLine, type Exercise, type LoggedWod, type Routine, type TrackingType, type Workout, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "../data/db";
import { loadFinishedHistory } from "../data/history";
import { effectiveTracking, trackingOverrides } from "../data/tracking";
import { levelLabel } from "../data/wod-levels";

/**
 * Workout history → CSV in the column layout of Hevy's "Export Workouts" file, so the file opens in
 * anything that reads Hevy exports, including our own importer (`import/hevy.ts`). Crosscut-only
 * fields are extra columns at the end. Built on the phone from Dexie; the API is never involved.
 */

export const HEVY_COLUMNS = [
  "title",
  "start_time",
  "end_time",
  "description",
  "exercise_title",
  "superset_id",
  "exercise_notes",
  "set_index",
  "set_type",
  "weight_kg",
  "reps",
  "distance_km",
  "duration_seconds",
  "rpe",
] as const;
export const LIFTLOG_COLUMNS = ["routine_name", "variant", "tracking_type", "wod_name", "wod_format", "wod_level", "wod_moves", "wod_result", "part"] as const;
export const EXPORT_COLUMNS = [...HEVY_COLUMNS, ...LIFTLOG_COLUMNS] as const;

export interface ExportInput {
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  workoutSets: WorkoutSet[];
  exercises: Map<string, Pick<Exercise, "id" | "name" | "trackingType">>;
  routines: Map<string, Pick<Routine, "id" | "name">>;
  overrides?: Map<string, TrackingType | null>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** Hevy's own date format, local wall-clock time: "15 Jan 2024, 10:00". */
export function formatHevyDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** RFC 4180: quote fields with commas, quotes or line breaks; double the quotes. */
export function csvField(v: string | number | null | undefined): string {
  if (v == null) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;
const trim = (n: number) => String(Math.round(n * 1000) / 1000);

/** Only the fields the exercise is logged with, so a stale value from another tracking type isn't exported. */
function measures(s: WorkoutSet, t: TrackingType) {
  const kg = (t === "weight_reps" || t === "weight_distance") && s.weightKg != null ? trim(s.weightKg) : "";
  const reps = (t === "weight_reps" || t === "reps_only") && s.reps != null ? String(s.reps) : "";
  const km = (t === "distance_duration" || t === "weight_distance") && s.distanceM != null ? trim(s.distanceM / 1000) : "";
  const sec = (t === "duration" || t === "distance_duration") && s.durationSeconds != null ? String(s.durationSeconds) : "";
  return { kg, reps, km, sec };
}

/** The workout's name: its session, WOD or routine, else the first line of its notes, else "Workout". */
export function workoutTitle(w: Workout, routineName: string | undefined): string {
  return w.session?.name || w.wod?.name || routineName || w.notes?.split("\n")[0]?.trim() || "Workout";
}

type Row = Partial<Record<(typeof EXPORT_COLUMNS)[number], string | number | null>>;
/** `head`: the workout's title, start, end and notes. */
const rowOf = ([title, start_time, end_time, description]: string[], row: Row): string =>
  EXPORT_COLUMNS.map((c) => csvField({ title, start_time, end_time, description, ...row }[c])).join(",");

/**
 * A WOD is scored as a whole, so it is one row: no exercise or set, the WOD columns instead.
 * A time also goes in Hevy's seconds column, as a number to count with.
 */
const wodRow = (head: string[], w: LoggedWod, part?: string) =>
  rowOf(head, {
    duration_seconds: w.format === "time" ? w.result?.seconds : null,
    wod_name: w.name,
    wod_format: wodFormatLine(w) + (w.alternate ? ", one move a minute" : ""),
    wod_level: levelLabel(w),
    wod_moves: w.moves.map((m) => wodMoveLine(w, m)).join("; "),
    // The hard spaces are for the screen; in a spreadsheet they only get in the way of searching.
    wod_result: w.result && formatWodResult(w, w.result).replace(/\u00a0/g, " "),
    part,
  });

/** Finished workouts, oldest first, one row per completed set or WOD. In a session also one per part that has neither, like a warm-up. */
export function buildWorkoutsCsv(input: ExportInput): string {
  const sets = new Map<string, WorkoutSet[]>();
  for (const s of input.workoutSets) {
    if (!alive(s) || !s.completedAt) continue;
    sets.set(s.workoutExerciseId, [...(sets.get(s.workoutExerciseId) ?? []), s]);
  }
  const blocks = new Map<string, WorkoutExercise[]>();
  for (const we of input.workoutExercises) {
    if (!alive(we)) continue;
    blocks.set(we.workoutId, [...(blocks.get(we.workoutId) ?? []), we]);
  }

  const lines = [EXPORT_COLUMNS.join(",")];
  const workouts = input.workouts.filter((w) => alive(w) && w.finishedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  for (const w of workouts) {
    const routine = w.routineId ? input.routines.get(w.routineId)?.name : undefined;
    const head = [workoutTitle(w, routine), formatHevyDate(w.startedAt), formatHevyDate(w.finishedAt!), w.notes ?? ""];
    const { session } = w;
    if (w.wod && !session) {
      lines.push(wodRow(head, w.wod));
      continue;
    }
    // Hevy numbers supersets from 0 within a workout.
    const supersets = new Map<number, number>();
    const wes = (blocks.get(w.id) ?? []).sort((a, b) => a.position - b.position);
    const add = (we: WorkoutExercise, part?: string) => {
      const exercise = input.exercises.get(we.exerciseId);
      const tracking = effectiveTracking(exercise, input.overrides);
      let superset: number | null = null;
      if (we.supersetGroup != null) {
        if (!supersets.has(we.supersetGroup)) supersets.set(we.supersetGroup, supersets.size);
        superset = supersets.get(we.supersetGroup)!;
      }
      const done = (sets.get(we.id) ?? []).sort((a, b) => a.position - b.position);
      done.forEach((s, i) => {
        const m = measures(s, tracking);
        lines.push(rowOf(head, {
          exercise_title: exercise?.name ?? "Unknown exercise",
          superset_id: superset,
          exercise_notes: we.notes,
          set_index: i,
          set_type: s.setType,
          weight_kg: m.kg,
          reps: m.reps,
          distance_km: m.km,
          duration_seconds: m.sec,
          rpe: s.rpe,
          routine_name: routine,
          variant: w.variant,
          tracking_type: tracking,
          part,
        }));
      });
    };
    for (const p of session?.parts ?? []) {
      const mine = wes.filter((we) => we.partId === p.id);
      for (const we of mine) add(we, p.name);
      if (p.kind === "wod" && w.wod?.result) lines.push(wodRow(head, w.wod, p.name));
      else if (!mine.length && p.state === "done") lines.push(rowOf(head, { duration_seconds: p.seconds, part: p.name }));
    }
    for (const we of wes) if (!session?.parts.some((p) => p.id === we.partId)) add(we);
  }
  // BOM so Excel reads å/ä/ö as UTF-8; the importer skips it.
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** Everything the export needs, read from the device. */
export async function loadExport(db: LiftlogDB, userId: string): Promise<ExportInput> {
  const { workouts, workoutExercises, sets, exercises } = await loadFinishedHistory(db, userId);
  const routines = (await db.routines.bulkGet([...new Set(workouts.map((w) => w.routineId).filter((id): id is string => !!id))])).filter(
    (r): r is Routine => !!r,
  );
  return {
    workouts,
    workoutExercises,
    workoutSets: sets,
    exercises,
    routines: new Map(routines.map((r) => [r.id, r])),
    overrides: await trackingOverrides(db, userId),
  };
}

export function exportFileName(now = new Date()): string {
  return `liftlog-workouts-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
}

export async function buildExportFile(db: LiftlogDB, userId: string, now = new Date()): Promise<{ file: File; workouts: number }> {
  const input = await loadExport(db, userId);
  const csv = buildWorkoutsCsv(input);
  return { file: new File([csv], exportFileName(now), { type: "text/csv" }), workouts: input.workouts.length };
}

type ShareNavigator = Pick<Navigator, "share" | "canShare">;

/**
 * On a phone, open the share sheet (iOS: Save to Files, AirDrop, Mail…). An `<a download>` in an
 * installed iOS web app opens a preview with no way back, so it is only the fallback for desktops
 * and browsers that can't share files. Returns how the file was handed over.
 */
export async function deliverFile(
  file: File,
  nav: Partial<ShareNavigator> = navigator,
  touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches,
): Promise<"shared" | "cancelled" | "downloaded"> {
  if (touch && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      // Files only: on iOS a title or text alongside can end up saved as an extra file.
      await nav.share({ files: [file] });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
      // NotAllowedError (the tap's user activation ran out) and others: let the caller offer a retry tap.
      throw e;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
