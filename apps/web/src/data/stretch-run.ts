import { yogaStepSchema, type YogaStep } from "@liftlog/shared";
import { z } from "zod";
import type { LiftlogDB } from "./db";
import { workoutDetail } from "./history";
import { bool, json, localSetting } from "./local-setting";
import { stretchPlan, trainedLoad, workingSets, type StretchPlan } from "./stretch-plan";
import { GET_READY_S, guideCodec, type GuideBy } from "./yoga-run";

/** The stretch offered on the finish page (issue #284). It belongs to the workout that was just finished, and is never a workout or a set of its own. */

const runSchema = z.object({ workoutId: z.string(), steps: z.array(yogaStepSchema), startedAt: z.number(), startsAt: z.number(), pausedAt: z.number().nullable(), skipped: z.array(z.number()) });
export type StretchRun = z.infer<typeof runSchema>;
export const stretchRun = localSetting<StretchRun, null>("stretch.run", null, json(runSchema));

/** Not the same as in yoga: the voice is heard also with the phone on silent, and a gym isn't the living room. */
export const stretchGuide = localSetting<GuideBy>("stretch.guide", "voice", guideCodec);
/** Whether the finish page offers it. */
export const offerStretch = localSetting("settings.stretch", true, bool);

export const startStretch = (db: LiftlogDB, workoutId: string, steps: YogaStep[], at = Date.now()) =>
  stretchRun.set({ workoutId, steps, startedAt: at, startsAt: at + GET_READY_S * 1000, pausedAt: null, skipped: [] }, db);

/** What to offer after this workout. Nothing after a walk or yoga, or when the session already ended with a cool-down. */
export async function stretchFor(db: LiftlogDB, workoutId: string): Promise<StretchPlan | null> {
  const detail = await workoutDetail(db, workoutId);
  if (!detail) return null;
  const { workout, exercises } = detail;
  if (workout.session?.parts.some((p) => p.state === "done" && (p.kind === "cooldown" || p.kind === "yoga"))) return null;
  const done = exercises.filter(({ exercise }) => exercise && exercise.category !== "yoga" && exercise.category !== "stretching" && exercise.slug !== "Walking_Outdoor").map(({ exercise, sets }) => ({ exercise, sets: workingSets(sets) }));
  // The moves of a workout of the day aren't sets: each counts as three.
  const moves = new Set((workout.wod?.result ? workout.wod.moves : []).flatMap((m) => m.slug ?? []));
  const all = await db.exercises.toArray();
  const load = trainedLoad([...done, ...all.filter((e) => moves.has(e.slug)).map((exercise) => ({ exercise, sets: 3 }))]);
  return stretchPlan(load, new Map(all.filter((e) => !e.deletedAt).map((e) => [e.slug, e])));
}

/** Puts it on the workout. Stretches left out with Skip aren't on it. */
export async function endStretch(db: LiftlogDB, run: StretchRun, steps: number, seconds: number): Promise<void> {
  const names = [...new Set(run.steps.filter((_, i) => i < steps && !run.skipped.includes(i)).map((s) => s.name))];
  if (names.length && seconds > 0) await db.workouts.update(run.workoutId, { stretch: { seconds, names }, updatedAt: new Date().toISOString() });
  await stretchRun.clear(db);
}
