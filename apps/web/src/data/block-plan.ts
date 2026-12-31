import { MEET_LIFTS, type Level, type LiftBlock, type Meet, type MeetLift, type MeetTry, type TrainingProfile, type WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { addDays, currentGoal, dayKey, mondayOf, daysBetween } from "./goal-plan";
import type { HeavyPlan } from "./heavy-plan";
import { exerciseHistory } from "./history";
import { heavyFor, LIFT_SLUG, type HeavyReps } from "./powerlifting";
import { recentBests } from "./programs";

/**
 * Blocks of weeks for the heavy sets, and the way to a powerlifting meet with its attempts (issue #277).
 * Worked out from a start day or the day of the meet, never stored. The sources are in plan-evidence.ts.
 */
export type LiftPhase = "fives" | "threes" | "singles" | "easy" | "ease" | "meet" | "after";
export interface LiftWeek { monday: string; phase: LiftPhase }

const REPS: Record<LiftPhase, HeavyReps> = { fives: 5, threes: 3, singles: 1, easy: 5, ease: 1, meet: 1, after: 5 };
export const repsOf = (w: LiftWeek) => REPS[w.phase];
export const isLight = ({ phase }: LiftWeek) => phase === "easy" || phase === "ease" || phase === "after";

/** The heavy set of a week. The last one before a meet is about the opener. */
export function heavyOf(w: LiftWeek, level: Level): HeavyPlan {
  const plan = heavyFor(repsOf(w), level);
  if (w.phase === "easy" || w.phase === "after") return { ...plan, left: 4, back: { ...plan.back, sets: 0 } };
  if (w.phase === "ease") return { ...plan, left: 2, back: { ...plan.back, sets: 1 } };
  return plan;
}

const row = (monday: string, phases: LiftPhase[]): LiftWeek[] => phases.map((phase, i) => ({ monday: addDays(monday, 7 * i), phase }));
const times = (n: number, phase: LiftPhase): LiftPhase[] => Array.from({ length: Math.max(0, n) }, () => phase);

const BLOCKS: Record<LiftBlock["weeks"], LiftPhase[]> = {
  4: ["fives", "threes", "singles", "easy"],
  6: ["fives", "fives", "threes", "threes", "singles", "easy"],
  8: ["fives", "fives", "fives", "threes", "threes", "singles", "singles", "easy"],
};
/** The block that `today` is in: when one ends the next begins. */
export function blockWeeks(block: LiftBlock, today: string): LiftWeek[] {
  const round = Math.max(0, Math.floor(daysBetween(block.from, mondayOf(today)) / 7 / block.weeks));
  return row(addDays(block.from, 7 * round * block.weeks), BLOCKS[block.weeks]);
}

/** The block as it is now. After a meet a new one begins, instead of going on in the middle. */
export function blockNow(p: Pick<TrainingProfile, "block" | "meets">, today: string): LiftWeek[] | null {
  if (!p.block) return null;
  const starts = (p.meets ?? []).filter((m) => m.done).map((m) => addDays(mondayOf(m.date), 14)).filter((d) => d <= today);
  return blockWeeks({ ...p.block, from: [p.block.from, ...starts].sort().at(-1)! }, today);
}

/** A plan longer than this only adds more of the same. */
const MOST_BUILD = 12;
export function meetWeeks(meet: Pick<Meet, "date" | "createdOn">, level: Level): LiftWeek[] {
  const day = mondayOf(meet.date), earliest = addDays(day, -7 * (MOST_BUILD + 1)), set = mondayOf(meet.createdOn);
  const from = set > earliest ? set : earliest;
  const before = Math.max(0, Math.round(daysBetween(from, day) / 7));
  const build = Math.max(0, before - 1);
  const singles = level === "beginner" ? Math.min(2, build) : build >= 6 ? 3 : Math.min(2, build);
  const easy = build >= 8 ? 1 : 0;
  const threes = Math.min(4, Math.ceil((build - singles - easy) / 2));
  return row(from, [...times(build - singles - easy - threes, "fives"), ...times(easy, "easy"), ...times(threes, "threes"), ...times(singles, "singles"), ...times(before ? 1 : 0, "ease"), "meet", "after"]);
}
export const liftWeekOf = (weeks: readonly LiftWeek[], today: string): LiftWeek | null => weeks.find((w) => w.monday === mondayOf(today)) ?? null;

/** The meet to come, the one to say something about, or the one still being recovered from. */
export const currentMeet = (p: Pick<TrainingProfile, "meets"> | null | undefined, today: string): Meet | null =>
  [...(p?.meets ?? [])].sort((a, b) => a.date.localeCompare(b.date)).find((m) => (m.done ? m.date <= today && today < addDays(mondayOf(m.date), 14) : m.date >= today)) ?? null;
export const meetToAsk = (p: Pick<TrainingProfile, "meets"> | null | undefined, today: string): Meet | null => (p?.meets ?? []).find((m) => !m.done && m.date <= today) ?? null;

export interface LiftPlan { weeks: LiftWeek[]; week: LiftWeek | null; meet: Meet | null }
/** One day to train for at a time: the one that comes first. Without a meet it is the block, if there is one. */
export function liftPlanNow(p: TrainingProfile, today: string): LiftPlan | null {
  const level = p.levels.strength ?? "beginner";
  const goal = currentGoal(p, today), next = currentMeet(p, today);
  const meet = next && (!goal || next.date < goal.date) ? next : null;
  const block = () => { const weeks = p.focus === "powerlifting" && p.sports.includes("strength") ? blockNow(p, today) : null; return weeks && { weeks, week: liftWeekOf(weeks, today) }; };
  if (!meet) { const b = block(); return b && { ...b, meet: null }; }
  const weeks = meetWeeks(meet, level);
  const week = liftWeekOf(weeks, today);
  return { weeks, week: week ?? block()?.week ?? null, meet };
}
/** With the lifts first for as long as a meet is the goal. */
export const forMeet = (p: TrainingProfile): TrainingProfile => ({ ...p, sports: ["strength", ...p.sports.filter((s) => s !== "strength")], focus: "powerlifting", mainByMonth: undefined });

/* ---- How strong now ---- */

/** The middle of Epley and Brzycki: on their own, one is a bit high for few reps and the other a bit low. */
const factor = (reps: number) => (reps <= 1 ? 1 : (1 + reps / 30 + 36 / (37 - reps)) / 2);
export function strengthFrom(s: Pick<WorkoutSet, "weightKg" | "reps" | "rpe">): number | null {
  const reps = (s.reps ?? 0) + (s.rpe == null ? 0 : 10 - s.rpe);
  return s.weightKg && s.reps && reps <= 10 ? s.weightKg * factor(reps) : null;
}
export interface LiftNow {
  /** About what could be lifted once today. */
  max: number | null;
  /** The heaviest working set of each week, by its Monday. */
  done: Map<string, { kg: number; reps: number }>;
}
export type Strength = Record<MeetLift, LiftNow>;

export async function strengthNow(db: LiftlogDB, userId: string, now = Date.now()): Promise<Strength> {
  // One pass over the library: slugs have no index of their own.
  const slugs = new Set(Object.values(LIFT_SLUG));
  const found = new Map((await db.exercises.filter((e) => slugs.has(e.slug) && !e.deletedAt).toArray()).map((e) => [e.slug, e]));
  const one = async (lift: MeetLift): Promise<LiftNow> => {
    const exercise = found.get(LIFT_SLUG[lift]);
    if (!exercise) return { max: null, done: new Map() };
    const done: LiftNow["done"] = new Map();
    const lately: number[] = [];
    for (const { workout, sets } of await exerciseHistory(db, userId, exercise.id)) {
      const monday = mondayOf(dayKey(new Date(workout.startedAt)));
      for (const s of sets) {
        if (s.setType === "warmup" || !s.completedAt || !s.weightKg || !s.reps) continue;
        if (s.weightKg > (done.get(monday)?.kg ?? 0)) done.set(monday, { kg: s.weightKg, reps: s.reps });
        const kg = strengthFrom(s);
        // Heavy sets from the last weeks say the most.
        if (kg && now - Date.parse(workout.startedAt) < 42 * 86_400_000) lately.push(kg);
      }
    }
    const max = lately.length ? Math.max(...lately) : ((await recentBests(db, userId, [exercise.id], now)).get(exercise.id) ?? null);
    return { max, done };
  };
  const [squat, bench, deadlift] = await Promise.all(MEET_LIFTS.map(one));
  return { squat: squat!, bench: bench!, deadlift: deadlift! };
}

const to = (kg: number) => Math.max(20, Math.round(kg / 2.5) * 2.5);
/** About what the heavy set will weigh in a week to come: as strong as they are now. */
export function expectedKg(max: number | null, w: LiftWeek, level: Level): number | null {
  if (!max || w.phase === "meet") return null;
  const { reps, left } = heavyOf(w, level);
  return to(max / factor(reps + left));
}

/* ---- Attempts ---- */

export const liftsOf = (m: Pick<Meet, "lifts">): readonly MeetLift[] => (m.lifts === "bench" ? ["bench"] : MEET_LIFTS);
/** Opener and second as parts of the third: what lifters at the world championships do, and a bit lighter the first time. */
const OPEN = { usual: [0.91, 0.955], first: [0.88, 0.94] } as const;
export const MIN_JUMP = 2.5;

/** Three weights that can be loaded, each at least 2.5 kg more than the one before. */
export function attemptsFor(max: number, first: boolean, opener?: number): [number, number, number] {
  const third = Math.max(25, Math.floor(max / 2.5) * 2.5);
  const [a, b] = OPEN[first ? "first" : "usual"];
  const one = opener ?? Math.min(to(third * a), third - 5);
  const two = opener ? to((opener + Math.max(third, opener + 5)) / 2) : to(third * b);
  const second = Math.max(one + MIN_JUMP, Math.min(two, Math.max(third, one + 5) - MIN_JUMP));
  return [one, second, Math.max(third, second + MIN_JUMP)];
}

/** The weight to hand in next. A missed one is never made lighter: the bar can't go down at a meet. */
export function nextAttempt(plan: readonly [number, number, number], tries: readonly MeetTry[]): number | null {
  const last = tries.at(-1);
  if (tries.length >= 3) return null;
  if (!last) return plan[0];
  if (!last.good) return last.kg;
  const jump = plan[tries.length]! - plan[tries.length - 1]!;
  const kg = last.kg + (last.feel === "easy" ? jump + 2.5 : last.feel === "hard" ? jump / 2 : jump);
  return Math.max(last.kg + MIN_JUMP, to(kg));
}
export const lowestNext = (tries: readonly MeetTry[]): number => { const last = tries.at(-1); return last ? (last.good ? last.kg + MIN_JUMP : last.kg) : 20; };
export const bestTry = (tries: readonly MeetTry[] | undefined): number | null => (tries ?? []).reduce<number | null>((n, t) => (t.good && t.kg > (n ?? 0) ? t.kg : n), null);
/** Null until every lift has a good one. */
export function meetTotal(m: Pick<Meet, "lifts" | "tries">): number | null {
  const all = liftsOf(m).map((l) => bestTry(m.tries?.[l]));
  return all.some((k) => k === null) ? null : all.reduce<number>((n, k) => n + k!, 0);
}
/** The lift being done, in the order of a meet. */
export const liftUp = (m: Pick<Meet, "lifts" | "tries">): MeetLift | null => liftsOf(m).find((l) => (m.tries?.[l]?.length ?? 0) < 3) ?? null;
