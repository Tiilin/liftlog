import { estimatedOneRepMax, formatKg, isWorkingSet, suggestLight, targetFromSets, type Exercise, type Gear, type TargetSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { NO_EQUIPMENT, weightsAt, type Place } from "./places";
import { repsToJump, weightStep } from "./progression";
import type { RoutineDraft, RoutineFull } from "./routines";
import { effectiveTracking } from "./tracking";
import { inCircuit } from "./workouts";

/**
 * Ready-made programs: goal, days per week and where you train give a week of routines. Everything is
 * picked by the rules below on the phone, and becomes ordinary routines when it is added.
 *
 * Every big muscle group is trained at least twice a week, in 2 to 4 sets that end with a few
 * reps left (ACSM 2026). Reps are ranges, so smart progression can take over from the first workout.
 */

export const GOALS = ["strength", "muscle", "fitness"] as const;
export type ProgramGoal = (typeof GOALS)[number];
export const DAYS = [2, 3, 4, 5] as const;
export type ProgramDays = (typeof DAYS)[number];
export interface Answers {
  goal: ProgramGoal;
  days: ProgramDays;
}

/**
 * Exercises that can stand in for each other, first choice first, with what each one needs. A place
 * gets the ones it has the equipment for, so a gym starts at the top and a bare floor at the end.
 */
const MOVES = {
  squat: [
    ["Barbell_Squat", "barbell", "rack"], ["Leg_Press", "machines"], ["Hack_Squat", "machines"], ["Front_Squat_Clean_Grip", "barbell", "rack"], ["Dumbbell_Squat", "dumbbells"], ["Goblet_Squat", "kettlebells"],
    ["Plie_Dumbbell_Squat", "dumbbells"], ["Squats_-_With_Bands", "bands"], ["Calisthenics_Bulgarian_Split_Squat_Bodyweight"], ["Bodyweight_Squat"], ["Calisthenics_Cossack_Squat"],
  ],
  hinge: [
    ["Romanian_Deadlift", "barbell"], ["Barbell_Deadlift", "barbell"], ["Stiff-Legged_Dumbbell_Deadlift", "dumbbells"], ["Kettlebell_One-Legged_Deadlift", "kettlebells"], ["One-Arm_Kettlebell_Swings", "kettlebells"],
    ["Single_Leg_Glute_Bridge"], ["Butt_Lift_Bridge"],
  ],
  legCurl: [
    ["Lying_Leg_Curls", "machines"], ["Seated_Leg_Curl", "machines"], ["Stiff-Legged_Barbell_Deadlift", "barbell"], ["Stiff-Legged_Dumbbell_Deadlift", "dumbbells"], ["Kettlebell_One-Legged_Deadlift", "kettlebells"],
    ["Butt_Lift_Bridge"], ["Single_Leg_Glute_Bridge"],
  ],
  lunge: [
    ["Dumbbell_Lunges", "dumbbells"], ["Split_Squat_with_Dumbbells", "dumbbells"], ["Leg_Extensions", "machines"], ["Barbell_Lunge", "barbell", "rack"], ["Barbell_Step_Ups", "barbell", "rack", "bench"],
    ["Bodyweight_Walking_Lunge"], ["Step-up_with_Knee_Raise"], ["Calisthenics_Cossack_Squat"],
  ],
  bench: [
    ["Barbell_Bench_Press_-_Medium_Grip", "barbell", "rack", "bench"], ["Dumbbell_Bench_Press", "dumbbells", "bench"], ["Machine_Bench_Press", "machines"], ["Dumbbell_Floor_Press", "dumbbells"], ["One-Arm_Kettlebell_Floor_Press", "kettlebells"],
    ["Pushups"], ["Push-Up_Wide"], ["Incline_Push-Up"], ["Calisthenics_Knee_Push_Up"],
  ],
  incline: [
    ["Incline_Dumbbell_Press", "dumbbells", "bench"], ["Barbell_Incline_Bench_Press_-_Medium_Grip", "barbell", "rack", "bench"], ["Smith_Machine_Incline_Bench_Press", "machines"], ["Dumbbell_Floor_Press", "dumbbells"],
    ["Decline_Push-Up"], ["Push-Up_Wide"], ["Incline_Push-Up"],
  ],
  press: [
    ["Standing_Military_Press", "barbell"], ["Dumbbell_Shoulder_Press", "dumbbells"], ["Machine_Shoulder_Military_Press", "machines"], ["Arnold_Dumbbell_Press", "dumbbells"], ["Two-Arm_Kettlebell_Military_Press", "kettlebells"], ["Shoulder_Press_-_With_Bands", "bands"],
    ["Calisthenics_Pike_Push_Up"], ["Calisthenics_Pseudo_Planche_Push_Up"],
  ],
  row: [
    ["Bent_Over_Barbell_Row", "barbell"], ["Seated_Cable_Rows", "cables"], ["One-Arm_Dumbbell_Row", "dumbbells", "bench"], ["Bent_Over_Two-Dumbbell_Row", "dumbbells"], ["Reverse_Grip_Bent-Over_Rows", "barbell"], ["One-Arm_Kettlebell_Row", "kettlebells"], ["Two-Arm_Kettlebell_Row", "kettlebells"],
    ["Inverted_Row", "barbell", "rack"], ["Bodyweight_Mid_Row", "pullupBar"],
  ],
  pull: [
    ["Wide-Grip_Lat_Pulldown", "cables"], ["Pullups", "pullupBar"], ["Chin-Up", "pullupBar"], ["Close-Grip_Front_Lat_Pulldown", "cables"], ["Calisthenics_Negative_Pull_Up", "pullupBar"], ["Dumbbell_Incline_Row", "dumbbells", "bench"], ["Bent_Over_Two-Dumbbell_Row_With_Palms_In", "dumbbells"], ["Two-Arm_Kettlebell_Row", "kettlebells"],
  ],
  sideDelt: [["Side_Lateral_Raise", "dumbbells"], ["Cable_Seated_Lateral_Raise", "cables"], ["Upright_Barbell_Row", "barbell"], ["Lateral_Raise_-_With_Bands", "bands"]],
  rearDelt: [["Face_Pull", "cables"], ["Reverse_Machine_Flyes", "machines"], ["Reverse_Flyes", "dumbbells", "bench"], ["Seated_Bent-Over_Rear_Delt_Raise", "dumbbells"], ["Barbell_Rear_Delt_Row", "barbell"], ["Band_Pull_Apart", "bands"]],
  biceps: [["Dumbbell_Bicep_Curl", "dumbbells"], ["Hammer_Curls", "dumbbells"], ["Barbell_Curl", "barbell"], ["Standing_Biceps_Cable_Curl", "cables"], ["Chin-Up", "pullupBar"]],
  triceps: [
    ["Triceps_Pushdown", "cables"], ["Triceps_Overhead_Extension_with_Rope", "cables"], ["Standing_Dumbbell_Triceps_Extension", "dumbbells"], ["Close-Grip_Barbell_Bench_Press", "barbell", "rack", "bench"], ["Dips_-_Triceps_Version", "dipBars"], ["Speed_Band_Overhead_Triceps", "bands"],
    ["Push-Ups_-_Close_Triceps_Position"], ["Bench_Dips"],
  ],
  calves: [["Standing_Calf_Raises", "machines"], ["Seated_Calf_Raise", "machines"], ["Standing_Dumbbell_Calf_Raise", "dumbbells"], ["Standing_Barbell_Calf_Raise", "barbell", "rack"], ["Calisthenics_Single_Leg_Calf_Raise_Bodyweight"]],
  core: [["Plank"], ["Cable_Crunch", "cables"], ["Hanging_Leg_Raise", "pullupBar"], ["Dead_Bug"], ["Calisthenics_Hollow_Body_Hold"], ["Side_Bridge"]],
} satisfies Record<string, [slug: string, ...needs: Gear[]][]>;
export type Move = keyof typeof MOVES;

/** The exercises for a movement that can be done at a place. */
function optionsAt(place: Place, move: Move): string[] {
  const all: [string, ...Gear[]][] = MOVES[move];
  return all.filter(([, ...needs]) => needs.every((n) => place.gear.includes(n))).map(([slug]) => slug);
}

/** The muscles each movement is for, to find more exercises in the library that do the same job. */
const TRAINS: Record<Move, string[]> = {
  squat: ["quadriceps"], lunge: ["quadriceps", "glutes"], hinge: ["hamstrings", "glutes", "lower back"], legCurl: ["hamstrings", "glutes"],
  bench: ["chest"], incline: ["chest"], press: ["shoulders"], sideDelt: ["shoulders"], rearDelt: ["shoulders"],
  row: ["middle back", "lats"], pull: ["lats", "middle back"], biceps: ["biceps"], triceps: ["triceps"], calves: ["calves"], core: ["abdominals"],
};
const EQUIPMENT_GEAR: Record<string, Gear | null> = { barbell: "barbell", "e-z curl bar": "barbell", dumbbell: "dumbbells", kettlebells: "kettlebells", bands: "bands", cable: "cables", machine: "machines", "body only": null };
const MORE_CATEGORIES = new Set(["strength", "powerlifting"]);
const MORE_TRACKING = new Set(["weight_reps", "reps_only", "duration"]);

/**
 * What a library exercise needs, or null when a place can't promise it (rings, sleds, a partner).
 * The library only names one piece of equipment, so the rest is read from the name and the
 * instructions. When in doubt it asks for more: a missing choice beats one that can't be done.
 */
export function needsOf(e: Pick<Exercise, "name" | "equipment" | "instructions">): Gear[] | null {
  const own = EQUIPMENT_GEAR[e.equipment ?? ""];
  if (own === undefined) return null;
  const text = `${e.name} ${(e.instructions ?? []).join(" ")}`.toLowerCase();
  if (/partner|\brings?\b|\bstraps?\b|suspen|\bsled|\bchains?\b|exercise ball|stability ball|medicine ball|manual|\bpole\b|preacher|\btowel/.test(text)) return null;
  const needs: Gear[] = own ? [own] : [];
  if (own === "machines" || own === "cables") return needs;
  if (own === null) for (const [word, gear] of [["dumbbell", "dumbbells"], ["kettlebell", "kettlebells"], ["barbell", "barbell"]] as const) if (text.includes(word)) needs.push(gear);
  if (/\bbench|incline|decline/.test(text)) needs.push("bench");
  if (own === "barbell" && /\brack|squat|bench press/.test(text)) needs.push("rack");
  if (own !== "bands" && /\bbands?\b/.test(text)) needs.push("bands");
  if (/pulley|\bcable/.test(text)) needs.push("cables");
  if (/parallel bars?|dip bars?|\bdips?\b/.test(text)) needs.push("dipBars");
  else if (own === null && !needs.includes("barbell") && /pull-?ups?\b|chin-?ups?\b|hanging|muscle-?up|\bbars?\b/.test(text)) needs.push("pullupBar");
  return needs;
}

/** Everything else in the library for the same muscles that can be done at a place, the user's own exercises included, by name. */
export function moreFor({ move, options }: Pick<ProgramExercise, "move" | "options">, place: Place, library: readonly Exercise[]): Exercise[] {
  return library
    .filter((e) => {
      if (e.deletedAt || options.includes(e.slug) || !MORE_TRACKING.has(e.trackingType) || !e.primaryMuscles.some((m) => TRAINS[move].includes(m))) return false;
      // Their own exercise needs no guessing: only the equipment they gave it counts.
      const needs = e.isCustom ? [EQUIPMENT_GEAR[e.equipment ?? ""] ?? null].filter((g) => g !== null) : MORE_CATEGORIES.has(e.category) ? needsOf(e) : null;
      return !!needs?.every((g) => place.gear.includes(g));
    })
    .sort((a, b) => Number(b.isCustom) - Number(a.isCustom) || a.name.localeCompare(b.name));
}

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
const LOWER_B: DayPlan = { name: "Lower B", slots: [["hinge", "main", 1], ["squat", "main", 1], ["legCurl", "support", 1], ["calves", "extra", 1], ["core", "core", 1]] };
const PUSH: DayPlan = { name: "Push", slots: [["press", "main", 1], ["incline", "main"], ["bench", "support", 1], ["sideDelt", "extra"], ["triceps", "extra", 1]] };
const PULL: DayPlan = { name: "Pull", slots: [["pull", "main", 1], ["row", "main", 1], ["rearDelt", "extra"], ["biceps", "extra", 1], ["core", "core", 1]] };

/** Weekdays (0 = Monday) are a suggestion only, with rest between hard days for the same muscles. */
const WEEKS: Record<ProgramDays, { title: string; why: string; weekdays: number[]; plans: DayPlan[] }> = {
  2: { title: "Full body, twice a week", why: "The whole body both times, so every big muscle group is trained twice.", weekdays: [0, 3], plans: FULL.slice(0, 2) },
  3: { title: "Full body, three days", why: "The whole body every time, with different exercises and a day of rest in between.", weekdays: [0, 2, 4], plans: FULL },
  4: { title: "Upper and lower body", why: "Two days for the upper body and two for the legs, so each half rests while you train the other.", weekdays: [0, 1, 3, 4], plans: [UPPER_A, LOWER_A, UPPER_B, LOWER_B] },
  5: { title: "Upper, lower, push, pull, legs", why: "Every big muscle group twice a week, spread over five workouts.", weekdays: [0, 1, 3, 4, 5], plans: [UPPER_A, LOWER_A, PUSH, PULL, { ...LOWER_B, name: "Legs" }] },
};

export type Dose = { sets: number; reps: [number, number]; rest: number };
const DOSES: Record<ProgramGoal, Record<Exclude<Role, "core">, Dose>> = {
  strength: { main: { sets: 4, reps: [4, 6], rest: 180 }, support: { sets: 3, reps: [6, 8], rest: 120 }, extra: { sets: 2, reps: [8, 12], rest: 90 } },
  muscle: { main: { sets: 4, reps: [8, 10], rest: 120 }, support: { sets: 3, reps: [8, 12], rest: 90 }, extra: { sets: 3, reps: [10, 15], rest: 90 } },
  fitness: { main: { sets: 3, reps: [8, 12], rest: 90 }, support: { sets: 2, reps: [10, 12], rest: 60 }, extra: { sets: 2, reps: [12, 15], rest: 60 } },
};
/** Without weights to add, the range is wider. */
const BODY_REPS: [number, number] = [6, 15];
const HOLD_SECONDS = 30;

export interface ProgramExercise {
  slug: string;
  move: Move;
  /** The best ones for the job, itself included, first choice first. `moreFor()` has the rest. */
  options: string[];
  role: Role;
  /** Sets on top of the usual, so the muscle gets enough over the week. */
  more?: number;
}
export interface ProgramDay {
  name: string;
  weekday: number;
  place: Place;
  exercises: ProgramExercise[];
}
export interface Program {
  title: string;
  why: string;
  goal: ProgramGoal;
  days: ProgramDay[];
  /** Nothing at any of the places trains the back. */
  noBack: boolean;
}

/** A day shorter than this is filled up, when the place leaves many slots empty. */
const FEWEST = 4;
const FILL: Slot[] = [["core", "core", 2], ["bench", "support", 1], ["lunge", "support", 1], ["triceps", "support"], ["squat", "support", 1]];

const trainsBack = (place: Place) => optionsAt(place, "row").length > 0 || optionsAt(place, "pull").length > 0;

/** Muscle grows more from ten sets a week and up (ACSM 2026). */
const ENOUGH_SETS = 10;
const MOST_SETS = 5;
const BIG: Move[][] = [["bench", "incline"], ["row", "pull"], ["squat", "lunge"], ["hinge", "legCurl"]];
function topUp(days: ProgramDay[]) {
  for (const moves of BIG) {
    const all = days.flatMap((d) => d.exercises).filter((e) => moves.includes(e.move) && e.role !== "core");
    const sets = (e: ProgramExercise) => DOSES.muscle[e.role as Exclude<Role, "core">].sets + (e.more ?? 0);
    for (let total = all.reduce((n, e) => n + sets(e), 0); total < ENOUGH_SETS; total++) {
      const least = all.filter((e) => sets(e) < MOST_SETS).sort((a, b) => sets(a) - sets(b))[0];
      if (!least) break;
      least.more = (least.more ?? 0) + 1;
    }
  }
}

/** `placeAt` gives where each day is trained. */
export function buildProgram({ goal, days }: Answers, placeAt: (day: number) => Place): Program {
  const week = WEEKS[days];
  const program: Program = {
    title: week.title,
    why: week.why,
    goal,
    noBack: week.plans.every((_, d) => !trainsBack(placeAt(d))),
    days: week.plans.map((planned, d) => {
      const place = placeAt(d);
      // There is no pull day without something to pull.
      const plan = planned === PULL && !trainsBack(place) ? { ...FULL[0]!, name: "Full body" } : planned;
      const used = new Set<string>();
      const exercises: ProgramExercise[] = [];
      const add = ([move, role, choice = 0]: Slot) => {
        const options = optionsAt(place, move);
        // From the slot's own choice on, skipping what the day already has.
        const slug = options.map((_, i) => options[(choice + i) % options.length]!).find((s) => !used.has(s));
        if (!slug) return;
        used.add(slug);
        exercises.push({ slug, move, options, role });
      };
      plan.slots.filter(([, role]) => role !== "extra" || goal !== "fitness").forEach(add);
      // The only other shoulder day of a short week is day B. Last, so that the rows before it keep their places.
      if (goal === "fitness" && plan === FULL[0] && days < 4) add(["sideDelt", "extra"]);
      for (const slot of FILL) if (exercises.length < FEWEST) add(slot);
      return { name: plan.name, weekday: week.weekdays[d]!, place, exercises };
    }),
  };
  if (goal === "muscle") topUp(program.days);
  return program;
}

export const programSlugs = (): string[] => [...new Set(Object.values(MOVES).flatMap((m) => m.map(([slug]) => slug)))];

/** Beyond this many reps the weight is too light to plan with. */
const MOST_REPS = 25;

/**
 * The planned sets of an exercise and the rest between them. `best` is the estimated one-rep max
 * from the log. Where the weights are few, the reps make up for it, and `note` says why.
 */
export function doseFor(goal: ProgramGoal, role: Role, exercise: Exercise, best: number | undefined, place: Place): { list: TargetSet[]; rest: number; note: string | null } {
  return setsFor(role === "core" ? { sets: 3, reps: [10, 15], rest: 60 } : DOSES[goal][role], exercise, best, place);
}

/** The sets for a dose. "exact" keeps its reps for body-weight moves too, and reads them as seconds for holds. */
export function setsFor(dose: Dose, exercise: Exercise, best: number | undefined, place: Place, range: "wide" | "exact" = "wide"): { list: TargetSet[]; rest: number; note: string | null } {
  const tracking = effectiveTracking(exercise, undefined);
  const set: TargetSet = { setType: "normal", reps: null, repsMax: null, weightKg: null, durationSeconds: null, distanceM: null };
  let note: string | null = null;
  if (tracking === "duration") set.durationSeconds = range === "exact" ? dose.reps[1] : HOLD_SECONDS;
  else [set.reps, set.repsMax] = range === "wide" && (tracking === "reps_only" || exercise.equipment === "bands") ? BODY_REPS : dose.reps;
  if (tracking === "weight_reps" && exercise.equipment !== "bands") {
    const [low, top] = dose.reps;
    const weights = weightsAt(place, exercise);
    // The top of the range with two reps left.
    const ideal = best ? best / (1 + (top + 2) / 30) : null;
    if (!weights) {
      const step = ideal ? weightStep(exercise, ideal) : 1;
      set.weightKg = ideal ? Math.floor(ideal / step) * step || null : null;
    } else if (!best || !ideal) {
      if (exercise.equipment !== "barbell") set.repsMax = Math.max(top, 15);
    } else {
      const kg = [...weights].reverse().find((w) => w <= ideal) ?? weights[0]!;
      const next = weights.find((w) => w > kg);
      set.weightKg = kg;
      /** Reps possible at this weight with two left. */
      const reps = Math.min(MOST_REPS, Math.max(1, Math.floor(30 * (best / kg - 1)) - 2));
      if (kg > ideal) {
        if (reps < low) [set.reps, set.repsMax] = [Math.max(1, reps - 2), reps];
        note = `${formatKg(kg)} kg is the lightest here`;
      } else if (next === undefined && reps > top) {
        [set.reps, set.repsMax] = [Math.max(low, reps - 4), reps];
        note = `${formatKg(kg)} kg is the heaviest here, so more reps`;
      } else if (next !== undefined && repsToJump(low, kg, next) > top + 1) {
        set.repsMax = repsToJump(low, kg, next);
        note = `Next weight is ${formatKg(next)} kg, so build up reps first`;
      }
    }
  }
  return { list: Array.from({ length: dose.sets }, () => ({ ...set })), rest: dose.rest, note };
}

/** Best estimated one-rep max of the last three months, by exercise id. */
export async function recentBests(db: LiftlogDB, userId: string, exerciseIds: string[], now = Date.now()): Promise<Map<string, number>> {
  const since = new Date(now - 90 * 86_400_000).toISOString();
  const out = new Map<string, number>();
  const logged = await db.workoutExercises.where("exerciseId").anyOf(exerciseIds).filter((w) => !w.deletedAt && w.userId === userId).toArray();
  const sessions = new Map((await db.workouts.bulkGet([...new Set(logged.flatMap((w) => (w.partId ? w.workoutId : [])))])).flatMap((w) => (w ? [[w.id, w] as const] : [])));
  // The weights of a circuit say little about how strong someone is.
  const byId = new Map(logged.filter((x) => !inCircuit(sessions.get(x.workoutId) ?? {}, x)).map((w) => [w.id, w.exerciseId]));
  const sets = await db.workoutSets.where("workoutExerciseId").anyOf([...byId.keys()]).filter((s) => !s.deletedAt && !!s.completedAt && s.completedAt >= since && isWorkingSet(s)).toArray();
  for (const s of sets) {
    const kg = estimatedOneRepMax(s.weightKg, s.reps);
    const id = byId.get(s.workoutExerciseId)!;
    if (kg && kg > (out.get(id) ?? 0)) out.set(id, kg);
  }
  return out;
}

/** Seconds of lifting: about 40 s a set and its rest, and a minute to change exercise. */
export const secondsFor = (entries: { list: TargetSet[]; rest: number }[]): number => entries.reduce((n, e) => n + e.list.reduce((m, s) => m + (s.setType === "warmup" ? 75 : 40 + e.rest), 0) + 60, 0);
/** Minutes a day takes, with five to warm up. */
export function minutesFor(entries: { list: TargetSet[]; rest: number }[]): number {
  return Math.round((secondsFor(entries) + 300) / 300) * 5;
}

/** A day as an ordinary routine, done at `place`. */
export function dayDraft(name: string, place: Place, entries: { exercise: Exercise; list: TargetSet[]; rest: number }[]): RoutineDraft {
  return {
    name,
    notes: "",
    variantsEnabled: false,
    alternation: "weekly",
    heavyWeekParity: "even",
    placeId: place.id === NO_EQUIPMENT.id ? null : place.id,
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
