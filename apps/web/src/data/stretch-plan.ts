import { isMuscleGroup, isWorkingSet, type Exercise, type MuscleGroup, type YogaStep } from "@liftlog/shared";
import { LISTEN } from "./yoga-plan";

/**
 * About five minutes of stretching for what a workout trained (issue #284). Each stretch says which muscles it is for;
 * the ones that did the most sets come first. Which stretches is our own choice, what is studied is in plan-evidence.ts.
 */

export const STRETCH_SECONDS = 300;
/** A last stretch may take it a little over, but no more than this. */
const MOST = 325;
const HOLD = 30, HOLD_MOST = 40, OTHER_SIDE = 12;

interface Stretch { slug: string; name: string; /** How much it does for a muscle, 0 to 1. */ eases: Partial<Record<MuscleGroup, number>>; say: string; stay: string; /** One side at a time. */ sides?: true }
/** In the order they are done: standing first, then on the knees, sitting and lying down, so nobody gets up and down again. */
export const STRETCHES: readonly Stretch[] = [
  { slug: "Side_Neck_Stretch", name: "Neck stretch", eases: { neck: 1, traps: 0.8 }, sides: true, say: "Tip your head to one side, and rest your hand on it.", stay: "Let the other shoulder drop." },
  { slug: "Shoulder_Stretch", name: "Shoulder stretch", eases: { shoulders: 1, "middle back": 0.3 }, sides: true, say: "Bring one arm across your chest, and hold it there with the other.", stay: "Keep your shoulder down." },
  { slug: "Triceps_Stretch", name: "Triceps stretch", eases: { triceps: 1, lats: 0.4 }, sides: true, say: "Reach one hand down behind your head. Hold the elbow with your other hand.", stay: "Point the elbow at the ceiling." },
  { slug: "Standing_Biceps_Stretch", name: "Chest and arm stretch", eases: { chest: 1, biceps: 0.9, shoulders: 0.5, forearms: 0.2 }, say: "Clasp your hands behind your back. Straighten your arms, and lift them a little.", stay: "Open your chest." },
  { slug: "Upper_Back_Stretch", name: "Upper back stretch", eases: { "middle back": 1, traps: 0.6, lats: 0.3 }, say: "Clasp your hands in front of you. Round your back, and reach away.", stay: "Breathe into your back." },
  { slug: "Yoga_Crescent_Moon_Pose", name: "Side stretch", eases: { lats: 0.8, abdominals: 0.7 }, sides: true, say: "Stand tall, with your hands together overhead. Lean slowly to one side.", stay: "Both feet stay heavy." },
  { slug: "Calf_Stretch_Hands_Against_Wall", name: "Calf stretch", eases: { calves: 1 }, sides: true, say: "Hands on a wall, and one foot behind you. Lean in, with that heel on the floor.", stay: "Press the heel down." },
  { slug: "Kneeling_Hip_Flexor", name: "Hip and thigh stretch", eases: { quadriceps: 1 }, sides: true, say: "Kneel on one knee, with the other foot in front of you. Shift your hips forward.", stay: "Keep your back tall." },
  { slug: "Kneeling_Forearm_Stretch", name: "Forearm stretch", eases: { forearms: 1 }, say: "Hands and knees, with your fingers pointing towards your knees. Lean back slowly.", stay: "Keep your palms on the floor." },
  { slug: "Yoga_Childs_Pose", name: "Child's pose", eases: { lats: 0.8, "lower back": 0.9, "middle back": 0.4, glutes: 0.2 }, say: "Kneel, and sit back on your heels. Reach your arms forward, and let your forehead rest.", stay: "Breathe into your back." },
  { slug: "Yoga_Sphinx_Pose", name: "Belly stretch", eases: { abdominals: 1 }, say: "Lie on your stomach, with your elbows under your shoulders. Lift your chest.", stay: "Let your legs and lower back relax." },
  { slug: "Yoga_Butterfly_Pose", name: "Inner thigh stretch", eases: { adductors: 1 }, say: "Sit with the soles of your feet together, and let your knees fall open.", stay: "Let your knees get heavy." },
  { slug: "Yoga_Seated_Forward_Bend", name: "Hamstring stretch", eases: { hamstrings: 1, "lower back": 0.5, calves: 0.4 }, say: "Sit with your legs straight in front of you. Fold forward, and rest your hands where they reach.", stay: "Let your head get heavy." },
  { slug: "Yoga_Pigeon_Pose", name: "Glute stretch", eases: { glutes: 1, abductors: 0.9 }, sides: true, say: "Lie on your back. Rest one ankle on the other knee, hold behind that thigh, and draw it in.", stay: "Let your shoulders rest on the floor." },
];
const BY_SLUG = new Map(STRETCHES.map((s) => [s.slug, s]));

