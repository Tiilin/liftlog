import { circuitLine, circuitPhases, expandTarget, newSetRow, newWorkoutExerciseRow, newWorkoutRow, suggestLight, targetFromSets, wodFormatLine, type Circuit, type SessionPart, type Wod, type WodResult, type Workout } from "@liftlog/shared";
import { z } from "zod";
import type { LiftlogDB } from "./db";
import { isHeavyPlan } from "./heavy-plan";
import { planRest } from "./rest";
import { json, localSetting } from "./local-setting";
import { usualPlace } from "./place-rows";
import { draftFromWorkout, type RoutineDraft } from "./routines";
import { startYoga, yogaLogRows } from "./yoga-run";
import { yogaLine } from "./yoga-plan";
import { movesLine, wodRun } from "./wods";
import { getActiveWorkout, listSets, listWorkoutExercises, updateSet } from "./workouts";

/** Doing a workout made of several parts (issue #217). The plan's contents are in class-plan.ts. */

const uuid = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();

/** How long the suggested class may take, remembered on the device. */
export const classMinutes = localSetting<30 | 45 | 60>("session.minutes", 60, json(z.union([z.literal(30), z.literal(45), z.literal(60)])));

/** The part you are on and since when, and which ones are unfolded. Local: the workout itself says what is done. */
const openSchema = z.object({ workoutId: z.string(), partId: z.string(), since: z.number(), unfolded: z.array(z.string()) });
export const openPart = localSetting<z.infer<typeof openSchema>, null>("session.open", null, json(openSchema));
const unfoldedIn = async (db: LiftlogDB, workoutId: string) => { const o = await openPart.get(db); return o?.workoutId === workoutId ? o.unfolded : []; };
/** On to a part, whose clock starts now. `leaving` folds the one that is finished; the others stay as they are. */
export async function showPart(db: LiftlogDB, workoutId: string, partId: string, leaving?: string): Promise<void> {
  const rest = (await unfoldedIn(db, workoutId)).filter((id) => id !== leaving && id !== partId);
  await openPart.set({ workoutId, partId, since: Date.now(), unfolded: partId ? [...rest, partId] : rest }, db);
}
/** Fold or unfold parts without changing which one you are on. */
export async function setUnfolded(db: LiftlogDB, workoutId: string, change: (was: string[]) => string[]): Promise<void> {
  const o = await openPart.get(db);
  if (o?.workoutId === workoutId) await openPart.set({ ...o, unfolded: change(o.unfolded) }, db);
}
export const secondsSince = (ms: number) => Math.round((Date.now() - ms) / 1000);

/**
 * Start it: exercises and circuits become ordinary rows of the workout. From a saved session the fields follow
 * last time, like in any routine; else they hold what was planned. `skip` = parts left out today.
 */
export async function startSession(db: LiftlogDB, userId: string, draft: RoutineDraft, skip: ReadonlySet<string> = new Set()): Promise<void> {
  if (await getActiveWorkout(db, userId)) return;
  const now = stamp();
  const ctx = { userId, now, newId: uuid };
  const parts = (draft.parts ?? []).filter((p) => !skip.has(p.id)).map((p) => withLifts(p, draft.exercises));
  const routineId = draft.id ?? null;
  const workout: Workout = { ...newWorkoutRow(ctx, { routineId, startedAt: now }), placeId: draft.placeId ?? (await usualPlace(db, userId, routineId)), session: { name: draft.name.trim() || "Session", parts } };
  await db.transaction("rw", [db.workouts, db.workoutExercises, db.workoutSets, db.meta], async () => {
    await db.workouts.add(workout);
    let position = 0;
    for (const part of parts) position = await writePart(db, ctx, workout, part, draft.exercises, position);
  });
  // On its own there is nothing to get ready for on the workout page: it goes right away.
  if (parts.length === 1 && parts[0]!.yoga) await startYoga(db, workout.id, parts[0]!.id);
}

/** With the plan of its heavy sets, so the weights can follow them in the workout. */
function withLifts(part: SessionPart, exercises: RoutineDraft["exercises"]): SessionPart {
  const lifts = exercises.flatMap((e) => (e.partId === part.id && isHeavyPlan(expandTarget(e.heavy)) ? [{ exerciseId: e.exerciseId, sets: expandTarget(e.heavy) }] : []));
  return lifts.length ? { ...part, lifts } : part;
}

