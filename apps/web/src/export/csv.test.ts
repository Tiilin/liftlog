import "fake-indexeddb/auto";
import type { Exercise, LoggedWod, Routine, SessionPart, Wod, WodResult, Workout, WorkoutExercise, WorkoutSet } from "@liftlog/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiftlogDB } from "../data/db";
import { wodAt } from "../data/wod-levels";
import { KNOWN_WODS } from "../data/wods";
import { setTracking } from "../data/tracking";
import { buildImportRows, matchExercises, parseCsv, parseHevyCsv } from "../import/hevy";
import { buildExportFile, buildWorkoutsCsv, csvField, deliverFile, EXPORT_COLUMNS, exportFileName, formatHevyDate } from "./csv";

const U = "u1";
const stamp = "2026-12-01T00:00:00.000Z";
const sync = { userId: U, createdAt: stamp, updatedAt: stamp, deletedAt: null };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const exercise = (n: number, name: string, trackingType: Exercise["trackingType"], isCustom = false) =>
  ({
    id: id(100 + n),
    slug: name.replace(/\W+/g, "_"),
    name,
    primaryMuscles: ["chest"],
    secondaryMuscles: [],
    equipment: null,
    category: "strength",
    level: "beginner",
    force: null,
    mechanic: null,
    instructions: [],
    imagePaths: [],
    trackingType,
    isCustom,
    ownerId: isCustom ? U : null,
    updatedAt: stamp,
    deletedAt: null,
  }) as unknown as Exercise;

const BENCH = exercise(1, "Barbell Bench Press - Medium Grip", "weight_reps");
const INCLINE = exercise(2, "Incline Dumbbell Bench Press", "weight_reps");
const PULLUP = exercise(3, "Pullups", "reps_only");
const PLANK = exercise(4, "Plank", "duration");
const ROW = exercise(5, "Rowing, Stationary", "distance_duration");
const DUMBBELL_BENCH = exercise(6, "Dumbbell Bench Press", "weight_reps");
const LIBRARY = [BENCH, INCLINE, PULLUP, PLANK, ROW, DUMBBELL_BENCH];

const ROUTINE = { id: id(200), name: "Upper, A", notes: null, variantsEnabled: true, alternation: "weekly", heavyWeekParity: "even", ...sync } as unknown as Routine;

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();

const workout = (n: number, start: string, end: string | null, extra: Partial<Workout> = {}): Workout => ({
  id: id(n),
  routineId: null,
  variant: null,
  startedAt: start,
  finishedAt: end,
  notes: null,
  ...sync,
  ...extra,
});
const block = (n: number, workoutId: number, exerciseId: string, position: number, extra: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: id(n),
  workoutId: id(workoutId),
  exerciseId,
  position,
  notes: null,
  supersetGroup: null,
  ...sync,
  ...extra,
});
const set = (n: number, weId: number, position: number, extra: Partial<WorkoutSet>): WorkoutSet => ({
  id: id(n),
  workoutExerciseId: id(weId),
  position,
  setType: "normal",
  weightKg: null,
  reps: null,
  durationSeconds: null,
  distanceM: null,
  rpe: null,
  completedAt: stamp,
  ...sync,
  ...extra,
});

/** Two finished workouts (one from a heavy routine day, one free), plus things that must stay out. */
const WORKOUTS = [
  workout(1, at(10, 18), at(10, 19, 5), { routineId: ROUTINE.id, variant: "heavy", notes: 'Felt "strong", slept well\nSecond line' }),
  workout(2, at(12, 7, 30), at(12, 8, 15)),
  workout(3, at(14, 18), null), // still in progress
  workout(4, at(9, 18), at(9, 19), { deletedAt: stamp }), // deleted
];
const BLOCKS = [
  block(11, 1, BENCH.id, 0, { notes: "Pause, 1 s" }),
  block(12, 1, PULLUP.id, 1, { supersetGroup: 7 }),
  block(13, 1, INCLINE.id, 2, { supersetGroup: 7 }),
  block(14, 1, PLANK.id, 3),
  block(21, 2, ROW.id, 0),
  block(22, 2, BENCH.id, 1, { deletedAt: stamp }), // removed from the workout
  block(31, 3, BENCH.id, 0),
];
const SETS = [
  set(1, 11, 0, { setType: "warmup", weightKg: 60, reps: 10 }),
  set(2, 11, 1, { weightKg: 102.5, reps: 5, rpe: 8.5 }),
  set(3, 11, 2, { setType: "failure", weightKg: 102.5, reps: 3 }),
  set(4, 11, 3, { weightKg: 50, reps: 5, completedAt: null }), // never completed
  set(5, 12, 0, { reps: 12, weightKg: 0 }), // stale weight on a reps-only exercise
  set(6, 13, 0, { setType: "dropset", weightKg: 24, reps: 10 }),
  set(7, 14, 0, { durationSeconds: 75 }),
  set(8, 21, 0, { distanceM: 2000, durationSeconds: 470 }),
  set(9, 22, 0, { weightKg: 80, reps: 5 }),
  set(10, 31, 0, { weightKg: 90, reps: 5 }),
];

