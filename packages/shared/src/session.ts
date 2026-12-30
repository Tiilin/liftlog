import { z } from "zod";
import { VARIANTS } from "./enums";
import { formatClock, formatElapsed, formatKg } from "./format";
import { targetSetSchema } from "./target-set";
import { formatWodResult, wodSchema } from "./wod";
import type { Workout } from "./workout";

/**
 * A workout made of parts done in order (issue #217): warm-up, skill, strength, circuit, WOD, cool-down.
 * A routine holds the plan and a workout a copy of it with how it went. Exercises with sets are ordinary
 * rows that point at their part with `partId`, so they count like any others.
 */
export const PART_KINDS = ["warmup", "skill", "strength", "circuit", "yoga", "wod", "cooldown"] as const;
export type PartKind = (typeof PART_KINDS)[number];

/** One line of a warm-up, a skill part or a cool-down: ticked off, never logged as sets. */
export const partItemSchema = z.object({
  slug: z.string().max(200).nullable(),
  name: z.string().max(200),
  amount: z.number().int().positive().nullable(),
  unit: z.enum(["reps", "s", "min"]),
});
export type PartItem = z.infer<typeof partItemSchema>;

export const circuitMoveSchema = z.object({
  exerciseId: z.uuid(),
  name: z.string().max(200),
  /** Per round. Not used when the clock decides. */
  amount: z.number().int().positive().nullable(),
  unit: z.enum(["reps", "s"]),
  kg: z.number().nonnegative().nullable(),
});
export type CircuitMove = z.infer<typeof circuitMoveSchema>;

export const circuitSchema = z.object({
  rounds: z.number().int().min(1).max(30),
  /** Seconds of work and rest for each exercise; null = by reps, in your own time. */
  clock: z.object({ work: z.number().int().positive(), rest: z.number().int().nonnegative() }).nullable(),
  /** Seconds of rest after each round. */
  between: z.number().int().nonnegative(),
  moves: z.array(circuitMoveSchema).max(30),
});
export type Circuit = z.infer<typeof circuitSchema>;

export const YOGA_STYLES = ["flow", "hatha", "yin", "rest"] as const;
export type YogaStyle = (typeof YOGA_STYLES)[number];
export const YOGA_FOCUS = ["whole", "hips", "back", "strength"] as const;
export type YogaFocus = (typeof YOGA_FOCUS)[number];
/** One pose of a guided yoga session, on one side, in the order they are done (issue #264). */
export const yogaStepSchema = z.object({
  exerciseId: z.uuid(),
  slug: z.string().max(200),
  name: z.string().max(200),
  /** Which stretch of the session it belongs to, such as "Standing". */
  block: z.string().max(40),
  /** Seconds to get into it, and to stay in it. */
  into: z.number().int().nonnegative(),
  hold: z.number().int().positive(),
  /** The same pose on the other side. */
  other: z.boolean().nullish(),
  /** Moved into on this half of a breath. Without one it is held while the breath goes on. */
  breath: z.enum(["in", "out"]).nullish(),
  /** Standing tall before the pose, or on the way back up out of it, instead of in it. */
  play: z.enum(["stand", "back"]).nullish(),
});
export type YogaStep = z.infer<typeof yogaStepSchema>;
export const yogaSchema = z.object({
  style: z.enum(YOGA_STYLES),
  focus: z.enum(YOGA_FOCUS),
  minutes: z.number().int().positive(),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  /** Another mix of poses for the same choices. */
  mix: z.number().int().nonnegative(),
  steps: z.array(yogaStepSchema).max(400),
});
export type Yoga = z.infer<typeof yogaSchema>;
export const yogaSeconds = (y: Pick<Yoga, "steps">): number => y.steps.reduce((n, s) => n + s.into + s.hold, 0);

