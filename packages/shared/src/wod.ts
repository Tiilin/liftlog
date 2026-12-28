import { formatElapsed, formatKg } from "./format";
import { z } from "zod";

/** Workout of the day (issue #203): done against a clock and scored as a whole, not set by set. */
export const WOD_FORMATS = ["time", "amrap", "emom"] as const;
export type WodFormat = (typeof WOD_FORMATS)[number];

/** Easiest first. Rx = as written. */
export const WOD_LEVELS = ["beginner", "intermediate", "rx"] as const;
export const wodLevelSchema = z.enum(WOD_LEVELS);
export type WodLevel = z.infer<typeof wodLevelSchema>;

export const wodMoveSchema = z.object({
  slug: z.string().max(200).nullable(),
  name: z.string().max(200),
  /** Per round; null = the round's number in `scheme`. */
  amount: z.number().int().positive().nullable(),
  unit: z.enum(["reps", "m", "s"]),
  kg: z.number().nonnegative().nullable(),
});
export type WodMove = z.infer<typeof wodMoveSchema>;

export const wodSchema = z.object({
  /** The app's own name for a well-known one, a UUID for one the user made. */
  id: z.string().min(1).max(100),
  name: z.string().max(200),
  format: z.enum(WOD_FORMATS),
  /** How long an AMRAP or EMOM lasts. */
  minutes: z.number().int().positive().nullable(),
  /** Rounds to get through, for time. */
  rounds: z.number().int().positive(),
  /** Reps per round when they change, e.g. 21-15-9. */
  scheme: z.array(z.number().int().positive()).max(200).nullable(),
  /** EMOM: one move a minute, taking turns, instead of all of them every minute. */
  alternate: z.boolean(),
  moves: z.array(wodMoveSchema).min(1).max(100),
  /** The level it was turned into, for the app's own WODs. */
  level: wodLevelSchema.nullish(),
});
export type Wod = z.infer<typeof wodSchema>;

export const wodResultSchema = z.object({
  seconds: z.number().int().nonnegative(),
  /** Whole rounds (AMRAP) or minutes (EMOM). */
  rounds: z.number().int().nonnegative(),
  /** Reps into the round after those (AMRAP). */
  reps: z.number().int().nonnegative(),
  /** For time: parts finished, when stopped before the end; null = all of it. */
  parts: z.number().int().nonnegative().nullable(),
  /** Seconds each round took, when counted during the workout. */
  splits: z.array(z.number().nonnegative()).max(1000),
});
export type WodResult = z.infer<typeof wodResultSchema>;

export const loggedWodSchema = wodSchema.extend({
  result: wodResultSchema.nullable(),
  /** YYYY-MM-DD when it was that day's WOD, the same for everyone: counts for the streak and is shown to friends. */
  day: z.iso.date().nullish(),
});
export type LoggedWod = z.infer<typeof loggedWodSchema>;

/** GET /api/wods/days/:day: friends who have done that day's WOD and share their training. */
export const dayWodResultSchema = z.object({ userId: z.string(), name: z.string(), avatarHash: z.string().nullish(), wod: loggedWodSchema.extend({ result: wodResultSchema }), streak: z.number().int().nonnegative() });
export type DayWodResult = z.infer<typeof dayWodResultSchema>;
export const dayWodResponseSchema = z.object({ friends: z.array(dayWodResultSchema) });
export type DayWodResponse = z.infer<typeof dayWodResponseSchema>;

/** A WOD the user made or kept (synced). `wod.id` is what its results point at; it equals `id` for one they made. */
export const ownWodSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  wod: wodSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});
export type OwnWod = z.infer<typeof ownWodSchema>;

/* ---- In words ---- */

export const FORMAT_LABEL: Record<WodFormat, string> = { time: "For time", amrap: "AMRAP", emom: "EMOM" };

/** "20 min AMRAP", "21-15-9 for time", "3 rounds for time". */
export function wodFormatLine(w: Wod): string {
  if (w.format !== "time") return `${w.minutes} min ${FORMAT_LABEL[w.format]}`;
  return w.scheme ? `${w.scheme.join("-")} for time` : w.rounds > 1 ? `${w.rounds} rounds for time` : "For time";
}

const amountText = (m: WodMove, n: number) => (m.unit === "m" ? (n % 1000 === 0 || n > 1000 ? `${formatKg(n / 1000)} km` : `${n} m`) : m.unit === "s" ? `${n} s` : String(n));

/** The amount of a move in a round (from 0); null when it varies and no round is given. */
export function moveAmount(w: Wod, m: WodMove, round?: number): string | null {
  const n = m.amount ?? (round === undefined ? null : (w.scheme?.[round] ?? null));
  return n === null ? null : amountText(m, n);
}

/** "21 Kettlebell swings 24 kg"; without the amount when it changes from round to round. */
export const wodMoveLine = (w: Wod, m: WodMove): string => [moveAmount(w, m), m.name, m.kg !== null && `${formatKg(m.kg)} kg`].filter(Boolean).join(" ");

export interface WodStep { round: number; move: WodMove; amount: string }
/** Everything to get through, in order, for a WOD done for time. */
export const wodSteps = (w: Wod): WodStep[] => Array.from({ length: w.rounds }, (_, round) => w.moves.map((m) => ({ round, move: m, amount: moveAmount(w, m, round) ?? "" }))).flat();

/** With a hard space, so a number never ends a line. */
export const wodCount = (n: number, word: string) => `${n}\u00a0${word}${n === 1 ? "" : "s"}`;

/** "15 rounds + 8 reps", "4:32", "28 of 30 min". */
export function formatWodResult(w: Wod, r: WodResult): string {
  if (w.format === "amrap") return [wodCount(r.rounds, "round"), r.reps && wodCount(r.reps, "rep")].filter(Boolean).join(" + ");
  if (w.format === "emom") return `${r.rounds} of ${w.minutes} min`;
  return r.parts === null ? formatElapsed(r.seconds * 1000) : `${r.parts} of ${wodSteps(w).length} parts`;
}

/* ---- The day's WOD ---- */

/** Days since 1970, so days can be counted. */
export const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

/**
 * Daily WODs done in a row, up to today: today's can still be done, and one rest day a week
 * doesn't break it. Counts the WODs, not the rest days.
 */
export function dayStreak(done: readonly (string | null | undefined)[], day: string): number {
  const days = new Set(done.flatMap((d) => (d ? [dayNumber(d)] : [])));
  let streak = 0;
  let rested = Infinity;
  for (let n = dayNumber(day), first = true; ; n--, first = false) {
    if (days.has(n)) streak++;
    else if (first) continue;
    else if (rested - n >= 7) rested = n;
    else return streak;
  }
}