async function seed() {
  const db = new LiftlogDB(`export-${crypto.randomUUID()}`);
  await db.exercises.bulkAdd(LIBRARY);
  await db.routines.add(ROUTINE);
  await db.workouts.bulkAdd(WORKOUTS);
  await db.workoutExercises.bulkAdd(BLOCKS);
  await db.workoutSets.bulkAdd(SETS);
  // Other users' rows never leak into the file.
  await db.workouts.add(workout(90, at(11, 9), at(11, 10), { userId: "someone-else" }));
  return db;
}

describe("buildWorkoutsCsv", () => {
  it("writes Hevy's columns plus Crosscut's at the end, one row per completed set", async () => {
    const db = await seed();
    const { file, workouts } = await buildExportFile(db, U, new Date(2026, 11, 18));
    expect(file.name).toBe("liftlog-workouts-2026-12-18.csv");
    expect(file.type).toBe("text/csv");
    expect(workouts).toBe(2);

    const rows = parseCsv(await file.text());
    expect(rows[0]).toEqual([...EXPORT_COLUMNS]);
    expect(rows[0]!.slice(-9)).toEqual(["routine_name", "variant", "tracking_type", "wod_name", "wod_format", "wod_level", "wod_moves", "wod_result", "part"]);
    const body = rows.slice(1).map((r) => Object.fromEntries(EXPORT_COLUMNS.map((c, i) => [c, r[i]])));
    expect(body).toHaveLength(7);
    expect(body[0]).toEqual({
      title: "Upper, A",
      start_time: "10 Dec 2026, 18:00",
      end_time: "10 Dec 2026, 19:05",
      description: 'Felt "strong", slept well\nSecond line',
      exercise_title: "Barbell Bench Press - Medium Grip",
      superset_id: "",
      exercise_notes: "Pause, 1 s",
      set_index: "0",
      set_type: "warmup",
      weight_kg: "60",
      reps: "10",
      distance_km: "",
      duration_seconds: "",
      rpe: "",
      routine_name: "Upper, A",
      variant: "heavy",
      tracking_type: "weight_reps",
      wod_name: "",
      wod_format: "",
      wod_level: "",
      wod_moves: "",
      wod_result: "",
      part: "",
    });
    expect(body[1]).toMatchObject({ set_index: "1", weight_kg: "102.5", reps: "5", rpe: "8.5" });
    // Supersets are numbered from 0 per workout, like Hevy's.
    expect(body.slice(3, 5).map((r) => [r.exercise_title, r.superset_id])).toEqual([["Pullups", "0"], ["Incline Dumbbell Bench Press", "0"]]);
    // Only the fields of the tracking type: the reps-only row drops its stale weight.
    expect(body[3]).toMatchObject({ weight_kg: "", reps: "12", tracking_type: "reps_only" });
    expect(body[5]).toMatchObject({ exercise_title: "Plank", weight_kg: "", reps: "", duration_seconds: "75", tracking_type: "duration" });
    expect(body[6]).toMatchObject({ title: "Workout", description: "", distance_km: "2", duration_seconds: "470", routine_name: "", variant: "" });
  });

  it("uses the per-user tracking override", async () => {
    const db = await seed();
    await setTracking(db, U, PLANK.id, "reps_only");
    const rows = parseCsv(await (await buildExportFile(db, U)).file.text());
    const plank = rows.find((r) => r[4] === "Plank")!;
    expect(plank[EXPORT_COLUMNS.indexOf("tracking_type")]).toBe("reps_only");
    expect(plank[12]).toBe("");
  });

  it("writes weight and distance for carries, and they read back in", () => {
    const FARMER = exercise(7, "Farmer's Walk", "weight_distance");
    const csv = buildWorkoutsCsv({
      workouts: [WORKOUTS[1]!],
      workoutExercises: [block(41, 2, FARMER.id, 0)],
      workoutSets: [set(41, 41, 0, { weightKg: 60, distanceM: 20, reps: 3, durationSeconds: 30 })],
      exercises: new Map([[FARMER.id, FARMER]]),
      routines: new Map(),
    });
    const [, row] = parseCsv(csv);
    const r = Object.fromEntries(EXPORT_COLUMNS.map((c, i) => [c, row![i]]));
    expect(r).toMatchObject({ weight_kg: "60", reps: "", distance_km: "0.02", duration_seconds: "", tracking_type: "weight_distance" });
    const parsed = parseHevyCsv(csv);
    expect(parsed.workouts[0]!.exercises[0]!.sets[0]).toMatchObject({ weightKg: 60, distanceM: 20, reps: null, durationSeconds: null });
  });

  it("starts with a BOM, uses CRLF and quotes only where needed", () => {
    const csv = buildWorkoutsCsv({ workouts: [], workoutExercises: [], workoutSets: [], exercises: new Map(), routines: new Map() });
    expect(csv).toBe("\uFEFF" + EXPORT_COLUMNS.join(",") + "\r\n");
    expect(csvField('a "b", c')).toBe('"a ""b"", c"');
    expect(csvField("line\nbreak")).toBe('"line\nbreak"');
    expect(csvField(null)).toBe("");
    expect(csvField(8.5)).toBe("8.5");
  });

  it("formats dates the way Hevy does, in local time", () => {
    expect(formatHevyDate(new Date(2024, 0, 5, 7, 3).toISOString())).toBe("5 Jan 2024, 07:03");
    expect(exportFileName(new Date(2027, 0, 2))).toBe("liftlog-workouts-2027-01-02.csv");
  });
});

