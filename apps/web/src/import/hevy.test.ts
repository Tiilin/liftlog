import type { Exercise } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { buildImportRows, matchExercises, parseCsv, parseHevyCsv, parseHevyDate, splitHevyName } from "./hevy";

const HEADER = "title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe";

const CSV = [
  HEADER,
  `"Push, heavy","15 Jan 2024, 10:00","15 Jan 2024, 11:15","Felt ""strong""",Bench Press (Barbell),,Pause reps,0,warmup,60,10,,,`,
  `"Push, heavy","15 Jan 2024, 10:00","15 Jan 2024, 11:15","Felt ""strong""",Bench Press (Barbell),,Pause reps,1,normal,100,5,,,8.5`,
  `"Push, heavy","15 Jan 2024, 10:00","15 Jan 2024, 11:15","Felt ""strong""",Triceps Rope Pushdown,0,,0,dropset,30,12,,,`,
  `"Push, heavy","15 Jan 2024, 10:00","15 Jan 2024, 11:15","Felt ""strong""",Lateral Raise (Dumbbell),0,,0,failure,10,15,,,`,
  `Cardio,"16 Jan 2024, 07:30","16 Jan 2024, 08:00",,Treadmill,,,0,normal,,,5.2,1800,`,
  `Broken,not a date,,,Squat (Barbell),,,0,normal,100,5,,,`,
].join("\r\n");

const ex = (slug: string, name: string, equipment: string | null): Exercise =>
  ({ id: `id-${slug}`, slug, name, equipment, primaryMuscles: ["chest"] }) as unknown as Exercise;
const LIB = [
  ex("Barbell_Bench_Press_-_Medium_Grip", "Barbell Bench Press - Medium Grip", "barbell"),
  ex("Dumbbell_Bench_Press", "Dumbbell Bench Press", "dumbbell"),
  ex("Triceps_Pushdown_-_Rope_Attachment", "Triceps Pushdown - Rope Attachment", "cable"),
  ex("Side_Lateral_Raise", "Side Lateral Raise", "dumbbell"),
  ex("Running_Treadmill", "Running, Treadmill", "machine"),
  ex("Front_Raise_And_Pullover", "Front Raise And Pullover", "barbell"),
  ex("Seated_Dumbbell_Curl", "Seated Dumbbell Curl", "dumbbell"),
  ex("Zercher_Squats", "Zercher Squats", "barbell"),
];

describe("CSV and dates", () => {
  it("reads quotes, doubled quotes, commas and CRLF", () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
  });

  it("understands Hevy's date formats as local time", () => {
    expect(parseHevyDate("15 Jan 2024, 10:00")).toEqual(new Date(2024, 0, 15, 10, 0));
    expect(parseHevyDate("2024-01-15 10:00:00")).toEqual(new Date(2024, 0, 15, 10, 0));
    expect(parseHevyDate("Jan 15, 2024, 7:05 PM")).toEqual(new Date(2024, 0, 15, 19, 5));
    expect(parseHevyDate("yesterday")).toBeNull();
  });
});

describe("parseHevyCsv", () => {
  it("groups sets into workouts and exercises, keeps types, notes and supersets", () => {
    const r = parseHevyCsv(CSV);
    expect(r.skippedRows).toEqual([7]);
    expect(r.exerciseNames).toEqual(["Bench Press (Barbell)", "Triceps Rope Pushdown", "Lateral Raise (Dumbbell)", "Treadmill"]);
    expect(r.workouts).toHaveLength(2);
    const push = r.workouts[0]!;
    expect(push.notes).toBe('Push, heavy\n\nFelt "strong"');
    expect(push.startedAt).toBe(new Date(2024, 0, 15, 10, 0).toISOString());
    expect(push.finishedAt).toBe(new Date(2024, 0, 15, 11, 15).toISOString());
    expect(push.exercises.map((e) => [e.name, e.sets.length, e.supersetGroup])).toEqual([
      ["Bench Press (Barbell)", 2, null],
      ["Triceps Rope Pushdown", 1, 1],
      ["Lateral Raise (Dumbbell)", 1, 1],
    ]);
    expect(push.exercises[0]!.notes).toBe("Pause reps");
    expect(push.exercises[0]!.sets[1]).toEqual({ setType: "normal", weightKg: 100, reps: 5, durationSeconds: null, distanceM: null, rpe: 8.5 });
    expect(push.exercises.map((e) => e.sets[0]!.setType)).toEqual(["warmup", "dropset", "failure"]);
    expect(r.workouts[1]!.exercises[0]!.sets[0]).toMatchObject({ distanceM: 5200, durationSeconds: 1800, weightKg: null });
  });

  it("converts pounds and miles", () => {
    const csv = `title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_miles,duration_seconds,rpe\nA,"1 Feb 2024, 18:00",,,Squat (Barbell),,,0,normal,225,5,1,,`;
    const s = parseHevyCsv(csv).workouts[0]!.exercises[0]!.sets[0]!;
    expect(s.weightKg).toBe(102.06);
    expect(s.distanceM).toBe(1609.34);
  });

  it("rejects files that aren't a Hevy export", () => {
    expect(() => parseHevyCsv("Date,Workout Name,Exercise Name\n")).toThrow(/Hevy workout export/);
  });
});

