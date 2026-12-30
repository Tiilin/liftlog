import { suggestLight, targetFromSets, type Exercise, type Level } from "@liftlog/shared";
import { areasOf, EMPTY_SESSION, newPart, warmupItems } from "./class-plan";
import { DEFAULT_HEAVY, heavySets, type HeavyPlan } from "./heavy-plan";
import type { Place } from "./places";
import { setsFor, type Dose } from "./programs";
import type { RoutineDraft } from "./routines";

/**
 * A ready-made powerlifting session (issue #263): warm-up, one of the three lifts with a heavy set and back-off
 * sets, a variation of it, and supporting exercises. What is studied and what isn't is in plan-evidence.ts.
 */
export const LIFTS = ["squat", "bench", "deadlift"] as const;
export type Lift = (typeof LIFTS)[number];
export const LIFT_NAME: Record<Lift, string> = { squat: "Squat", bench: "Bench press", deadlift: "Deadlift" };
export const LIFT_SLUG: Record<Lift, string> = { squat: "Barbell_Squat", bench: "Barbell_Bench_Press_-_Medium_Grip", deadlift: "Barbell_Deadlift" };
export const HEAVY_REPS = [1, 3, 5] as const;
export type HeavyReps = (typeof HEAVY_REPS)[number];
/** The trials with a heavy single were done on people who already compete. */
export const HEAVY_FOR: Record<Level, HeavyReps> = { beginner: 5, intermediate: 3, advanced: 1 };

export interface Spot { id: string; label: string; slug: string; how: string }
/** Where the lift gets hard, and a version that spends more time there. The first is for those who don't know. */
export const SPOTS: Record<Lift, readonly Spot[]> = {
  squat: [
    { id: "any", label: "Not sure", slug: "Paused_Squat", how: "Stop for 2 seconds at the bottom of every rep." },
    { id: "bottom", label: "At the bottom", slug: "Paused_Squat", how: "Stop for 2 seconds at the bottom of every rep." },
    { id: "middle", label: "Halfway up", slug: "Box_Squat", how: "Sit back to a box, stay tight, then stand up." },
    { id: "lean", label: "I tip forward", slug: "Front_Squat_Clean_Grip", how: "Keep your elbows high and your chest up." },
  ],
  bench: [
    { id: "any", label: "Not sure", slug: "Paused_Bench_Press", how: "Hold the bar still on your chest for 1 to 2 seconds." },
    { id: "bottom", label: "Off the chest", slug: "Paused_Bench_Press", how: "Hold the bar still on your chest for 1 to 2 seconds." },
    { id: "middle", label: "Halfway up", slug: "Pin_Presses", how: "Set the pins where the bar usually slows down." },
    { id: "top", label: "At the top", slug: "Close-Grip_Barbell_Bench_Press", how: "Hands about shoulder width apart." },
  ],
  deadlift: [
    { id: "any", label: "Not sure", slug: "Romanian_Deadlift", how: "Push your hips back and keep the bar close." },
    { id: "bottom", label: "Off the floor", slug: "Deficit_Deadlift", how: "Stand on a plate or a low box, 2 to 5 cm high." },
    { id: "top", label: "Past the knees", slug: "Rack_Pulls", how: "Start with the bar just below your knees." },
  ],
};

type Pick = readonly [slug: string, ...needs: Place["gear"]];
const s = (sets: number, reps: Dose["reps"], ...picks: Pick[]) => ({ sets, reps, picks });
const ROW = s(3, [6, 10], ["Bent_Over_Barbell_Row", "barbell"]);
const CORE = s(3, [30, 45], ["Plank"]);
const SUPPORT: Record<Lift, ReturnType<typeof s>[]> = {
  squat: [s(3, [6, 10], ["Romanian_Deadlift", "barbell"]), s(3, [6, 10], ["Leg_Press", "machines"], ["Barbell_Lunge", "barbell", "rack"]), CORE],
  bench: [ROW, s(3, [6, 10], ["Standing_Military_Press", "barbell"]), s(3, [8, 10], ["Triceps_Pushdown", "cables"], ["Dips_-_Triceps_Version", "dipBars"], ["Push-Ups_-_Close_Triceps_Position"])],
  deadlift: [s(3, [6, 10], ["Lying_Leg_Curls", "machines"], ["Good_Morning", "barbell"]), s(3, [6, 10], ["Wide-Grip_Lat_Pulldown", "cables"], ["Pullups", "pullupBar"], ["Bent_Over_Barbell_Row", "barbell"]), CORE],
};