/** The rows of one part. What follows a routine is left empty, as last time shows beside it. Returns the next position. */
async function writePart(db: LiftlogDB, ctx: { userId: string; now: string; newId: () => string }, workout: Workout, part: SessionPart, exercises: RoutineDraft["exercises"], from: number): Promise<number> {
  let position = from;
  const follows = !!(workout.routineId || part.routineId);
  for (const e of exercises.filter((x) => x.partId === part.id)) {
    const we = newWorkoutExerciseRow(ctx, { workoutId: workout.id, exerciseId: e.exerciseId, position: position++, notes: e.notes, supersetGroup: e.supersetGroup, partId: part.id });
    await db.workoutExercises.add(we);
    if (!follows && e.restSeconds != null) await planRest(db, we.id, e.restSeconds);
    const heavy = isHeavyPlan(expandTarget(e.heavy));
    await db.workoutSets.bulkAdd(expandTarget(e.heavy).map((s, i) => newSetRow(ctx, we.id, i, follows || heavy ? { setType: s.setType } : { setType: s.setType, weightKg: s.weightKg, reps: s.reps, durationSeconds: s.durationSeconds, distanceM: s.distanceM })));
  }
  for (const { exerciseId, seconds } of yogaLogRows(part)) {
    const we = newWorkoutExerciseRow(ctx, { workoutId: workout.id, exerciseId, position: position++, partId: part.id });
    await db.workoutExercises.add(we);
    await db.workoutSets.add(newSetRow(ctx, we.id, 0, { durationSeconds: seconds }));
  }
  const c = part.circuit;
  for (const m of c?.moves ?? []) {
    const we = newWorkoutExerciseRow(ctx, { workoutId: workout.id, exerciseId: m.exerciseId, position: position++, partId: part.id });
    await db.workoutExercises.add(we);
    const work = c!.clock?.work;
    await db.workoutSets.bulkAdd(Array.from({ length: c!.rounds }, (_, i) => newSetRow(ctx, we.id, i, { weightKg: m.kg, reps: work || m.unit === "s" ? null : m.amount, durationSeconds: work ?? (m.unit === "s" ? m.amount : null) })));
  }
  return position;
}

/**
 * One more part for the workout that is going on. An ordinary workout becomes a session, with what it had as its
 * first part. The new part opens when nothing else is left to do.
 */
export async function addPart(db: LiftlogDB, workoutId: string, part: SessionPart, exercises: RoutineDraft["exercises"]): Promise<void> {
  const now = stamp();
  await db.transaction("rw", [db.workouts, db.workoutExercises, db.workoutSets, db.routines, db.meta], async () => {
    const w = await db.workouts.get(workoutId);
    if (!w) return;
    const rows = await listWorkoutExercises(db, workoutId);
    let session = w.session;
    if (!session) {
      const routine = w.routineId ? await db.routines.get(w.routineId) : undefined;
      const first: SessionPart = { id: uuid(), kind: "strength", name: routine?.name ?? "Strength", minutes: null, routineId: w.routineId, variant: w.variant };
      const sets = (await Promise.all(rows.map((we) => listSets(db, we.id)))).flat();
      if (sets.length && sets.every((x) => x.completedAt)) first.state = "done";
      session = { name: rows.length ? `${first.name} + ${part.name}` : part.name, parts: rows.length ? [first] : [] };
      for (const we of rows) await db.workoutExercises.update(we.id, { partId: first.id, updatedAt: now });
    }
    await db.workouts.update(workoutId, { session: { ...session, parts: [...session.parts, withLifts(part, exercises)] }, updatedAt: now });
    await writePart(db, { userId: w.userId, now, newId: uuid }, w, part, exercises, rows.length);
  });
  const parts = (await db.workouts.get(workoutId))?.session?.parts ?? [];
  if (parts.every((p) => p.state || p.id === part.id)) await showPart(db, workoutId, part.id);
}

/** What was done, as a session to save and do again. Parts that came from a routine keep following it. */
export async function sessionFromWorkout(db: LiftlogDB, workout: Workout): Promise<RoutineDraft | null> {
  const done = await draftFromWorkout(db, workout.id);
  if (!done || !workout.session) return null;
  const still = new Set((await db.routines.bulkGet(workout.session.parts.flatMap((p) => p.routineId ?? []))).flatMap((r) => (r && !r.deletedAt ? r.id : [])));
  const parts = workout.session.parts.filter((p) => p.state === "done").map(({ state: _s, seconds: _t, ticked: _i, variant: _v, lifts: _l, ...p }) => ({ ...p, routineId: p.routineId && still.has(p.routineId) ? p.routineId : null }));
  const own = new Set(parts.filter((p) => p.kind === "strength" && !p.routineId).map((p) => p.id));
  // A heavy set and what follows it stay a plan, not the weights of the day.
  const planned = (e: RoutineDraft["exercises"][number]) => {
    const sets = workout.session!.parts.find((p) => p.id === e.partId)?.lifts?.find((l) => l.exerciseId === e.exerciseId)?.sets;
    return sets ? { ...e, heavy: targetFromSets(sets), light: suggestLight(targetFromSets(sets)) } : e;
  };
  return { ...done, type: "session", name: workout.session.name, parts, exercises: done.exercises.filter((e) => own.has(e.partId ?? "")).map(planned) };
}