describe("WODs", () => {
  const known = (wodId: string) => KNOWN_WODS.find((w) => w.id === wodId)!;
  const done = (w: Wod, r: Partial<WodResult>): LoggedWod => ({ ...w, result: { seconds: 0, rounds: 0, reps: 0, parts: null, splits: [], ...r } });
  const own: Wod = {
    id: id(500), name: "Tuesday", format: "emom", minutes: 12, rounds: 1, scheme: null, alternate: true,
    moves: [{ slug: "Rowing_Stationary", name: "Rowing, Stationary", amount: 200, unit: "m", kg: null }, { slug: null, name: "Swings", amount: 15, unit: "reps", kg: 24 }],
  };
  const fran = wodAt(known("fran"), "intermediate");
  const WODS = [
    workout(51, at(13, 18), at(13, 18, 6), { notes: "Hot, humid", wod: done(fran, { seconds: 272 }) }),
    workout(52, at(15, 18), at(15, 18, 20), { wod: done(known("cindy"), { rounds: 15, reps: 8, seconds: 1200 }) }),
    workout(53, at(16, 18), at(16, 18, 12), { wod: done(own, { rounds: 11 }) }),
    workout(54, at(17, 18), at(17, 18, 5), { wod: done({ ...fran, moves: fran.moves.map((m) => (m.kg ? { ...m, kg: 35 } : m)) }, { seconds: 300, parts: 4 }) }),
    workout(55, at(18, 18), null, { wod: { ...fran, result: null } }), // still in progress
  ];

  async function exported(withSets: boolean) {
    const db = withSets ? await seed() : new LiftlogDB(`export-${crypto.randomUUID()}`);
    await db.workouts.bulkAdd(WODS);
    const { file, workouts } = await buildExportFile(db, U);
    return { text: await file.text(), workouts };
  }

  it("are one row each, with format, level, moves and result", async () => {
    const { text, workouts } = await exported(true);
    expect(workouts).toBe(6);
    const [header, ...rows] = parseCsv(text);
    expect(rows.every((r) => r.length === header!.length)).toBe(true);
    const wods = rows.map((r) => Object.fromEntries(EXPORT_COLUMNS.map((c, i) => [c, r[i]!]))).filter((r) => r.wod_name);
    expect(wods).toHaveLength(4);
    expect(Object.fromEntries(Object.entries(wods[0]!).filter(([, v]) => v !== ""))).toEqual({
      title: "Fran",
      start_time: "13 Dec 2026, 18:00",
      end_time: "13 Dec 2026, 18:06",
      description: "Hot, humid",
      duration_seconds: "272",
      wod_name: "Fran",
      wod_format: "21-15-9 for time",
      wod_level: "Intermediate",
      wod_moves: "Thrusters 30 kg; Band pull-ups",
      wod_result: "4:32",
    });
    expect(wods[1]).toMatchObject({ wod_format: "20 min AMRAP", wod_level: "Rx", wod_moves: "5 Pull-ups; 10 Push-ups; 15 Air squats", wod_result: "15 rounds + 8 reps", duration_seconds: "" });
    expect(wods[2]).toMatchObject({ wod_format: "12 min EMOM, one move a minute", wod_level: "", wod_moves: "200 m Rowing, Stationary; 15 Swings 24 kg", wod_result: "11 of 12 min" });
    // Changed by hand: no level, and stopped before the end.
    expect(wods[3]).toMatchObject({ wod_level: "", wod_moves: "Thrusters 35 kg; Band pull-ups", wod_result: "4 of 6 parts" });
  });

  it("are left out when the file is imported, without errors or extra exercises", async () => {
    const parsed = parseHevyCsv((await exported(true)).text);
    expect(parsed).toMatchObject({ wods: 4, skippedRows: [] });
    expect(parsed.workouts).toHaveLength(2);
    expect(parsed.exerciseNames.every((name) => LIBRARY.some((e) => e.name === name))).toBe(true);
    expect(parseHevyCsv((await exported(false)).text)).toMatchObject({ wods: 4, workouts: [], exerciseNames: [], skippedRows: [] });
  });
});