export const heavyFor = (reps: HeavyReps, level: Level): HeavyPlan => {
  const plan = DEFAULT_HEAVY[reps];
  return level === "beginner" ? { ...plan, back: { ...plan.back, sets: 2 } } : plan;
};
/** A heavy set needs the longest rest, and less is enough for those new to it. */
export const heavyRest = (level: Level) => (level === "beginner" ? 180 : 240);

export interface PowerliftingInput {
  lift: Lift;
  reps: HeavyReps;
  spot: Spot;
  level: Level;
  place: Place;
  bySlug: ReadonlyMap<string, Exercise>;
  bests: ReadonlyMap<string, number>;
  /** Kept while the choices change, so that a part left out stays out. */
  ids: Record<"warmup" | "lift" | "variation" | "support", string>;
}

export function powerliftingSession({ lift, reps, spot, level, place, bySlug, bests, ids }: PowerliftingInput): RoutineDraft {
  const main = bySlug.get(LIFT_SLUG[lift]);
  const parts: NonNullable<RoutineDraft["parts"]> = [];
  const exercises: RoutineDraft["exercises"] = [];
  const add = (exercise: Exercise, list: Parameters<typeof targetFromSets>[0], restSeconds: number, partId: string, notes = "") => {
    const heavy = targetFromSets(list);
    exercises.push({ exerciseId: exercise.id, notes, supersetGroup: null, restSeconds, heavy, light: suggestLight(heavy), partId });
  };
  if (!main) return { ...EMPTY_SESSION, name: "Powerlifting", parts, exercises };
  // The lift's own lighter sets are the rest of the warm-up.
  parts.push(newPart("warmup", "Warm-up", { id: ids.warmup, minutes: 6, items: warmupItems(areasOf([main]), true).slice(0, -1) }));
  parts.push(newPart("strength", LIFT_NAME[lift], { id: ids.lift }));
  add(main, heavySets(heavyFor(reps, level)), heavyRest(level), ids.lift);
  const variation = bySlug.get(spot.slug);
  if (variation) {
    parts.push(newPart("strength", "Variation", { id: ids.variation }));
    const dose = setsFor({ sets: level === "beginner" ? 2 : 3, reps: [4, 6], rest: 180 }, variation, bests.get(variation.id), place);
    add(variation, dose.list, dose.rest, ids.variation, spot.how);
  }
  const used = new Set([spot.slug]);
  const support = SUPPORT[lift].flatMap(({ sets, reps: range, picks }) => {
    const slug = picks.find(([x, ...needs]) => !used.has(x) && bySlug.has(x) && needs.every((g) => place.gear.includes(g)))?.[0];
    if (!slug) return [];
    used.add(slug);
    return [{ exercise: bySlug.get(slug)!, sets, range }];
  }).slice(0, level === "beginner" ? 2 : 3);
  if (support.length) parts.push(newPart("strength", "Supporting exercises", { id: ids.support }));
  for (const x of support) {
    const dose = setsFor({ sets: x.sets, reps: x.range, rest: 90 }, x.exercise, bests.get(x.exercise.id), place, "exact");
    add(x.exercise, dose.list, dose.rest, ids.support);
  }
  return { ...EMPTY_SESSION, name: `${LIFT_NAME[lift]} session`, parts, exercises };
}
