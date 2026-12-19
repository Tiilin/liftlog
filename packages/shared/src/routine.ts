import { z } from "zod";
import { ALTERNATIONS, VARIANTS, WEEK_PARITIES, type Alternation, type Variant, type WeekParity } from "./enums";

const syncFields = {
  userId: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
};

export const routineSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  notes: z.string().nullable(),
  variantsEnabled: z.boolean(),
  alternation: z.enum(ALTERNATIONS),
  heavyWeekParity: z.enum(WEEK_PARITIES),
  ...syncFields,
});
export type Routine = z.infer<typeof routineSchema>;

export const routineExerciseSchema = z.object({
  id: z.uuid(),
  routineId: z.uuid(),
  exerciseId: z.uuid(),
  position: z.number().int(),
  restSeconds: z.number().int().nullable(),
  // Defaults keep older clients (that don't send these fields) valid.
  notes: z.string().max(2000).nullable().default(null),
  supersetGroup: z.number().int().positive().nullable().default(null),
  /** Variant scope: null = both heavy and light days, otherwise only that variant. */
  variant: z.enum(VARIANTS).nullable().default(null),
  ...syncFields,
});
export type RoutineExercise = z.infer<typeof routineExerciseSchema>;

export const routineExerciseTargetSchema = z.object({
  id: z.uuid(),
  routineExerciseId: z.uuid(),
  variant: z.enum(VARIANTS),
  targetSets: z.number().int().positive().nullable(),
  targetReps: z.number().int().positive().nullable(),
  targetWeightKg: z.number().nonnegative().nullable(),
  /** Timed exercises and cardio. Absent on rows written before these existed. */
  targetDurationSeconds: z.number().int().positive().nullable().default(null),
  targetDistanceM: z.number().nonnegative().nullable().default(null),
  ...syncFields,
});
export type RoutineExerciseTarget = z.infer<typeof routineExerciseTargetSchema>;

/** ISO 8601 week number (weeks start Monday; week 1 contains the first Thursday). */
export function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/**
 * Which variant to suggest when starting a routine.
 * - weekly: heavy in even (or odd) ISO weeks, light otherwise
 * - per_session: the opposite of the last finished session of this routine
 * - manual: whatever was used last time
 */
export function suggestVariant(
  routine: Pick<Routine, "variantsEnabled" | "alternation" | "heavyWeekParity">,
  lastVariant: Variant | null,
  now: Date,
): Variant {
  if (!routine.variantsEnabled) return "heavy";
  switch (routine.alternation as Alternation) {
    case "weekly": {
      const even = isoWeek(now) % 2 === 0;
      const heavyParity: WeekParity = routine.heavyWeekParity;
      return even === (heavyParity === "even") ? "heavy" : "light";
    }
    case "per_session":
      return lastVariant === "heavy" ? "light" : lastVariant === "light" ? "heavy" : "heavy";
    case "manual":
      return lastVariant ?? "heavy";
  }
}

/**
 * Suggest light-day targets from heavy ones: ~75 % weight (2.5 kg steps) and more reps;
 * timed work and cardio get ~75 % of the time and distance.
 */
export function suggestLightTargets(heavy: {
  sets: number | null;
  reps: number | null;
  weightKg: number | null;
  durationSeconds?: number | null;
  distanceM?: number | null;
}) {
  const reps = heavy.reps == null ? null : Math.max(heavy.reps + 3, Math.round(heavy.reps * 1.6));
  const weightKg = heavy.weightKg == null ? null : Math.round((heavy.weightKg * 0.75) / 2.5) * 2.5;
  const durationSeconds = heavy.durationSeconds == null ? null : Math.max(5, Math.round((heavy.durationSeconds * 0.75) / 5) * 5);
  // A weighted distance (carries, sled) gets lighter over the same distance; cardio gets shorter.
  const distanceM = heavy.distanceM == null ? null : heavy.weightKg != null ? heavy.distanceM : Math.round((heavy.distanceM * 0.75) / 100) * 100;
  return { sets: heavy.sets, reps, weightKg, durationSeconds, distanceM };
}