export const STRETCH_READY = "Take a slow breath. We will begin in a moment.";
export const STRETCH_DONE = "That's it. Well done.";
const OTHER = "And now, slowly, the other side.";
export const stretchLine = (s: YogaStep): string => (s.other ? OTHER : (BY_SLUG.get(s.slug)?.say ?? ""));
export const stretchSpoken = (s: YogaStep): string => (s.other ? OTHER : `${s.name}. ${stretchLine(s)}`);
export const stretchStay = (s: YogaStep): string => BY_SLUG.get(s.slug)?.stay ?? "";
/** Every line the voice can say, for the recording. */
export const stretchLines = (): string[] => [...new Set([STRETCH_READY, STRETCH_DONE, OTHER, ...STRETCHES.flatMap((s) => [`${s.name}. ${s.say}`, s.stay])])];

/** How much each muscle was trained: a set counts whole for the main muscles and half for the others. */
export function trainedLoad(entries: readonly { exercise: Pick<Exercise, "primaryMuscles" | "secondaryMuscles"> | undefined; sets: number }[]): Map<MuscleGroup, number> {
  const out = new Map<MuscleGroup, number>();
  for (const { exercise, sets } of entries) {
    if (!exercise || sets <= 0) continue;
    const main = new Set(exercise.primaryMuscles.filter(isMuscleGroup));
    for (const m of main) out.set(m, (out.get(m) ?? 0) + sets);
    for (const m of new Set(exercise.secondaryMuscles.filter(isMuscleGroup))) if (!main.has(m)) out.set(m, (out.get(m) ?? 0) + sets / 2);
  }
  return out;
}
export const workingSets = (sets: Parameters<typeof isWorkingSet>[0][]) => sets.filter(isWorkingSet).length;

/** Time to hear what to do and to do it slowly, after the pause while it is said. */
const into = (s: Stretch) => Math.max(12, Math.ceil(`${s.name} ${s.say}`.split(" ").length * 0.6) + LISTEN + 3);
const secondsOf = (s: Stretch, hold = HOLD) => into(s) + hold + (s.sides ? OTHER_SIDE + hold : 0);

export interface StretchItem { slug: string; name: string; sides: boolean; seconds: number; /** Trained muscles it is for, the most trained first. */ muscles: MuscleGroup[] }
export interface StretchPlan { steps: YogaStep[]; items: StretchItem[]; seconds: number }

/** Null when nothing was trained that there is a stretch for. */
export function stretchPlan(load: ReadonlyMap<MuscleGroup, number>, bySlug: ReadonlyMap<string, Pick<Exercise, "id">>): StretchPlan | null {
  const most = Math.max(0, ...load.values());
  if (most <= 0) return null;
  const left = new Map([...load].map(([m, n]) => [m, n / most]));
  const worth = (s: Stretch) => Object.entries(s.eases).reduce((n, [m, much]) => n + (left.get(m as MuscleGroup) ?? 0) * much, 0);
  const chosen = new Set<Stretch>();
  let total = 0;
  for (;;) {
    const best = STRETCHES.filter((s) => !chosen.has(s) && bySlug.has(s.slug) && total + secondsOf(s) <= MOST).map((s) => ({ s, score: worth(s) / Math.sqrt(secondsOf(s)) })).sort((a, b) => b.score - a.score)[0];
    // What was hardly trained gets no stretch of its own.
    if (!best || worth(best.s) < 0.2) break;
    chosen.add(best.s);
    total += secondsOf(best.s);
    for (const [m, much] of Object.entries(best.s.eases) as [MuscleGroup, number][]) left.set(m, (left.get(m) ?? 0) * (1 - much));
  }
  if (!chosen.size) return null;
  const list = STRETCHES.filter((s) => chosen.has(s)), holds = list.reduce((n, s) => n + (s.sides ? 2 : 1), 0);
  // Time left over makes each stretch a little longer.
  const hold = Math.min(HOLD_MOST, HOLD + 5 * Math.max(0, Math.floor((STRETCH_SECONDS - total) / holds / 5)));
  const steps = list.flatMap((s): YogaStep[] => {
    const one = { exerciseId: bySlug.get(s.slug)!.id, slug: s.slug, name: s.name, block: s.name, into: into(s), hold };
    return s.sides ? [one, { ...one, into: OTHER_SIDE, other: true }] : [one];
  });
  const items = list.map((s) => ({ slug: s.slug, name: s.name, sides: !!s.sides, seconds: hold, muscles: (Object.keys(s.eases) as MuscleGroup[]).filter((m) => load.has(m)).sort((a, b) => load.get(b)! * s.eases[b]! - load.get(a)! * s.eases[a]!) }));
  return { steps, items, seconds: steps.reduce((n, s) => n + s.into + s.hold, 0) };
}
/** "5 min" */
export const stretchMinutes = (seconds: number) => `${Math.max(1, Math.round(seconds / 60))} min`;
