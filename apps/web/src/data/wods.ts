import { dayStreak, formatElapsed, formatKg, formatWodResult, moveAmount, newWorkoutRow, wodCount, type LoggedWod, type OwnWod, type Wod, type WodFormat, type WodMove, type WodResult, type Workout } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { z } from "zod";
import { dailyById, dailyLoads } from "./daily-wod";
import { db as appDb, type LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";
import { levelRank } from "./wod-levels";
import { getActiveWorkout } from "./workouts";

/**
 * Workouts of the day (issue #203): the well-known ones, the user's own, the clock while one is
 * running, and how results are written and compared.
 */

const move = (slug: string, name: string, amount: number | null, kg: number | null = null, unit: WodMove["unit"] = "reps"): WodMove => ({ slug, name, amount, unit, kg });
const wod = (id: string, name: string, format: WodFormat, moves: WodMove[], more: Partial<Wod> = {}): Wod => ({ id, name, format, minutes: null, rounds: 1, scheme: null, alternate: false, moves, ...more });

const pullups = (n: number | null) => move("Pullups", "Pull-ups", n);
const pushups = (n: number | null) => move("Pushups", "Push-ups", n);
const squats = (n: number | null) => move("Bodyweight_Squat", "Air squats", n);
const situps = (n: number | null) => move("Sit-Up", "Sit-ups", n);
const handstand = (n: number | null) => move("Handstand_Push-Ups", "Handstand push-ups", n);
const run = (m: number) => move("Running_Outdoor", "Run", m, null, "m");
const count = (scheme: number[]) => ({ scheme, rounds: scheme.length });

/** Benchmark workouts. Weights are the two standard loads, rounded to plates that exist in kg; the heavier is the default. */
export const KNOWN_WODS: readonly Wod[] = [
  wod("cindy", "Cindy", "amrap", [pullups(5), pushups(10), squats(15)], { minutes: 20 }),
  wod("fran", "Fran", "time", [move("Barbell_Thruster", "Thrusters", null, 42.5), pullups(null)], count([21, 15, 9])),
  wod("murph", "Murph", "time", [run(1600), pullups(100), pushups(200), squats(300), run(1600)]),
  wod("annie", "Annie", "time", [move("Double-Unders", "Double-unders", null), situps(null)], count([50, 40, 30, 20, 10])),
  wod("karen", "Karen", "time", [move("Wall_Ball", "Wall balls", 150, 9)]),
  wod("diane", "Diane", "time", [move("Barbell_Deadlift", "Deadlifts", null, 100), handstand(null)], count([21, 15, 9])),
  wod("helen", "Helen", "time", [run(400), move("Two-Arm_Kettlebell_Swings", "Kettlebell swings", 21, 24), pullups(12)], { rounds: 3 }),
  wod("chelsea", "Chelsea", "emom", [pullups(5), pushups(10), squats(15)], { minutes: 30 }),
  wod("grace", "Grace", "time", [move("Clean_and_Jerk", "Clean and jerks", 30, 60)]),
  wod("isabel", "Isabel", "time", [move("Snatch", "Snatches", 30, 60)]),
  wod("jackie", "Jackie", "time", [move("Rowing_Stationary", "Row", 1000, null, "m"), move("Barbell_Thruster", "Thrusters", 50, 20), pullups(30)]),
  wod("angie", "Angie", "time", [pullups(100), pushups(100), situps(100), squats(100)]),
  wod("mary", "Mary", "amrap", [handstand(5), move("Calisthenics_Pistol_Squat", "Pistol squats", 10), pullups(15)], { minutes: 20 }),
];

/** The two Rx loads of each weighted move, heavier first. */
const STANDARD_KG: Record<string, readonly number[]> = {
  "fran/Barbell_Thruster": [42.5, 30], "diane/Barbell_Deadlift": [100, 70], "karen/Wall_Ball": [9, 6], "helen/Two-Arm_Kettlebell_Swings": [24, 16],
  "grace/Clean_and_Jerk": [60, 42.5], "isabel/Snatch": [60, 42.5], "jackie/Barbell_Thruster": [20, 15],
};

export const rxLoads = (w: Wod, m: WodMove): readonly number[] => STANDARD_KG[`${w.id}/${m.slug}`] ?? (dailyById(w.id) ? dailyLoads(m.slug) : []);

/** A WOD that comes with the app: a well-known one, or a day's suggestion. */
export const builtIn = (id: string): Wod | undefined => KNOWN_WODS.find((w) => w.id === id) ?? dailyById(id);

/** Easier moves to swap in, by the move they replace. */
export const EASIER: Record<string, readonly { slug: string; name: string }[]> = {
  Calisthenics_Toes_to_Bar: [{ slug: "Hanging_Leg_Raise", name: "Hanging leg raises" }, { slug: "Sit-Up", name: "Sit-ups" }],
  Pullups: [{ slug: "Band_Assisted_Pull-Up", name: "Band pull-ups" }, { slug: "Inverted_Row", name: "Inverted rows" }],
  Pushups: [{ slug: "Incline_Push-Up", name: "Incline push-ups" }, { slug: "Calisthenics_Knee_Push_Up", name: "Knee push-ups" }],
  "Handstand_Push-Ups": [{ slug: "Calisthenics_Pike_Push_Up", name: "Pike push-ups" }, { slug: "Pushups", name: "Push-ups" }, { slug: "Calisthenics_Knee_Push_Up", name: "Knee push-ups" }],
  Calisthenics_Pistol_Squat: [{ slug: "Bodyweight_Squat", name: "Air squats" }],
  "Double-Unders": [{ slug: "Rope_Jumping", name: "Single-unders" }],
};

/** The user's own WODs, the last changed first. One kept on two phones shows once. */
export async function ownWods(db: LiftlogDB, userId: string): Promise<Wod[]> {
  const rows = (await ownRows(db, userId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return [...new Map(rows.map((r) => [r.wod.id, r.wod])).values()];
}
const ownRows = (db: LiftlogDB, userId: string, wodId?: string): Promise<OwnWod[]> =>
  db.wods.where("userId").equals(userId).filter((r) => !r.deletedAt && (!wodId || r.wod.id === wodId)).toArray();
export const useOwnWods = (userId: string): Wod[] | undefined => useLiveQuery(() => ownWods(appDb, userId), [userId]);

export async function saveOwnWod(db: LiftlogDB, userId: string, wod: Wod, now = new Date()): Promise<void> {
  const stamp = now.toISOString();
  await db.transaction("rw", db.wods, async () => {
    const [row] = await ownRows(db, userId, wod.id);
    if (row) await db.wods.update(row.id, { wod, updatedAt: stamp });
    // One of the app's own keeps its name for an id, which is no UUID.
    else await db.wods.add({ id: z.uuid().safeParse(wod.id).success ? wod.id : crypto.randomUUID(), userId, wod, createdAt: stamp, updatedAt: stamp, deletedAt: null });
  });
}

/** Its results stay in the history. */
export async function deleteOwnWod(db: LiftlogDB, userId: string, wodId: string, now = new Date()): Promise<void> {
  const stamp = now.toISOString();
  await db.transaction("rw", db.wods, async () => {
    for (const row of await ownRows(db, userId, wodId)) await db.wods.update(row.id, { deletedAt: stamp, updatedAt: stamp });
  });
}

/* ---- Reading a WOD ---- */

export const FORMAT_HELP: Record<WodFormat, string> = {
  time: "Get through it all as fast as you can",
  amrap: "As many rounds as you can before the time is up",
  emom: "New work at the start of every minute, rest until the next",
};

/** "5 pull-ups, 10 push-ups, 15 air squats". */
export function movesLine(w: Wod): string {
  const line = w.moves.map((m) => [moveAmount(w, m), m.name.toLowerCase(), m.kg !== null && !KNOWN_WODS.some((k) => k.id === w.id) && `${formatKg(m.kg)} kg`].filter(Boolean).join(" ")).join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The work of a minute (from 0) in an EMOM. */
export const minuteMoves = (w: Wod, minute: number) => (w.alternate ? [w.moves[minute % w.moves.length]!] : w.moves);

/** What a move adds to an AMRAP score: its reps, or one for a run or a hold. */
export const moveReps = (m: WodMove) => (m.unit === "reps" ? (m.amount ?? 1) : 1);
const roundReps = (w: Wod) => w.moves.reduce((n, m) => n + moveReps(m), 0);

/* ---- Results ---- */

/** Higher is better; only comparable within one version. Finishing always beats stopping early. */
function score(w: Wod, r: WodResult): number {
  if (w.format === "amrap") return r.rounds * roundReps(w) + r.reps;
  if (w.format === "emom") return r.rounds;
  return r.parts === null ? 1e6 - r.seconds : r.parts;
}

/** Same work, reps and weights, so that results can be compared. */
export const wodVersion = (w: Wod) => JSON.stringify([w.format, w.minutes, w.rounds, w.scheme, w.alternate, w.moves.map((m) => [m.slug ?? m.name, m.amount, m.kg])]);
export interface WodAttempt { workout: Workout; wod: LoggedWod; result: WodResult }

/** Finished attempts, newest first. */
export async function wodAttempts(db: LiftlogDB, userId: string, id?: string): Promise<WodAttempt[]> {
  const rows = await db.workouts.where("userId").equals(userId).filter((w) => !w.deletedAt && !!w.finishedAt && !!w.wod?.result && (!id || w.wod.id === id)).toArray();
  return rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map((workout) => ({ workout, wod: workout.wod!, result: workout.wod!.result! }));
}

/** Best first, for friends doing the same WOD: Rx before Intermediate before Beginner. */
export const compareWods = (a: LoggedWod & { result: WodResult }, b: LoggedWod & { result: WodResult }) => levelRank(b) - levelRank(a) || score(b, b.result) - score(a, a.result);

/** The best attempt at exactly this version. */
export function bestAttempt(w: Wod, attempts: readonly WodAttempt[]): WodAttempt | null {
  const same = attempts.filter((a) => wodVersion(a.wod) === wodVersion(w));
  return same.reduce<WodAttempt | null>((best, a) => (!best || score(w, a.result) > score(w, best.result) ? a : best), null);
}

/** "+1 round and 3 reps", "22 s faster"; null when it wasn't better. */
export function improvement(w: Wod, now: WodResult, before: WodResult): string | null {
  const d = score(w, now) - score(w, before);
  if (d <= 0) return null;
  if (w.format === "emom") return `+${wodCount(d, "minute")}`;
  if (w.format === "amrap") {
    const per = roundReps(w);
    return `+${[Math.floor(d / per) && wodCount(Math.floor(d / per), "round"), d % per && wodCount(d % per, "rep")].filter(Boolean).join(" and ")}`;
  }
  if (now.parts !== null) return `+${wodCount(d, "part")}`;
  if (before.parts !== null) return "All the way through this time";
  return `${d < 60 ? `${d} s` : `${formatElapsed(d * 1000)}`} faster`;
}

/** What the finish page says about it. */
export async function wodFinish(db: LiftlogDB, workout: Workout, w: LoggedWod, result: WodResult) {
  const before = bestAttempt(w, (await wodAttempts(db, workout.userId, w.id)).filter((a) => a.workout.id !== workout.id && a.workout.startedAt < workout.startedAt));
  const better = before && improvement(w, result, before.result);
  const stats: [string, string][] = [["Result", formatWodResult(w, result)]];
  if (before) stats.push([better ? "Best before" : "Your best", formatWodResult(w, before.result)]);
  const days = w.day ? dayStreak((await wodAttempts(db, workout.userId)).map((a) => a.wod.day), w.day) : 0;
  if (days > 1) stats.push(["Streak", `${days} WODs`]);
  return { name: w.name, day: w.day ?? null, stats, best: !!better, compare: better ? `${better}${/time$/.test(better) ? "" : /faster$/.test(better) ? " than your best" : " vs your best"}` : null };
}

/* ---- The clock ---- */

/** Seconds to get in place after tapping Start. */
export const GET_READY = 10;

/** Timestamps, not a counter, so it stays right if the phone locks. `marks` are the taps: rounds done, or parts done. */
const runSchema = z.object({ workoutId: z.string(), startsAt: z.number(), marks: z.array(z.number()), stoppedAt: z.number().nullable() });
export type WodRun = z.infer<typeof runSchema>;
export const wodRun = localSetting<WodRun, null>("wod.run", null, json(runSchema));

export async function startWod(db: LiftlogDB, userId: string, w: Wod, day: string | null, at = Date.now()): Promise<void> {
  if (await getActiveWorkout(db, userId)) return;
  const now = new Date(at).toISOString();
  const workout: Workout = { ...newWorkoutRow({ userId, now, newId: () => crypto.randomUUID() }, { startedAt: now }), wod: { ...w, result: null, day } };
  await wodRun.set({ workoutId: workout.id, startsAt: at + GET_READY * 1000, marks: [], stoppedAt: null }, db);
  await db.workouts.add(workout);
}

export async function saveWodResult(db: LiftlogDB, workout: Workout, w: Wod, result: WodResult, notes: string | null, startedAt = workout.startedAt): Promise<void> {
  const finishedAt = new Date(Date.parse(startedAt) + Math.max(1, result.seconds) * 1000).toISOString();
  await db.workouts.update(workout.id, { wod: { ...w, result }, notes, startedAt, finishedAt, updatedAt: new Date().toISOString() });
}