describe("matchExercises", () => {
  it("uses the alias table, remembered choices and careful fuzzy matching", () => {
    const m = matchExercises(
      ["Bench Press (Barbell)", "Lateral Raise (Dumbbell)", "Front Raise (Barbell)", "Seated Dumbbell Curl", "Zercher Squat", "Mystery Move"],
      LIB,
      { "Seated Dumbbell Curl": "id-Dumbbell_Bench_Press" },
    );
    expect(m.get("Bench Press (Barbell)")).toMatchObject({ exerciseId: "id-Barbell_Bench_Press_-_Medium_Grip", sure: true });
    expect(m.get("Lateral Raise (Dumbbell)")).toMatchObject({ exerciseId: "id-Side_Lateral_Raise", sure: true });
    expect(m.get("Seated Dumbbell Curl")).toMatchObject({ exerciseId: "id-Dumbbell_Bench_Press", sure: true }); // remembered wins
    expect(m.get("Zercher Squat")).toMatchObject({ exerciseId: "id-Zercher_Squats", sure: true });
    expect(m.get("Front Raise (Barbell)")!.sure).toBe(false); // the candidate adds "pullover"
    expect(m.get("Mystery Move")).toMatchObject({ exerciseId: null, sure: false, suggestions: [] });
  });

  it("splits equipment from the name", () => {
    expect(splitHevyName("Bench Press (Barbell)")).toEqual({ base: "Bench Press", equipment: "barbell" });
    expect(splitHevyName("Butterfly (Pec Deck)")).toEqual({ base: "Butterfly (Pec Deck)", equipment: undefined });
  });
});

describe("buildImportRows", () => {
  it("builds synced rows, skips left-out exercises and workouts that already exist", () => {
    const parsed = parseHevyCsv(CSV).workouts;
    let n = 0;
    const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
    const rows = buildImportRows(
      parsed,
      { "Bench Press (Barbell)": "b", "Triceps Rope Pushdown": "t", "Lateral Raise (Dumbbell)": null, Treadmill: "r" },
      "u1",
      [new Date(2024, 0, 16, 7, 30, 20).toISOString()],
      [],
      new Date("2026-12-18T09:00:00Z"),
      uuid,
    );
    expect(rows.duplicates).toBe(1);
    expect(rows.workouts).toHaveLength(1);
    expect(rows.workoutExercises.map((e) => [e.exerciseId, e.position])).toEqual([["b", 0], ["t", 1]]);
    expect(rows.workoutSets).toHaveLength(3);
    expect(rows.workoutSets.every((s) => s.completedAt === parsed[0]!.finishedAt && s.userId === "u1")).toBe(true);
    // A Hevy file has no routines or variants.
    expect(rows.workouts[0]).toMatchObject({ routineId: null, variant: null });
    expect(rows).toMatchObject({ linkedToRoutine: 0, routineNotFound: 0 });
  });

  it("links a Crosscut export's routine by exact name and keeps its variant", () => {
    const csv = [
      `${HEADER},routine_name,variant,tracking_type`,
      `Push,"1 Dec 2026, 18:00","1 Dec 2026, 19:00",,Squat,,,0,normal,100,5,,,,Push,heavy,weight_reps`,
      `push,"3 Dec 2026, 18:00","3 Dec 2026, 19:00",,Squat,,,0,normal,80,5,,,,push,light,weight_reps`,
      `Legs,"5 Dec 2026, 18:00","5 Dec 2026, 19:00",,Squat,,,0,normal,90,5,,,,,odd,weight_reps`,
    ].join("\n");
    const parsed = parseHevyCsv(csv).workouts;
    expect(parsed.map((w) => [w.routineName, w.variant])).toEqual([["Push", "heavy"], ["push", "light"], [null, null]]);
    const routine = (id: string, name: string, updatedAt: string) => ({ id, name, updatedAt, deletedAt: null });
    const rows = buildImportRows(parsed, { Squat: "s" }, "u1", [], [routine("old", "Push", "2026-01-01T00:00:00Z"), routine("new", "Push", "2026-06-01T00:00:00Z")]);
    // Exact (case-sensitive) name; the most recently edited routine wins when two share a name.
    expect(rows.workouts.map((w) => [w.routineId, w.variant])).toEqual([["new", "heavy"], [null, "light"], [null, null]]);
    expect(rows).toMatchObject({ linkedToRoutine: 1, routineNotFound: 1 });
  });
});
