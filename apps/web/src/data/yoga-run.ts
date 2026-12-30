import { type SessionPart, type Yoga, type YogaStep } from "@liftlog/shared";
import { z } from "zod";
import type { LiftlogDB } from "./db";
import { json, localSetting, type Codec } from "./local-setting";
import { VOICES, type Voice } from "../workout/voice";
import { listSets, listWorkoutExercises, updateSet } from "./workouts";

/** Doing a guided yoga session (issue #264). The clock is worked out from timestamps, so it stays right with the phone locked. */

const runSchema = z.object({ workoutId: z.string(), partId: z.string(), startedAt: z.number(), startsAt: z.number(), pausedAt: z.number().nullable(), /** Steps left out with Skip, which are not saved. */ skipped: z.array(z.number()) });
export type YogaRun = z.infer<typeof runSchema>;
export const yogaRun = localSetting<YogaRun, null>("yoga.run", null, json(runSchema));

export const GUIDES = [...VOICES, "bell", "off"] as const;
export type GuideBy = (typeof GUIDES)[number];
const oneOf = <T extends string>(all: readonly T[]): Codec<T> => ({ encode: (v) => v, decode: (raw) => all.find((a) => a === raw) });
/** How the phone says that it is time for the next pose. Kept on the device. */
export const guideBy = localSetting<GuideBy>("yoga.guide", "soft", oneOf(GUIDES));
export const GUIDE_LABEL: Record<GuideBy, string> = { soft: "Soft voice", warm: "Warm voice", clear: "Clear voice", bell: "Only bells", off: "Silent" };

/** The voice to use, if it is a voice that guides. */
export const voiceOf = (by: GuideBy): Voice | null => VOICES.find((v) => v === by) ?? null;

const GET_READY_S = 10;
export const startYoga = (db: LiftlogDB, workoutId: string, partId: string, at = Date.now()) =>
  yogaRun.set({ workoutId, partId, startedAt: at, startsAt: at + GET_READY_S * 1000, pausedAt: null, skipped: [] }, db);

/** Where in the session it is after `ms`. Null when all of it is over. */
export function yogaAt(y: Pick<Yoga, "steps">, ms: number): { index: number; intoMs: number; leftMs: number } | null {
  let start = 0;
  for (const [index, s] of y.steps.entries()) {
    const end = start + (s.into + s.hold) * 1000;
    if (ms < end) return { index, intoMs: Math.max(0, ms - start), leftMs: end - ms };
    start = end;
  }
  return null;
}

/** Seconds in each pose. Every pose is one line in the workout, however many times and on how many sides it was done. */
export function heldSeconds(steps: readonly YogaStep[], done: (i: number) => boolean = () => true): Map<string, number> {
  const out = new Map<string, number>();
  // Standing tall between two moves isn't a pose of its own.
  for (const [i, s] of steps.entries()) if (done(i) && !s.play) out.set(s.exerciseId, (out.get(s.exerciseId) ?? 0) + s.hold);
  return out;
}
export const yogaLogRows = (part: SessionPart) => [...heldSeconds(part.yoga?.steps ?? [])].map(([exerciseId, seconds]) => ({ exerciseId, seconds }));

/** Ticks the poses of the first `steps` steps, with the time they were held so far. Safe to repeat. */
export async function logYoga(db: LiftlogDB, run: YogaRun, part: SessionPart, steps: number): Promise<void> {
  const held = heldSeconds(part.yoga!.steps, (i) => i < steps && !run.skipped.includes(i));
  const now = new Date().toISOString();
  for (const we of (await listWorkoutExercises(db, run.workoutId)).filter((x) => x.partId === part.id)) {
    const durationSeconds = held.get(we.exerciseId);
    const set = (await listSets(db, we.id))[0];
    if (set && durationSeconds && (set.durationSeconds !== durationSeconds || !set.completedAt)) await updateSet(db, set.id, { durationSeconds, completedAt: set.completedAt ?? now });
  }
}
