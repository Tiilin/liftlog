import { estimatedOneRepMax, isWorkingSet, suggestLight, targetFromSets, type Exercise, type TargetSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { weightStep } from "./progression";
import type { RoutineDraft, RoutineFull } from "./routines";
import { effectiveTracking } from "./tracking";

/**
 * Ready-made programs: goal, days per week and equipment give a week of routines. Everything is
 * picked by the rules below on the phone, and becomes ordinary routines when it is added.
 *
 * Every major muscle group is trained at least twice a week, in 2 to 4 sets that end with a few
 * reps left (ACSM 2026). Reps are ranges, so smart progression can take over from the first workout.
 */

export const GOALS = ["strength", "muscle", "fitness"] as const;
export type ProgramGoal = (typeof GOALS)[number];
export const DAYS = [2, 3, 4, 5] as const;
export type ProgramDays = (typeof DAYS)[number];
export const EQUIPMENT = ["gym", "barbell", "dumbbells", "none"] as const;
export type ProgramEquipment = (typeof EQUIPMENT)[number];

export interface Answers {
  goal: ProgramGoal;
  days: ProgramDays;
  equipment: ProgramEquipment;
}

/** Exercises that can stand in for each other, by equipment, first choice first. */
const MOVES = {
  squat: {
    gym: ["Barbell_Squat", "Leg_Press", "Hack_Squat", "Dumbbell_Squat"],
    barbell: ["Barbell_Squat", "Front_Squat_Clean_Grip"],
    dumbbells: ["Dumbbell_Squat", "Plie_Dumbbell_Squat", "Dumbbell_Step_Ups"],
    none: ["Calisthenics_Bulgarian_Split_Squat_Bodyweight", "Bodyweight_Squat", "Calisthenics_Cossack_Squat"],
  },
  hinge: {
    gym: ["Romanian_Deadlift", "Barbell_Deadlift", "Stiff-Legged_Dumbbell_Deadlift"],
    barbell: ["Romanian_Deadlift", "Barbell_Deadlift", "Stiff-Legged_Barbell_Deadlift"],
    dumbbells: ["Stiff-Legged_Dumbbell_Deadlift", "Single_Leg_Glute_Bridge"],
    none: ["Single_Leg_Glute_Bridge", "Butt_Lift_Bridge", "Floor_Glute-Ham_Raise"],
  },
  legCurl: {
    gym: ["Lying_Leg_Curls", "Seated_Leg_Curl", "Standing_Leg_Curl"],
    barbell: ["Stiff-Legged_Barbell_Deadlift", "Romanian_Deadlift"],
    dumbbells: ["Single_Leg_Glute_Bridge", "Stiff-Legged_Dumbbell_Deadlift"],
    none: ["Butt_Lift_Bridge", "Single_Leg_Glute_Bridge", "Floor_Glute-Ham_Raise"],
  },
  lunge: {
    gym: ["Dumbbell_Lunges", "Split_Squat_with_Dumbbells", "Leg_Extensions"],
    barbell: ["Barbell_Lunge", "Barbell_Step_Ups", "Barbell_Walking_Lunge"],
    dumbbells: ["Dumbbell_Lunges", "Split_Squat_with_Dumbbells", "Dumbbell_Rear_Lunge"],
    none: ["Bodyweight_Walking_Lunge", "Step-up_with_Knee_Raise", "Calisthenics_Cossack_Squat"],
  },
  bench: {
    gym: ["Barbell_Bench_Press_-_Medium_Grip", "Dumbbell_Bench_Press", "Machine_Bench_Press", "Pushups"],
    barbell: ["Barbell_Bench_Press_-_Medium_Grip", "Wide-Grip_Barbell_Bench_Press", "Pushups"],
    dumbbells: ["Dumbbell_Bench_Press", "Dumbbell_Bench_Press_with_Neutral_Grip", "Pushups"],
    none: ["Pushups", "Push-Up_Wide", "Incline_Push-Up", "Calisthenics_Knee_Push_Up"],
  },
  incline: {
    gym: ["Incline_Dumbbell_Press", "Barbell_Incline_Bench_Press_-_Medium_Grip", "Smith_Machine_Incline_Bench_Press"],
    barbell: ["Barbell_Incline_Bench_Press_-_Medium_Grip", "Push-Ups_With_Feet_Elevated"],
    dumbbells: ["Incline_Dumbbell_Press", "Incline_Dumbbell_Flyes", "Push-Ups_With_Feet_Elevated"],
    none: ["Push-Ups_With_Feet_Elevated", "Push-Up_Wide", "Incline_Push-Up"],
  },
  press: {
    gym: ["Standing_Military_Press", "Dumbbell_Shoulder_Press", "Machine_Shoulder_Military_Press"],
    barbell: ["Standing_Military_Press", "Seated_Barbell_Military_Press"],
    dumbbells: ["Dumbbell_Shoulder_Press", "Arnold_Dumbbell_Press"],
    none: ["Calisthenics_Pike_Push_Up", "Calisthenics_Pseudo_Planche_Push_Up"],
  },
  row: {
    gym: ["Bent_Over_Barbell_Row", "Seated_Cable_Rows", "One-Arm_Dumbbell_Row"],
    barbell: ["Bent_Over_Barbell_Row", "Reverse_Grip_Bent-Over_Rows"],
    dumbbells: ["One-Arm_Dumbbell_Row", "Bent_Over_Two-Dumbbell_Row", "Dumbbell_Incline_Row"],
    none: ["Inverted_Row", "Bodyweight_Mid_Row"],
  },
  pull: {
    gym: ["Wide-Grip_Lat_Pulldown", "Pullups", "Chin-Up", "Close-Grip_Front_Lat_Pulldown"],
    barbell: ["Pullups", "Chin-Up", "Calisthenics_Negative_Pull_Up"],
    dumbbells: ["Dumbbell_Incline_Row", "Bent_Over_Two-Dumbbell_Row_With_Palms_In", "One-Arm_Dumbbell_Row"],
    none: ["Pullups", "Chin-Up", "Calisthenics_Negative_Pull_Up"],
  },
  sideDelt: {
    gym: ["Side_Lateral_Raise", "Cable_Seated_Lateral_Raise"],
    barbell: ["Upright_Barbell_Row"],
    dumbbells: ["Side_Lateral_Raise", "Seated_Side_Lateral_Raise"],
    none: [],
  },
  rearDelt: {
    gym: ["Face_Pull", "Reverse_Machine_Flyes", "Reverse_Flyes"],
    barbell: ["Barbell_Rear_Delt_Row"],
    dumbbells: ["Reverse_Flyes", "Seated_Bent-Over_Rear_Delt_Raise"],
    none: [],
  },
  biceps: {
    gym: ["Dumbbell_Bicep_Curl", "Hammer_Curls", "Barbell_Curl", "Standing_Biceps_Cable_Curl"],
    barbell: ["Barbell_Curl", "Close-Grip_Standing_Barbell_Curl"],
    dumbbells: ["Dumbbell_Bicep_Curl", "Hammer_Curls", "Incline_Dumbbell_Curl"],
    none: ["Chin-Up"],
  },
  triceps: {
    gym: ["Triceps_Pushdown", "Triceps_Overhead_Extension_with_Rope", "Triceps_Pushdown_-_Rope_Attachment"],
    barbell: ["Close-Grip_Barbell_Bench_Press", "Standing_Overhead_Barbell_Triceps_Extension"],
    dumbbells: ["Standing_Dumbbell_Triceps_Extension", "Seated_Triceps_Press"],
    none: ["Push-Ups_-_Close_Triceps_Position", "Bench_Dips"],
  },
  calves: {
    gym: ["Standing_Calf_Raises", "Seated_Calf_Raise", "Calf_Press_On_The_Leg_Press_Machine"],
    barbell: ["Standing_Barbell_Calf_Raise", "Barbell_Seated_Calf_Raise"],
    dumbbells: ["Standing_Dumbbell_Calf_Raise", "Dumbbell_Seated_One-Leg_Calf_Raise"],
    none: ["Calisthenics_Single_Leg_Calf_Raise_Bodyweight"],
  },
  core: {
    gym: ["Plank", "Cable_Crunch", "Hanging_Leg_Raise", "Dead_Bug"],
    barbell: ["Plank", "Hanging_Leg_Raise", "Dead_Bug"],
    dumbbells: ["Plank", "Dead_Bug", "Side_Bridge"],
    none: ["Plank", "Hanging_Leg_Raise", "Calisthenics_Hollow_Body_Hold", "Dead_Bug"],
  },
} satisfies Record<string, Record<ProgramEquipment, string[]>>;
type Move = keyof typeof MOVES;

/** How much a slot matters: the big lifts, the ones that support them, and small extras left out when the goal is to stay fit. */
type Role = "main" | "support" | "extra" | "core";
type Slot = [move: Move, role: Role, choice?: number];
interface DayPlan {
  name: string;
  slots: Slot[];
}

const FULL: DayPlan[] = [
  { name: "Full body A", slots: [["squat", "main"], ["bench", "main"], ["row", "main"], ["legCurl", "support"], ["sideDelt", "extra"], ["core", "core"]] },
  { name: "Full body B", slots: [["hinge", "main"], ["press", "main"], ["pull", "main"], ["lunge", "support"], ["incline", "support"], ["core", "core", 1]] },
  { name: "Full body C", slots: [["squat", "main", 1], ["incline", "main"], ["row", "main", 1], ["hinge", "support", 1], ["biceps", "extra"], ["triceps", "extra"]] },
];
const UPPER_A: DayPlan = { name: "Upper A", slots: [["bench", "main"], ["row", "main"], ["press", "support"], ["pull", "support"], ["biceps", "extra"], ["triceps", "extra"]] };
const LOWER_A: DayPlan = { name: "Lower A", slots: [["squat", "main"], ["legCurl", "support"], ["lunge", "support"], ["calves", "extra"], ["core", "core"]] };
const UPPER_B: DayPlan = { name: "Upper B", slots: [["incline", "main"], ["pull", "main", 1], ["row", "support", 1], ["press", "support", 1], ["sideDelt", "extra"], ["rearDelt", "extra"]] };
const LOWER_B: DayPlan = { name: "Lower B", slots: [["hinge", "main", 1], ["squat", "main", 1], ["lunge", "support", 1], ["calves", "extra", 1], ["core", "core", 1]] };
const PUSH: DayPlan = { name: "Push", slots: [["press", "main", 1], ["incline", "main"], ["bench", "support", 1], ["sideDelt", "extra"], ["triceps", "extra", 1]] };
const PULL: DayPlan = { name: "Pull", slots: [["pull", "main", 1], ["row", "main", 1], ["rearDelt", "extra"], ["biceps", "extra", 1], ["core", "core", 1]] };

/** Weekdays (0 = Monday) are a suggestion only, with rest between hard days for the same muscles. */
const WEEKS: Record<ProgramDays, { title: string; why: string; weekdays: number[]; plans: DayPlan[] }> = {
  2: { title: "Full body, twice a week", why: "The whole body both times, so every muscle is trained twice even with two workouts.", weekdays: [0, 3], plans: FULL.slice(0, 2) },
  3: { title: "Full body, three days", why: "The whole body every time, with different exercises and a day of rest in between.", weekdays: [0, 2, 4], plans: FULL },
  4: { title: "Upper and lower body", why: "Two days for the upper body and two for the legs, so each half rests while you train the other.", weekdays: [0, 1, 3, 4], plans: [UPPER_A, LOWER_A, UPPER_B, LOWER_B] },
  5: { title: "Upper, lower, push, pull, legs", why: "Everything twice a week, spread over five shorter workouts.", weekdays: [0, 1, 3, 4, 5], plans: [UPPER_A, LOWER_A, PUSH, PULL, { ...LOWER_B, name: "Legs" }] },
};

type Dose = { sets: number; reps: [number, number]; rest: number };
const DOSES: Record<ProgramGoal, Record<Exclude<Role, "core">, Dose>> = {
  strength: { main: { sets: 4, reps: [4, 6], rest: 180 }, support: { sets: 3, reps: [6, 8], rest: 120 }, extra: { sets: 2, reps: [8, 12], rest: 90 } },
  muscle: { main: { sets: 4, reps: [8, 10], rest: 120 }, support: { sets: 3, reps: [8, 12], rest: 90 }, extra: { sets: 3, reps: [10, 15], rest: 60 } },
  fitness: { main: { sets: 3, reps: [8, 12], rest: 90 }, support: { sets: 2, reps: [10, 12], rest: 60 }, extra: { sets: 2, reps: [12, 15], rest: 60 } },
};
/** Without weights to add, the range is wider. */
const BODY_REPS: [number, number] = [6, 15];
const HOLD_SECONDS = 30;

export interface ProgramExercise {
  slug: string;
  /** What it can be swapped for, itself included. */
  options: string[];
  role: Role;
}
export interface ProgramDay {
  name: string;
  weekday: number;
  exercises: ProgramExercise[];
}
export interface Program {
  title: string;
  why: string;
  goal: ProgramGoal;
  days: ProgramDay[];
}

export function buildProgram({ goal, days, equipment }: Answers): Program {
  const week = WEEKS[days];
  return {
    title: week.title,
    why: week.why,
    goal,
    days: week.plans.map((plan, d) => {
      const used = new Set<string>();
      const exercises: ProgramExercise[] = [];
      for (const [move, role, choice = 0] of plan.slots) {
        if (role === "extra" && goal === "fitness") continue;
        const options: string[] = MOVES[move][equipment];
        // From the slot's own choice on, skipping what the day already has.
        const slug = options.map((_, i) => options[(choice + i) % options.length]!).find((s) => !used.has(s));
        if (!slug) continue;
        used.add(slug);
        exercises.push({ slug, options, role });
      }
      return { name: plan.name, weekday: week.weekdays[d]!, exercises };
    }),
  };
}

export const programSlugs = (): string[] => [...new Set(Object.values(MOVES).flatMap((m) => Object.values(m).flat()))];

/** The planned sets of an exercise and the rest between them. `best` is the estimated one-rep max from the log. */
export function doseFor(goal: ProgramGoal, role: Role, exercise: Exercise, best: number | undefined): { list: TargetSet[]; rest: number } {
  const dose: Dose = role === "core" ? { sets: 3, reps: [10, 15], rest: 60 } : DOSES[goal][role];
  const tracking = effectiveTracking(exercise, undefined);
  const set: TargetSet = { setType: "normal", reps: null, repsMax: null, weightKg: null, durationSeconds: null, distanceM: null };
  if (tracking === "duration") set.durationSeconds = HOLD_SECONDS;
  else [set.reps, set.repsMax] = tracking === "reps_only" ? BODY_REPS : dose.reps;
  if (tracking === "weight_reps" && best) {
    // The top of the range with two reps left.
    const kg = best / (1 + (dose.reps[1] + 2) / 30);
    const step = weightStep(exercise, kg);
    set.weightKg = Math.floor(kg / step) * step || null;
  }
  return { list: Array.from({ length: dose.sets }, () => ({ ...set })), rest: dose.rest };
}

/** Best estimated one-rep max of the last three months, by exercise id. */
export async function recentBests(db: LiftlogDB, userId: string, exerciseIds: string[], now = Date.now()): Promise<Map<string, number>> {
  const since = new Date(now - 90 * 86_400_000).toISOString();
  const out = new Map<string, number>();
  const logged = await db.workoutExercises.where("exerciseId").anyOf(exerciseIds).filter((w) => !w.deletedAt && w.userId === userId).toArray();
  const byId = new Map(logged.map((w) => [w.id, w.exerciseId]));
  const sets = await db.workoutSets.where("workoutExerciseId").anyOf([...byId.keys()]).filter((s) => !s.deletedAt && !!s.completedAt && s.completedAt >= since && isWorkingSet(s)).toArray();
  for (const s of sets) {
    const kg = estimatedOneRepMax(s.weightKg, s.reps);
    const id = byId.get(s.workoutExerciseId)!;
    if (kg && kg > (out.get(id) ?? 0)) out.set(id, kg);
  }
  return out;
}

/** Minutes a day takes: about 40 s a set and its rest, a minute to change exercise and five to warm up. */
export function minutesFor(entries: { list: TargetSet[]; rest: number }[]): number {
  const seconds = entries.reduce((n, e) => n + e.list.length * (40 + e.rest) + 60, 300);
  return Math.round(seconds / 300) * 5;
}

/** A day as an ordinary routine. */
export function dayDraft(name: string, entries: { exercise: Exercise; list: TargetSet[]; rest: number }[]): RoutineDraft {
  return {
    name,
    notes: "",
    variantsEnabled: false,
    alternation: "weekly",
    heavyWeekParity: "even",
    exercises: entries.map(({ exercise, list, rest }) => {
      const heavy = targetFromSets(list);
      return { exerciseId: exercise.id, notes: "", supersetGroup: null, restSeconds: rest, heavy, light: suggestLight(heavy) };
    }),
  };
}

/** `name`, or "name 2" when a routine already has it. */
export function freeName(name: string, taken: readonly RoutineFull[]): string {
  const names = new Set(taken.map((r) => r.routine.name));
  let n = 1;
  while (names.has(n === 1 ? name : `${name} ${n}`)) n++;
  return n === 1 ? name : `${name} ${n}`;
}