export async function patchPart(db: LiftlogDB, workoutId: string, partId: string, patch: Partial<SessionPart>): Promise<void> {
  await db.transaction("rw", db.workouts, async () => {
    const w = await db.workouts.get(workoutId);
    if (!w?.session) return;
    await db.workouts.update(workoutId, { session: { ...w.session, parts: w.session.parts.map((p) => (p.id === partId ? { ...p, ...patch } : p)) }, updatedAt: stamp() });
  });
}

/** The first part that is neither done nor skipped, from `after` on and then from the start. */
export function nextPart(parts: readonly SessionPart[], after?: string): SessionPart | null {
  const from = parts.findIndex((p) => p.id === after) + 1;
  return [...parts.slice(from), ...parts.slice(0, from)].find((p) => !p.state && p.id !== after) ?? null;
}

/* ---- The WOD in it ---- */

export async function startSessionWod(db: LiftlogDB, workout: Workout, w: Wod, day: string | null, getReady: number): Promise<void> {
  await wodRun.set({ workoutId: workout.id, startsAt: Date.now() + getReady * 1000, marks: [], stoppedAt: null }, db);
  await db.workouts.update(workout.id, { wod: { ...w, result: null, day }, updatedAt: stamp() });
}
export async function cancelSessionWod(db: LiftlogDB, workoutId: string): Promise<void> {
  await db.workouts.update(workoutId, { wod: null, updatedAt: stamp() });
  await wodRun.clear(db);
}
export async function saveSessionWod(db: LiftlogDB, workout: Workout, partId: string, w: Wod, result: WodResult, notes: string | null): Promise<void> {
  await db.workouts.update(workout.id, { wod: { ...w, result }, notes: notes ?? workout.notes, updatedAt: stamp() });
  await patchPart(db, workout.id, partId, { state: "done", seconds: result.seconds, name: w.name });
  await wodRun.clear(db);
}

/* ---- The circuit's clock ---- */

/** By the clock: `startsAt`, moved when it is paused or skipped. By reps: `step`, and until when to rest. */
const runSchema = z.object({ workoutId: z.string(), partId: z.string(), startedAt: z.number(), startsAt: z.number(), pausedAt: z.number().nullable(), step: z.number(), restUntil: z.number().nullable() });
export type CircuitRun = z.infer<typeof runSchema>;
export const circuitRun = localSetting<CircuitRun, null>("circuit.run", null, json(runSchema));

export const startCircuit = (db: LiftlogDB, workoutId: string, part: SessionPart, getReady: number, at = Date.now()) =>
  circuitRun.set({ workoutId, partId: part.id, startedAt: at, startsAt: at + (part.circuit!.clock ? getReady * 1000 : 0), pausedAt: null, step: 0, restUntil: null }, db);

/** Which phase of the clock it is after `ms`, and how much of it is left. Null when all of it is over. */
export function phaseAt(c: Circuit, ms: number): { index: number; leftMs: number; intoMs: number } | null {
  let start = 0;
  for (const [index, p] of circuitPhases(c).entries()) {
    const end = start + p.seconds * 1000;
    if (ms < end) return { index, leftMs: end - ms, intoMs: ms - start };
    start = end;
  }
  return null;
}

/** Ticks the sets of the first `steps` exercises of the circuit, round by round. Safe to repeat. */
export async function logCircuit(db: LiftlogDB, workoutId: string, part: SessionPart, steps: number): Promise<void> {
  const mine = (await listWorkoutExercises(db, workoutId)).filter((we) => we.partId === part.id);
  const now = stamp();
  for (const [m, we] of mine.entries()) {
    for (const [round, set] of (await listSets(db, we.id)).entries()) {
      if (round * mine.length + m < steps && !set.completedAt) await updateSet(db, set.id, { completedAt: now });
    }
  }
}

export async function endCircuit(db: LiftlogDB, run: CircuitRun, part: SessionPart, steps: number): Promise<void> {
  await logCircuit(db, run.workoutId, part, steps);
  if (steps > 0) await patchPart(db, run.workoutId, part.id, { state: "done", seconds: Math.max(1, Math.round((Date.now() - run.startedAt) / 1000)) });
  await circuitRun.clear(db);
}

/* ---- In words ---- */

/** What a part holds, in one line. `names` are the exercises of a strength part. */
export function partLine(p: SessionPart, names: readonly string[], daily: Wod): string {
  if (p.kind === "wod") {
    const w = p.wod ?? daily;
    return `${p.wod ? "" : `Today ${w.name}, `}${wodFormatLine(w)}: ${movesLine(w).toLowerCase()}`;
  }
  if (p.kind === "circuit") return p.circuit?.moves.length ? circuitLine(p.circuit) : "No exercises yet";
  if (p.kind === "yoga") return p.yoga ? yogaLine(p.yoga) : "No poses yet";
  if (p.kind === "strength") return names.join(", ") || "No exercises yet";
  return p.items?.map((i) => i.name).join(", ") || "Nothing in it yet";
}
