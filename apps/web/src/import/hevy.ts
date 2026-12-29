import { VARIANTS, type Exercise, type Routine, type SetType, type Variant, type Workout, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import { HEVY_ALIASES } from "./hevy-aliases";

/**
 * Hevy "Export Workouts" CSV → Crosscut rows.
 * One CSV row per set: title, start_time, end_time, description, exercise_title, superset_id,
 * exercise_notes, set_index, set_type, weight_kg|weight_lbs, reps, distance_km|distance_miles,
 * duration_seconds, rpe. Times are local wall-clock times.
 * Crosscut's own export (export/csv.ts) adds routine_name, variant, tracking_type, the WOD columns and the part of a session at the end.
 */

export interface ParsedSet {
  setType: SetType;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
  rpe: number | null;
}

export interface ParsedExercise {
  name: string;
  notes: string | null;
  supersetGroup: number | null;
  sets: ParsedSet[];
}

export interface ParsedWorkout {
  title: string;
  startedAt: string;
  finishedAt: string;
  notes: string | null;
  /** From a Crosscut export only: the routine's name and the heavy/light tag. */
  routineName: string | null;
  variant: Variant | null;
  exercises: ParsedExercise[];
}

export interface ParseResult {
  workouts: ParsedWorkout[];
  /** Distinct exercise titles, in first-seen order. */
  exerciseNames: string[];
  /** Rows that couldn't be read (bad date etc.), 1-based line numbers. */
  skippedRows: number[];
  /** WODs in a Crosscut export: one row each without an exercise, only there to be read, not imported. */
  wods: number;
}

/** Minimal RFC 4180 reader: quotes, doubled quotes, commas and newlines inside quotes, CRLF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Hevy writes e.g. "15 Jan 2024, 10:00"; older or edited files may use ISO-like or US formats. */
export function parseHevyDate(v: string): Date | null {
  const t = v.trim();
  let m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t);
  if (m) {
    const mon = MONTHS.indexOf(m[2]!.toLowerCase());
    if (mon >= 0) return new Date(+m[3]!, mon, +m[1]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  }
  m = /^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4}),? (\d{1,2}):(\d{2})(?::(\d{2}))? ?([AaPp][Mm])?$/.exec(t);
  if (m) {
    const mon = MONTHS.indexOf(m[1]!.toLowerCase());
    let h = +m[4]!;
    if (m[7]) h = (h % 12) + (m[7].toLowerCase() === "pm" ? 12 : 0);
    if (mon >= 0) return new Date(+m[3]!, mon, +m[2]!, h, +m[5]!, +(m[6] ?? 0));
  }
  m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(t);
  if (m) return new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  return null;
}

const LB = 0.45359237;
const MILE_M = 1609.344;
const num = (v: string | undefined) => {
  if (v == null || v.trim() === "") return null;
  const n = Number(v.trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

function setType(v: string | undefined): SetType {
  const t = (v ?? "").trim().toLowerCase().replace(/[\s_-]/g, "");
  if (t === "warmup") return "warmup";
  if (t === "dropset" || t === "drop") return "dropset";
  if (t === "failure") return "failure";
  return "normal";
}

function variantOf(v: string | undefined): Variant | null {
  const t = (v ?? "").trim().toLowerCase();
  return (VARIANTS as readonly string[]).includes(t) ? (t as Variant) : null;
}

export function parseHevyCsv(text: string): ParseResult {
  const rows = parseCsv(text);
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  for (const required of ["title", "start_time", "exercise_title"]) {
    if (col(required) < 0) throw new Error("This doesn't look like a Hevy workout export (missing a “" + required + "” column).");
  }
  // Crosscut's own export (export/csv.ts) puts the workout notes in "description" and a derived name in
  // "title", so the title must not be added to the notes again.
  const liftlogExport = col("tracking_type") >= 0;
  const get = (r: string[], name: string) => {
    const i = col(name);
    return i < 0 ? undefined : r[i];
  };

  const workouts: ParsedWorkout[] = [];
  const names: string[] = [];
  const skippedRows: number[] = [];
  let wods = 0;
  const byKey = new Map<string, ParsedWorkout>();

  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    if (liftlogExport && get(r, "wod_name")?.trim()) {
      wods++;
      return;
    }
    const start = parseHevyDate(get(r, "start_time") ?? "");
    const exName = (get(r, "exercise_title") ?? "").trim();
    // A part of a session without sets, like a warm-up: also only there to be read.
    if (start && !exName && liftlogExport && get(r, "part")?.trim()) return;
    if (!start || !exName) {
      skippedRows.push(line);
      return;
    }
    const title = (get(r, "title") ?? "").trim();
    const key = `${start.toISOString()}|${title}`;
    let w = byKey.get(key);
    if (!w) {
      const end = parseHevyDate(get(r, "end_time") ?? "");
      const description = (get(r, "description") ?? "").trim();
      w = {
        title,
        startedAt: start.toISOString(),
        finishedAt: (end && end > start ? end : new Date(start.getTime() + 3600_000)).toISOString(),
        notes: (liftlogExport ? description : [title, description].filter(Boolean).join("\n\n")) || null,
        routineName: (liftlogExport && get(r, "routine_name")?.trim()) || null,
        variant: liftlogExport ? variantOf(get(r, "variant")) : null,
        exercises: [],
      };
      byKey.set(key, w);
      workouts.push(w);
    }
    if (!names.includes(exName)) names.push(exName);

    // A new block starts whenever the exercise changes (the same exercise can appear twice in a workout).
    let ex = w.exercises[w.exercises.length - 1];
    if (!ex || ex.name !== exName) {
      const superset = num(get(r, "superset_id"));
      ex = { name: exName, notes: (get(r, "exercise_notes") ?? "").trim() || null, supersetGroup: superset == null ? null : superset + 1, sets: [] };
      w.exercises.push(ex);
    }

    const kg = num(get(r, "weight_kg"));
    const lbs = num(get(r, "weight_lbs"));
    const km = num(get(r, "distance_km"));
    const miles = num(get(r, "distance_miles"));
    const reps = num(get(r, "reps"));
    const duration = num(get(r, "duration_seconds"));
    const rpe = num(get(r, "rpe"));
    ex.sets.push({
      setType: setType(get(r, "set_type")),
      weightKg: kg != null ? round2(kg) : lbs != null ? round2(lbs * LB) : null,
      reps: reps != null && reps >= 0 ? Math.round(reps) : null,
      durationSeconds: duration != null && duration >= 0 ? Math.round(duration) : null,
      distanceM: km != null ? round2(km * 1000) : miles != null ? round2(miles * MILE_M) : null,
      rpe: rpe != null && rpe >= 1 && rpe <= 10 ? rpe : null,
    });
  });

  workouts.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return { workouts, exerciseNames: names, skippedRows, wods };
}

