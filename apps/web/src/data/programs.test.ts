import { GEAR, type Exercise, type Gear } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { NO_EQUIPMENT, weightsAt, type Place } from "./places";
import { buildProgram, DAYS, doseFor, freeName, GOALS, moreFor, needsOf } from "./programs";

const exercise = (over: Partial<Exercise>) => ({ id: "x", name: "Bench", equipment: "barbell", primaryMuscles: ["chest"], trackingType: "weight_reps", ...over }) as Exercise;
const place = (gear: Gear[], over: Partial<Place> = {}): Place => ({ ...NO_EQUIPMENT, id: "p", gear, platesKg: [25, 20, 15, 10, 5, 2.5, 1.25], ...over });
const gym = place([...GEAR]);
const dumbbell = exercise({ equipment: "dumbbell" });

describe("buildProgram", () => {
  it("gives a full week without repeats in a day, whatever equipment there is", () => {
    for (const goal of GOALS) for (const days of DAYS) for (let mask = 0; mask < 1 << GEAR.length; mask++) {
      const here = place(GEAR.filter((_, i) => mask & (1 << i)));
      const p = buildProgram({ goal, days }, () => here);
      expect(new Set(p.days.map((d) => d.name)).size).toBe(days);
      for (const d of p.days) {
        const slugs = d.exercises.map((e) => e.slug);
        if (new Set(slugs).size !== slugs.length || slugs.length < 4) throw new Error(`${goal} ${days} [${here.gear}] ${d.name}: ${slugs}`);
      }
    }
  });
  it("picks each day's exercises from where it is trained", () => {
    const p = buildProgram({ goal: "strength", days: 2 }, (d) => (d ? NO_EQUIPMENT : gym));
    expect(p.days[0]!.exercises[0]!.slug).toBe("Barbell_Squat");
    expect(p.days[1]!.exercises.map((e) => e.slug)).toContain("Calisthenics_Pike_Push_Up");
    expect(p.noBack).toBe(false);
    expect(buildProgram({ goal: "strength", days: 2 }, () => NO_EQUIPMENT).noBack).toBe(true);
  });
});

describe("moreFor", () => {
  const push = (name: string, over: Partial<Exercise> = {}) => exercise({ name, slug: name, category: "strength", instructions: [], isCustom: false, deletedAt: null, ...over });
  it("reads what an exercise needs from its text, and leaves out what a place can't promise", () => {
    expect(needsOf(push("Incline Dumbbell Flyes", { equipment: "dumbbell" }))).toEqual(["dumbbells", "bench"]);
    expect(needsOf(push("Box Squat"))).toEqual(["barbell", "rack"]);
    expect(needsOf(push("Archer Pull-Up", { equipment: "body only" }))).toEqual(["pullupBar"]);
    expect(needsOf(push("Pushups", { equipment: "body only", instructions: ["Lie on the floor."] }))).toEqual([]);
    expect(needsOf(push("Push-Up", { equipment: "body only", instructions: ["Hold the rings."] }))).toBeNull();
    expect(needsOf(push("Sled Row", { equipment: "other" }))).toBeNull();
  });
  it("offers the rest of the library for the same muscles, with the user's own first", () => {
    const library = [
      push("Zottman Press", { equipment: "dumbbell" }), push("Around The Worlds", { equipment: "dumbbell" }), push("Pushups", { equipment: "body only" }),
      push("Incline Flyes", { equipment: "dumbbell" }), push("Curl", { equipment: "dumbbell", primaryMuscles: ["biceps"] }), push("Chest Stretch", { equipment: "body only", category: "stretching" }),
      push("My floor flyes", { equipment: "dumbbell", isCustom: true }), push("My cable flyes", { equipment: "cable", isCustom: true }), push("Gone", { equipment: "dumbbell", deletedAt: "2026-12-01T00:00:00.000Z" }),
    ];
    const names = moreFor({ move: "bench", options: ["Pushups"] }, place(["dumbbells"]), library).map((e) => e.name);
    expect(names).toEqual(["My floor flyes", "Around The Worlds", "Zottman Press"]);
  });
});

describe("weightsAt", () => {
  it("lists what the bar can be loaded to", () => {
    expect(weightsAt(place(["barbell"], { platesKg: [10, 5], maxBarKg: 60 }), exercise({}))).toEqual([20, 30, 40, 50, 60]);
    expect(weightsAt(gym, dumbbell)).toBeNull();
  });
});

describe("doseFor", () => {
  const first = (e: Exercise, best: number | undefined, p: Place, goal: (typeof GOALS)[number] = "strength") => {
    const { list, note } = doseFor(goal, "main", e, best, p);
    return { reps: list[0]!.reps, repsMax: list[0]!.repsMax, kg: list[0]!.weightKg, note };
  };
  it("takes the weight from the log, with reps left at the top of the range", () => {
    expect(first(exercise({}), 100, gym)).toEqual({ reps: 4, repsMax: 6, kg: 77.5, note: null });
    expect(first(exercise({}), undefined, gym).kg).toBeNull();
  });
  it("only suggests weights there are, and adds reps when they are too light", () => {
    const home = place(["dumbbells"], { dumbbells: [6, 10] });
    expect(first(dumbbell, 20, home, "muscle")).toEqual({ reps: 21, repsMax: 25, kg: 10, note: "10 kg is the heaviest here, so more reps" });
  });
  it("builds up reps before a big jump", () => {
    expect(first(dumbbell, 16, place(["dumbbells"], { dumbbells: [10, 16] }), "muscle")).toEqual({ reps: 8, repsMax: 20, kg: 10, note: "Next weight is 16 kg, so build up reps first" });
  });
  it("plans seconds for holds", () => {
    expect(doseFor("muscle", "core", exercise({ trackingType: "duration" }), undefined, gym).list[0]).toMatchObject({ reps: null, durationSeconds: 30 });
  });
});

it("doesn't reuse a routine's name", () => {
  expect(freeName("Push", [{ routine: { name: "Push" } }] as never)).toBe("Push 2");
});