describe("sessions in the CSV", () => {
  it("say which part a set was in, with a row for the WOD and for parts without sets", async () => {
    const db = await seed();
    const fran: LoggedWod = { ...KNOWN_WODS.find((w) => w.id === "fran")!, result: { seconds: 300, rounds: 0, reps: 0, parts: null, splits: [] } };
    const part = (n: number, kind: SessionPart["kind"], name: string, more: Partial<SessionPart> = {}): SessionPart => ({ id: id(700 + n), kind, name, minutes: null, state: "done", ...more });
    const session = { name: "Saturday", parts: [part(1, "warmup", "Warm-up", { seconds: 480 }), part(2, "strength", "Pull"), part(3, "wod", "Fran"), part(4, "cooldown", "Cool-down", { state: "skipped" })] };
    await db.workouts.add(workout(60, at(19, 18), at(19, 19), { session, wod: fran }));
    await db.workoutExercises.add({ ...block(60, 60, PULLUP.id, 0), partId: id(702) });
    await db.workoutSets.add(set(60, 60, 0, { reps: 8 }));
    const text = await (await buildExportFile(db, U)).file.text();
    const rows = parseCsv(text).map((r) => Object.fromEntries(EXPORT_COLUMNS.map((c, i) => [c, r[i]!]))).filter((r) => r.title === "Saturday");
    expect(rows.map((r) => [r.part, r.exercise_title, r.reps, r.duration_seconds, r.wod_result])).toEqual([
      ["Warm-up", "", "", "480", ""],
      ["Pull", "Pullups", "8", "", ""],
      ["Fran", "", "", "300", "5:00"],
    ]);
    const parsed = parseHevyCsv(text);
    expect(parsed).toMatchObject({ wods: 1, skippedRows: [] });
    expect(parsed.workouts.find((w) => w.title === "Saturday")!.exercises).toMatchObject([{ name: "Pullups", sets: [{ reps: 8 }] }]);
  });
});