export const sessionPartSchema = z.object({
  id: z.uuid(),
  kind: z.enum(PART_KINDS),
  name: z.string().max(100),
  /** Planned; the other kinds are worked out from what they hold. */
  minutes: z.number().int().positive().nullable(),
  items: z.array(partItemSchema).max(50).nullish(),
  circuit: circuitSchema.nullish(),
  yoga: yogaSchema.nullish(),
  /** One of the user's routines, whose content it has. The plan points at it and a workout remembers it. */
  routineId: z.uuid().nullish(),
  /** Which day of that routine it was, in a workout. */
  variant: z.enum(VARIANTS).nullish(),
  /** Null = the WOD of the day it is done. */
  wod: wodSchema.nullish(),
  /** In a workout: the plan of its exercises with a heavy set, which the weights of the other sets follow. */
  lifts: z.array(z.object({ exerciseId: z.uuid(), sets: z.array(targetSetSchema).max(50) })).max(50).nullish(),
  /** How it went, in a workout. */
  state: z.enum(["done", "skipped"]).nullish(),
  seconds: z.number().int().nonnegative().nullish(),
  /** Ticked items, by index. */
  ticked: z.array(z.number().int().nonnegative()).nullish(),
});
export type SessionPart = z.infer<typeof sessionPartSchema>;

export const partsSchema = z.array(sessionPartSchema).max(20);
export const workoutSessionSchema = z.object({ name: z.string().max(200), parts: partsSchema });
export type WorkoutSession = z.infer<typeof workoutSessionSchema>;

/** A stretch of the circuit's clock. */
export interface CircuitPhase {
  kind: "work" | "rest" | "round";
  round: number;
  move: number;
  seconds: number;
}

/** Work, rest, work… for a circuit by the clock. No rest after the very last exercise. */
export function circuitPhases(c: Circuit): CircuitPhase[] {
  if (!c.clock) return [];
  const { work, rest } = c.clock;
  const out: CircuitPhase[] = [];
  for (let round = 0; round < c.rounds; round++) {
    for (let move = 0; move < c.moves.length; move++) {
      out.push({ kind: "work", round, move, seconds: work });
      const lastMove = move === c.moves.length - 1;
      if (lastMove && round === c.rounds - 1) break;
      if (lastMove && c.between > 0) out.push({ kind: "round", round, move, seconds: c.between });
      else if (rest > 0) out.push({ kind: "rest", round, move, seconds: rest });
    }
  }
  return out;
}

/** About 3 s a rep and 10 s to change exercise when it isn't by the clock. */
export function circuitSeconds(c: Circuit): number {
  if (c.clock) return circuitPhases(c).reduce((n, p) => n + p.seconds, 0);
  const round = c.moves.reduce((n, m) => n + (m.unit === "s" ? (m.amount ?? 30) : (m.amount ?? 10) * 3) + 10, 0);
  return c.rounds * round + (c.rounds - 1) * c.between;
}

/* ---- In words ---- */

export const itemAmount = (i: PartItem): string => (i.amount === null ? "" : i.unit === "reps" ? String(i.amount) : `${i.amount} ${i.unit}`);

const interval = (s: number) => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : s > 60 ? `${formatClock(s)} min` : `${s} s`);
/** "4 rounds · 5 exercises · 40 s on, 20 s off" */
export function circuitLine(c: Circuit): string {
  const n = c.moves.length;
  return [`${c.rounds} ${c.rounds === 1 ? "round" : "rounds"}`, `${n} ${n === 1 ? "exercise" : "exercises"}`, c.clock ? `${interval(c.clock.work)} on, ${interval(c.clock.rest)} off` : "by reps"].join(" · ");
}
export const moveLine = (c: Circuit, i: number): string => {
  const m = c.moves[i]!;
  return [!c.clock && m.amount !== null && (m.unit === "s" ? `${m.amount} s` : `${m.amount} reps`), m.kg !== null && `${formatKg(m.kg)} kg`].filter(Boolean).join(" · ");
};

/** How a part went, for the finish page and the history. */
export function partResult(p: SessionPart, workout: Pick<Workout, "wod">, sets: number): string {
  const time = p.seconds ? formatElapsed(p.seconds * 1000) : "";
  if (p.kind === "wod") return workout.wod?.result ? formatWodResult(workout.wod, workout.wod.result) : "";
  if (p.kind === "strength") return `${sets} ${sets === 1 ? "set" : "sets"}`;
  if (p.kind === "yoga") return [`${sets} ${sets === 1 ? "pose" : "poses"}`, time].filter(Boolean).join(" in ");
  if (p.kind === "circuit") {
    const rounds = Math.floor(sets / (p.circuit?.moves.length || 1));
    return [`${rounds} ${rounds === 1 ? "round" : "rounds"}`, time].filter(Boolean).join(" in ");
  }
  return time;
}
