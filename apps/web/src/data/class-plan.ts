import { circuitSeconds, expandTarget, suggestLight, targetFromSets, wodSteps, type CircuitMove, type Exercise, type PartItem, type PartKind, type SessionPart, type Wod, type WodLevel } from "@liftlog/shared";
import type { Place } from "./places";
import { minutesFor, setsFor, type Dose } from "./programs";
import { DEFAULT_REST_SECONDS } from "./rest";
import type { RoutineDraft } from "./routines";

/**
 * What goes into a session made of parts (issue #217): a whole class around a WOD, and a few
 * circuits to start from. Our own choices, not from an official programme.
 */

export const newPart = (kind: PartKind, name: string, more: Partial<SessionPart> = {}): SessionPart => ({ id: crypto.randomUUID(), kind, name, minutes: null, ...more });
export const EMPTY_SESSION: Omit<RoutineDraft, "name"> = { notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", type: "session", exercises: [] };

/* ---- How long it takes ---- */

/** Seconds a WOD is likely to take: about 2.5 s a rep and 5 min a kilometre when it is for time. */
export function wodSeconds(w: Wod): number {
  if (w.format !== "time") return w.minutes! * 60;
  return wodSteps(w).reduce((n, { move, round }) => {
    const amount = move.amount ?? w.scheme?.[round] ?? 0;
    return n + (move.unit === "m" ? amount * 0.3 : move.unit === "s" ? amount : amount * 2.5);
  }, 0);
}
const wodMinutes = (w: Wod) => Math.max(5, Math.ceil(wodSeconds(w) / 60));

/* ---- Warm-up, skills and cool-down ---- */

type Area = "legs" | "hinge" | "push" | "pull";
const AREA: Record<string, Area> = {
  quadriceps: "legs", glutes: "legs", calves: "legs", adductors: "legs", abductors: "legs",
  hamstrings: "hinge", "lower back": "hinge",
  shoulders: "push", chest: "push", triceps: "push",
  lats: "pull", "middle back": "pull", biceps: "pull", forearms: "pull", traps: "pull",
};
const item = (slug: string | null, name: string, amount: number | null, unit: PartItem["unit"] = "reps"): PartItem => ({ slug, name, amount, unit });

const WARMUP: Record<Area, PartItem[]> = {
  legs: [item("Bodyweight_Squat", "Slow air squats", 10), item("Calf_Stretch_Hands_Against_Wall", "Ankle stretch against a wall, each side", 30, "s")],
  hinge: [item("Inchworm", "Inchworms", 5), item("Butt_Lift_Bridge", "Glute bridges", 10)],
  push: [item("Arm_Circles", "Arm circles", 30, "s"), item("Pushups", "Easy push-ups", 5)],
  pull: [item("Scapular_Pull-Up", "Scapular pull-ups", 8)],
};
const COOLDOWN: Record<Area, PartItem[]> = {
  legs: [item("Kneeling_Hip_Flexor", "Hip flexor stretch, each side", 30, "s")],
  hinge: [item("Seated_Floor_Hamstring_Stretch", "Seated hamstring stretch", 45, "s")],
  push: [item("Shoulder_Stretch", "Shoulder stretch, each side", 30, "s")],
  pull: [item("Childs_Pose", "Child's pose", 45, "s")],
};

/** What the exercises load most, in a fixed order. */
export function areasOf(exercises: readonly (Pick<Exercise, "primaryMuscles"> | undefined)[]): Area[] {
  const found = new Set(exercises.flatMap((e) => (e?.primaryMuscles ?? []).map((m) => AREA[m])));
  return (["legs", "hinge", "push", "pull"] as const).filter((a) => found.has(a));
}

/** Easy movement first, then what the session loads, then its own moves without weight. */
export function warmupItems(areas: readonly Area[], short = false): PartItem[] {
  const use = areas.length ? areas : (["legs", "push"] as const);
  return [
    item(null, "Easy row, bike, jog or skipping", short ? 2 : 3, "min"),
    ...(short ? [] : [item("Worlds_Greatest_Stretch", "World's greatest stretch, each side", 4)]),
    ...use.flatMap((a) => (short ? WARMUP[a].slice(0, 1) : WARMUP[a])),
    item(null, "A few easy reps of each move to come", null),
  ];
}
export function cooldownItems(areas: readonly Area[]): PartItem[] {
  const use = areas.length ? areas : (["legs", "push"] as const);
  return [item(null, "Easy walk until you breathe calmly", 2, "min"), ...use.flatMap((a) => COOLDOWN[a])];
}

interface Skill { name: string; items: Record<"beginner" | "more", PartItem[]> }
export const SKILLS: readonly Skill[] = [
  { name: "Double-unders", items: {
    beginner: [item("Rope_Jumping", "Single-unders, relaxed shoulders", 50), item("Rope_Jumping", "High, slow single-unders", 20), item("Double-Unders", "One double-under, then three singles", 10)],
    more: [item("Rope_Jumping", "Single-unders", 30), item("Double-Unders", "Double-unders, in as many sets as you need", 30), item("Double-Unders", "Longest set you can, twice", null)],
  } },
  { name: "Handstand", items: {
    beginner: [item("Wall_Walk", "Wall walks, only as high as you like", 3), item("Calisthenics_Handstand_Hold_Wall", "Hold against the wall", 20, "s"), item("Calisthenics_Pike_Push_Up", "Pike push-ups", 6)],
    more: [item("Wall_Walk", "Wall walks", 3), item("Calisthenics_Handstand_Hold_Wall", "Hold, chest to the wall", 40, "s"), item(null, "Shoulder taps against the wall", 10)],
  } },
  { name: "Kipping", items: {
    beginner: [item("Calisthenics_Hollow_Body_Hold", "Hollow hold", 20, "s"), item("Superman", "Arch hold", 20, "s"), item(null, "Kip swings on the bar", 8)],
    more: [item(null, "Kip swings on the bar", 10), item("Kipping_Pull-Up", "Kipping pull-ups, in as many sets as you need", 10), item("Calisthenics_Toes_to_Bar", "Toes-to-bar, in as many sets as you need", 8)],
  } },
];

/* ---- A class around a WOD ---- */

/** What the ready-made one is called, everywhere it is shown. */
export const CLASS_NAME = "WOD session";

type LiftPick = readonly [slug: string, ...needs: Place["gear"]];
const LIFTS: readonly { reps: Dose["reps"]; sets: number; picks: readonly LiftPick[] }[] = [
  { sets: 5, reps: [3, 5], picks: [["Front_Squat_Clean_Grip", "barbell", "rack"], ["Goblet_Squat", "kettlebells"], ["Calisthenics_Pistol_Squat"]] },
  { sets: 5, reps: [3, 5], picks: [["Standing_Military_Press", "barbell"], ["Dumbbell_Shoulder_Press", "dumbbells"], ["Calisthenics_Pike_Push_Up"]] },
  { sets: 5, reps: [2, 3], picks: [["Power_Clean", "barbell"], ["Dumbbell_Clean", "dumbbells"], ["Single_Leg_Glute_Bridge"]] },
  { sets: 4, reps: [3, 5], picks: [["Barbell_Deadlift", "barbell"], ["Stiff-Legged_Dumbbell_Deadlift", "dumbbells"], ["Single_Leg_Glute_Bridge"]] },
];

export const CLASS_MINUTES = [30, 45, 60] as const;
export type ClassMinutes = (typeof CLASS_MINUTES)[number];

export interface ClassInput {
  minutes: ClassMinutes;
  /** The WOD as it will be done. */
  wod: Wod;
  /** Null when it is the day's, which follows the calendar once the session is saved. */
  own?: boolean;
  /** Which class of the week, so the lift and the skill change. */
  index: number;
  level: WodLevel;
  place: Place;
  bySlug: ReadonlyMap<string, Exercise>;
  bests: ReadonlyMap<string, number>;
}

/** Another lift and skill every day, the same all day. */
export const dayIndex = (today: string): number => Math.floor(Date.parse(`${today}T00:00:00Z`) / 86_400_000);

/** Warm-up, skill, strength, WOD and cool-down. With less time, or a long WOD, the skill goes first, then the lift. */
export function crossfitClass({ minutes, wod, own = false, index, level, place, bySlug, bests }: ClassInput): RoutineDraft {
  const inWod = new Set(wod.moves.map((m) => m.slug));
  const moves = wod.moves.map((m) => bySlug.get(m.slug ?? ""));
  const lifts = LIFTS.flatMap((l) => {
    const pick = l.picks.find(([slug, ...needs]) => bySlug.has(slug) && needs.every((g) => place.gear.includes(g)));
    return pick && !inWod.has(pick[0]) ? [{ ...l, exercise: bySlug.get(pick[0])! }] : [];
  });
  const lift = minutes >= 45 ? lifts[index % (lifts.length || 1)] : undefined;
  const dose = lift && { ...setsFor({ sets: minutes === 60 ? lift.sets : Math.min(4, lift.sets), reps: lift.reps, rest: minutes === 60 ? 120 : 90 }, lift.exercise, bests.get(lift.exercise.id), place) };
  const areas = areasOf([...moves, lift?.exercise]);
  const skill = SKILLS[index % SKILLS.length]!;

  const warmup = newPart("warmup", "Warm-up", { minutes: minutes === 60 ? 10 : 6, items: warmupItems(areas, minutes < 60) });
  const cool = newPart("cooldown", "Cool-down", { minutes: 5, items: cooldownItems(areas) });
  const strength = newPart("strength", "Strength");
  const parts: SessionPart[] = [
    warmup,
    ...(minutes === 60 ? [newPart("skill", skill.name, { minutes: 8, items: skill.items[level === "beginner" ? "beginner" : "more"] })] : []),
    ...(lift ? [strength] : []),
    newPart("wod", own ? wod.name : "WOD of the day", { wod: own ? wod : null }),
    ...(minutes >= 45 ? [cool] : []),
  ];
  const heavy = dose && targetFromSets(dose.list);
  const exercises: RoutineDraft["exercises"] = lift && heavy ? [{ exerciseId: lift.exercise.id, notes: "", supersetGroup: null, restSeconds: dose.rest, heavy, light: suggestLight(heavy), partId: strength.id }] : [];
  let draft: RoutineDraft = { ...EMPTY_SESSION, name: CLASS_NAME, parts, exercises };
  for (const drop of ["skill", "strength", "cooldown"] as const) {
    if (sessionMinutes(draft, wod) <= minutes + 5) break;
    draft = { ...draft, parts: draft.parts!.filter((p) => p.kind !== drop), exercises: drop === "strength" ? [] : draft.exercises };
  }
  return draft;
}

/* ---- Circuits to start from ---- */

type Ready = { id: string; name: string; about: string; rounds: number; clock: { work: number; rest: number } | null; between: number; moves: readonly (readonly [slug: string, amount: number | null, unit?: "s", kg?: number])[] };
export const READY_CIRCUITS: readonly Ready[] = [
  { id: "body", name: "Full body, no equipment", about: "On the clock, anywhere", rounds: 4, clock: { work: 40, rest: 20 }, between: 60, moves: [["Bodyweight_Squat", 15], ["Pushups", 10], ["Butt_Lift_Bridge", 15], ["Mountain_Climbers", 20], ["Plank", 40, "s"]] },
  { id: "dumbbells", name: "Dumbbell circuit", about: "By reps, in your own time", rounds: 3, clock: null, between: 90, moves: [["Goblet_Squat", 12, undefined, 16], ["Bent_Over_Two-Dumbbell_Row", 10, undefined, 14], ["Dumbbell_Shoulder_Press", 10, undefined, 12], ["Stiff-Legged_Dumbbell_Deadlift", 12, undefined, 16], ["Dumbbell_Lunges", 10, undefined, 10]] },
  { id: "core", name: "Core in ten minutes", about: "On the clock, on the floor", rounds: 3, clock: { work: 30, rest: 10 }, between: 30, moves: [["Plank", 30, "s"], ["Dead_Bug", 12], ["Side_Bridge", 30, "s"], ["Sit-Up", 15], ["Superman", 30, "s"]] },
];
export function readyCircuit(id: string, bySlug: ReadonlyMap<string, Exercise>): RoutineDraft {
  const c = READY_CIRCUITS.find((r) => r.id === id);
  const moves = (c?.moves ?? []).flatMap(([slug, amount, unit, kg = null]): CircuitMove[] => {
    const e = bySlug.get(slug);
    return e ? [{ exerciseId: e.id, name: e.name, amount, unit: unit ?? "reps", kg }] : [];
  });
  return { ...EMPTY_SESSION, type: "circuit", name: c?.name ?? "", parts: [newPart("circuit", c?.name ?? "Circuit", { circuit: { rounds: c?.rounds ?? 3, clock: c ? c.clock : { work: 40, rest: 20 }, between: c?.between ?? 60, moves } })] };
}

/** Ready sessions: the one around the day's WOD, and circuits with a warm-up before and stretches after. */
export const READY_SESSIONS: readonly { id: string; name: string; about: string; circuits?: readonly string[] }[] = [
  { id: "crossfit", name: CLASS_NAME, about: "Warm-up, strength, WOD and more" },
  { id: "home-session", name: "Full body at home", about: "Two circuits without equipment", circuits: ["body", "core"] },
  { id: "dumbbell-session", name: "Dumbbells and core", about: "A pair of dumbbells and a mat", circuits: ["dumbbells", "core"] },
];
export function readySession(id: string, bySlug: ReadonlyMap<string, Exercise>): RoutineDraft | null {
  const s = READY_SESSIONS.find((r) => r.id === id);
  if (!s?.circuits) return null;
  const parts = s.circuits.flatMap((c) => readyCircuit(c, bySlug).parts!);
  return { ...EMPTY_SESSION, name: s.name, parts: [newPart("warmup", "Warm-up", { minutes: 6, items: warmupItems([], true) }), ...parts, newPart("cooldown", "Cool-down", { minutes: 5, items: cooldownItems(["legs", "hinge", "push"]) })] };
}

/* ---- Minutes ---- */

/** `daily` stands in for "the WOD of the day". */
export function partMinutes(part: SessionPart, exercises: RoutineDraft["exercises"], daily: Wod): number {
  if (part.kind === "wod") return wodMinutes(part.wod ?? daily);
  if (part.kind === "circuit") return part.circuit?.moves.length ? Math.max(1, Math.round(circuitSeconds(part.circuit) / 60)) : 0;
  if (part.kind !== "strength") return part.minutes ?? 5;
  const mine = exercises.filter((e) => e.partId === part.id);
  // The five minutes to warm up are a part of their own here.
  return mine.length ? Math.max(5, minutesFor(mine.map((e) => ({ list: expandTarget(e.heavy), rest: e.restSeconds ?? DEFAULT_REST_SECONDS }))) - 5) : 0;
}
export const sessionMinutes = (d: Pick<RoutineDraft, "parts" | "exercises">, daily: Wod): number => (d.parts ?? []).reduce((n, p) => n + partMinutes(p, d.exercises, daily), 0);