// ---------------------------------------------------------------- exercise matching

const EQUIPMENT: Record<string, string | null> = {
  barbell: "barbell",
  dumbbell: "dumbbell",
  cable: "cable",
  machine: "machine",
  "smith machine": "machine",
  "machine plates": "machine",
  plate: "other",
  kettlebell: "kettlebells",
  band: "bands",
  "resistance band": "bands",
  "ez bar": "e-z curl bar",
  bodyweight: "body only",
  weighted: null,
  assisted: null,
};

const SYNONYMS: Record<string, string> = {
  bicep: "biceps",
  tricep: "triceps",
  db: "dumbbell",
  bb: "barbell",
  flye: "fly",
  flyes: "fly",
  flys: "fly",
  pushup: "push up",
  pullup: "pull up",
  chinup: "chin up",
  situp: "sit up",
  skullcrusher: "skull crusher",
  ohp: "overhead press",
  rdl: "romanian deadlift",
  "e-z": "ez",
};
const KEEP_S = new Set(["press", "biceps", "triceps", "cross", "abs", "glutes", "lats", "pecs", "plus"]);
const STOP = new Set(["the", "a", "with", "on", "to", "and", "grip", "version", "attachment", "medium"]);

export function tokens(name: string): string[] {
  const out: string[] = [];
  const words = name
    .toLowerCase()
    .replace(/[()/,–-]/g, " ")
    .replace(/'/g, "")
    .split(/\s+/)
    .filter(Boolean);
  for (let w of words) {
    if (!KEEP_S.has(w) && w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    w = SYNONYMS[w] ?? w;
    for (const part of w.split(" ")) if (!STOP.has(part)) out.push(part);
  }
  return out;
}

/** "Bench Press (Barbell)" → { base: "Bench Press", equipment: "barbell" } */
export function splitHevyName(name: string): { base: string; equipment: string | null | undefined } {
  const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(name);
  if (!m) return { base: name, equipment: undefined };
  const eq = m[2]!.trim().toLowerCase();
  return eq in EQUIPMENT ? { base: m[1]!, equipment: EQUIPMENT[eq] } : { base: name, equipment: undefined };
}

export interface MatchResult {
  /** Best guess; null when nothing is close. */
  exerciseId: string | null;
  /** True when we're confident enough to import without asking. */
  sure: boolean;
  suggestions: Exercise[];
}

const EQUIPMENT_WORDS = new Set(["barbell", "dumbbell", "cable", "machine", "kettlebell", "band", "smith", "lever", "leverage", "ez", "bar"]);

function score(hevyTokens: Set<string>, equipment: string | null | undefined, e: Exercise, eTokens: string[]): number {
  const core = eTokens.filter((t) => !EQUIPMENT_WORDS.has(t) || hevyTokens.has(t));
  if (!core.length || !hevyTokens.size) return 0;
  let common = 0;
  for (const t of new Set(core)) if (hevyTokens.has(t)) common++;
  let s = (2 * common) / (new Set(core).size + hevyTokens.size);
  if (equipment) {
    if (e.equipment === equipment) s += 0.2;
    else if (e.equipment && e.equipment !== "other") s -= 0.15;
  }
  return s;
}

export function matchExercises(names: string[], exercises: Exercise[], saved: Record<string, string> = {}): Map<string, MatchResult> {
  const bySlug = new Map(exercises.map((e) => [e.slug, e]));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const toks = exercises.map((e) => [e, tokens(e.name)] as const);
  // Exact names first (Crosscut's own export uses library names); library exercises win over custom ones.
  const byName = new Map<string, Exercise>();
  const live = exercises.filter((e) => !e.deletedAt).sort((a, b) => (b.isCustom ? 1 : 0) - (a.isCustom ? 1 : 0));
  for (const e of live) byName.set(e.name.trim().toLowerCase(), e);
  const out = new Map<string, MatchResult>();

  for (const name of names) {
    const remembered = saved[name] && byId.get(saved[name]);
    const alias = HEVY_ALIASES[name] && bySlug.get(HEVY_ALIASES[name]);
    const { base, equipment } = splitHevyName(name);
    const hevyTokens = new Set(tokens(base));
    const ranked = toks
      .map(([e, t]) => ({ e, s: score(hevyTokens, equipment, e, t) }))
      .filter((x) => x.s > 0.3)
      .sort((a, b) => b.s - a.s)
      .slice(0, 6);
    const exact = byName.get(name.trim().toLowerCase());
    const pick = remembered || alias || exact;
    if (pick) {
      out.set(name, { exerciseId: pick.id, sure: true, suggestions: [pick, ...ranked.map((x) => x.e).filter((e) => e.id !== pick.id)].slice(0, 6) });
      continue;
    }
    const [first, second] = ranked;
    const equipmentOk = !equipment || !first?.e.equipment || first.e.equipment === equipment;
    // The match may drop equipment words but must not add a movement Hevy didn't name ("Front Raise And Pullover").
    const addsNothing = !!first && tokens(first.e.name).every((t) => hevyTokens.has(t) || EQUIPMENT_WORDS.has(t));
    const sure = !!first && equipmentOk && addsNothing && first.s >= 0.85 && (!second || first.s - second.s >= 0.15);
    out.set(name, { exerciseId: first?.e.id ?? null, sure, suggestions: ranked.map((x) => x.e) });
  }
  return out;
}

// ---------------------------------------------------------------- rows

export interface ImportRows {
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  workoutSets: WorkoutSet[];
  /** Workouts left out because one already starts in the same minute. */
  duplicates: number;
  /** Imported workouts linked to one of the user's routines by name. */
  linkedToRoutine: number;
  /** Imported workouts whose routine name matched none of the user's routines (imported without a routine). */
  routineNotFound: number;
}

export type RoutineRef = Pick<Routine, "id" | "name" | "updatedAt" | "deletedAt">;

const minuteKey = (iso: string) => iso.slice(0, 16);

/**
 * `mapping`: Hevy name → exercise id, or null to leave that exercise out.
 * Workouts already present (same start minute) are skipped, so importing the same file twice is harmless.
 * `routines`: the user's routines; a Crosscut export's routine name links a workout to the routine with
 * exactly that name (the most recently edited one if several share it). No routines are created.
 */
export function buildImportRows(
  parsed: ParsedWorkout[],
  mapping: Record<string, string | null>,
  userId: string,
  existingStarts: Iterable<string>,
  routines: RoutineRef[] = [],
  now = new Date(),
  uuid: () => string = () => crypto.randomUUID(),
): ImportRows {
  const taken = new Set([...existingStarts].map(minuteKey));
  const stamp = now.toISOString();
  const sync = { userId, createdAt: stamp, updatedAt: stamp, deletedAt: null };
  const rows: ImportRows = { workouts: [], workoutExercises: [], workoutSets: [], duplicates: 0, linkedToRoutine: 0, routineNotFound: 0 };
  const routineByName = new Map<string, string>();
  for (const r of routines.filter((r) => !r.deletedAt).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) routineByName.set(r.name.trim(), r.id);

  for (const w of parsed) {
    if (taken.has(minuteKey(w.startedAt))) {
      rows.duplicates++;
      continue;
    }
    const kept = w.exercises.filter((e) => mapping[e.name]);
    if (!kept.length) continue;
    taken.add(minuteKey(w.startedAt));
    const workoutId = uuid();
    const routineId = (w.routineName && routineByName.get(w.routineName)) || null;
    if (routineId) rows.linkedToRoutine++;
    else if (w.routineName) rows.routineNotFound++;
    rows.workouts.push({ id: workoutId, routineId, variant: w.variant, startedAt: w.startedAt, finishedAt: w.finishedAt, notes: w.notes, ...sync });
    kept.forEach((e, position) => {
      const weId = uuid();
      rows.workoutExercises.push({ id: weId, workoutId, exerciseId: mapping[e.name]!, position, notes: e.notes, supersetGroup: e.supersetGroup, ...sync });
      e.sets.forEach((s, i) => rows.workoutSets.push({ id: uuid(), workoutExerciseId: weId, position: i, ...s, completedAt: w.finishedAt, ...sync }));
    });
  }
  return rows;
}