describe("round trip through the Hevy importer", () => {
  it("re-imports the same workouts, exercises and sets", async () => {
    const db = await seed();
    const text = await (await buildExportFile(db, U)).file.text();

    const parsed = parseHevyCsv(text);
    expect(parsed.skippedRows).toEqual([]);
    // Library names match exactly, even where fuzzy matching alone would hesitate (two bench presses).
    const matches = matchExercises(parsed.exerciseNames, LIBRARY);
    for (const name of parsed.exerciseNames) expect(matches.get(name)).toMatchObject({ sure: true, exerciseId: LIBRARY.find((e) => e.name === name)!.id });
    const mapping = Object.fromEntries([...matches].map(([name, m]) => [name, m.exerciseId]));

    let n = 0;
    // The other account has its own copy of the routine (same name, other id), plus an older deleted one.
    const theirs = { ...ROUTINE, id: id(300), userId: "u2" };
    const deleted = { ...ROUTINE, id: id(301), userId: "u2", updatedAt: "2026-12-05T00:00:00.000Z", deletedAt: "2026-12-05T00:00:00.000Z" };
    const rows = buildImportRows(parsed.workouts, mapping, "u2", [], [deleted, theirs], new Date(), () => id(1000 + ++n));
    expect(rows.duplicates).toBe(0);
    expect(rows).toMatchObject({ linkedToRoutine: 1, routineNotFound: 0 });

    const original = [WORKOUTS[0]!, WORKOUTS[1]!];
    expect(rows.workouts.map((w) => [w.startedAt, w.finishedAt, w.notes])).toEqual(original.map((w) => [w.startedAt, w.finishedAt, w.notes]));
    expect(rows.workouts.map((w) => [w.routineId, w.variant])).toEqual([[theirs.id, "heavy"], [null, null]]);

    // Without a routine of that name the workout is imported unlinked, but keeps its variant.
    const unlinked = buildImportRows(parsed.workouts, mapping, "u2", [], [{ ...theirs, name: "Upper, B" }]);
    expect(unlinked).toMatchObject({ linkedToRoutine: 0, routineNotFound: 1 });
    expect(unlinked.workouts.map((w) => [w.routineId, w.variant])).toEqual([[null, "heavy"], [null, null]]);

    const blocks = rows.workouts.map((w) =>
      rows.workoutExercises
        .filter((we) => we.workoutId === w.id)
        .map((we) => ({
          exerciseId: we.exerciseId,
          notes: we.notes,
          superset: we.supersetGroup,
          sets: rows.workoutSets
            .filter((s) => s.workoutExerciseId === we.id)
            .map((s) => [s.setType, s.weightKg, s.reps, s.durationSeconds, s.distanceM, s.rpe]),
        })),
    );
    expect(blocks).toEqual([
      [
        { exerciseId: BENCH.id, notes: "Pause, 1 s", superset: null, sets: [["warmup", 60, 10, null, null, null], ["normal", 102.5, 5, null, null, 8.5], ["failure", 102.5, 3, null, null, null]] },
        { exerciseId: PULLUP.id, notes: null, superset: 1, sets: [["normal", null, 12, null, null, null]] },
        { exerciseId: INCLINE.id, notes: null, superset: 1, sets: [["dropset", 24, 10, null, null, null]] },
        { exerciseId: PLANK.id, notes: null, superset: null, sets: [["normal", null, null, 75, null, null]] },
      ],
      [{ exerciseId: ROW.id, notes: null, superset: null, sets: [["normal", null, null, 470, 2000, null]] }],
    ]);

    // Importing the export into the same account skips everything.
    expect(buildImportRows(parsed.workouts, mapping, U, original.map((w) => w.startedAt)).duplicates).toBe(2);
  });

  it("prefers a library exercise over a custom one with the same name", () => {
    const custom = exercise(9, "Plank", "duration", true);
    expect(matchExercises(["Plank"], [custom, PLANK]).get("Plank")).toMatchObject({ exerciseId: PLANK.id, sure: true });
  });
});

describe("deliverFile", () => {
  afterEach(() => vi.restoreAllMocks());
  const file = new File(["a,b\r\n"], "x.csv", { type: "text/csv" });

  it("opens the share sheet on a phone that can share files", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await deliverFile(file, { share, canShare: () => true }, true)).toBe("shared");
    expect(share).toHaveBeenCalledWith({ files: [file] });
  });

  it("treats a dismissed share sheet as cancelled and passes other errors on", async () => {
    const abort = Object.assign(new Error("cancel"), { name: "AbortError" });
    expect(await deliverFile(file, { share: vi.fn().mockRejectedValue(abort), canShare: () => true }, true)).toBe("cancelled");
    const notAllowed = Object.assign(new Error("activation"), { name: "NotAllowedError" });
    await expect(deliverFile(file, { share: vi.fn().mockRejectedValue(notAllowed), canShare: () => true }, true)).rejects.toThrow("activation");
  });

  it("downloads on desktops and where files can't be shared", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const share = vi.fn();
    expect(await deliverFile(file, { share, canShare: () => true }, false)).toBe("downloaded");
    expect(await deliverFile(file, { share, canShare: () => false }, true)).toBe("downloaded");
    expect(await deliverFile(file, {}, true)).toBe("downloaded");
    expect(share).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(3);
  });
});
