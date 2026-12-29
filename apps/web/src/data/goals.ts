import { formatKg, isWorkingSet, type ExerciseGoal, type GoalPace } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { exerciseHistory } from "./history";
import type { NextStep, Session } from "./progression";

/**
 * Goals set the pace of smart progression: the weight is never more than one step ahead of the
 * plan, and stays when the goal is reached. Exercises without a goal follow the steady pace.
 */
export type Goal = Pick<ExerciseGoal, "pace" | "kg" | "startKg" | "startedAt">;
export type RisingPace = Exclude<GoalPace, "keep">;

const YEAR = 365.25 * 86_400_000;
/** Share of the starting weight per year. */
export const PACES: Record<RisingPace, number> = { steady: 0.1, faster: 0.25 };
/** Without a goal there is no start to count from, so the pace is judged over the last half year. */
export const WINDOW = YEAR / 2;

/** By exercise id. */
export async function exerciseGoals(db: LiftlogDB, userId: string): Promise<Map<string, ExerciseGoal>> {
  const rows = (await db.exerciseGoals.where("userId").equals(userId).toArray())
    .filter((r) => !r.deletedAt)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  return new Map(rows.map((r) => [r.exerciseId, r]));
}

/** Whether these sets, from a workout started at `at`, reach the goal. "Keep" has nothing to reach. */
export const reachesGoal = (goal: Goal, bestKg: number, at: string) => goal.pace !== "keep" && bestKg >= goal.kg && at >= goal.startedAt;

/** When the goal was first reached: the end of that workout. */
async function firstReached(db: LiftlogDB, goal: ExerciseGoal): Promise<string | null> {
  const hit = (await exerciseHistory(db, goal.userId, goal.exerciseId))
    .filter(({ workout, sets }) => reachesGoal(goal, Math.max(0, ...sets.filter((s) => isWorkingSet(s) && (s.reps ?? 0) >= 1).map((s) => s.weightKg ?? 0)), workout.startedAt))
    .map(({ workout }) => workout.finishedAt!)
    .sort();
  return hit[0] ?? null;
}

/** Sets the goal of each exercise. Null removes it. A goal that was reached leaves the date behind, for its achievement. */
export async function saveGoals(db: LiftlogDB, userId: string, goals: ReadonlyMap<string, Goal | null>, now = new Date()) {
  const stamp = now.toISOString();
  const reached = new Map<string, string | null>();
  for (const [exerciseId, old] of await exerciseGoals(db, userId)) if (goals.has(exerciseId)) reached.set(exerciseId, old.reachedAt ?? (await firstReached(db, old)));
  await db.transaction("rw", db.exerciseGoals, async () => {
    for (const [exerciseId, goal] of goals) {
      const [keep, ...dupes] = (await db.exerciseGoals.where("exerciseId").equals(exerciseId).toArray())
        .filter((r) => r.userId === userId && !r.deletedAt)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const reachedAt = reached.get(exerciseId) ?? null;
      for (const row of goal ? dupes : [keep, ...dupes]) if (row) await db.exerciseGoals.update(row.id, { reachedAt: row.reachedAt ?? (row === keep ? reachedAt : null), deletedAt: stamp, updatedAt: stamp });
      if (!goal) continue;
      const { pace, kg, startKg, startedAt } = goal;
      await db.exerciseGoals.put({ id: keep?.id ?? crypto.randomUUID(), userId, exerciseId, pace, kg, startKg, startedAt, reachedAt, createdAt: keep?.createdAt ?? stamp, updatedAt: stamp, deletedAt: null });
    }
  });
}

/** Milliseconds it takes to gain `kg` from `startKg`. */
const timeFor = (kg: number, pace: RisingPace, startKg: number) => (kg / (startKg * PACES[pace])) * YEAR;

/** When the goal is within reach, counted from today if the weight is behind the plan. */
export function goalDate(goal: Goal & { pace: RisingPace }, currentKg: number, now = Date.now()): Date {
  const planned = Date.parse(goal.startedAt) + timeFor(goal.kg - goal.startKg, goal.pace, goal.startKg);
  return new Date(Math.max(planned, now + timeFor(Math.max(0, goal.kg - currentKg), goal.pace, goal.startKg)));
}

const heaviest = (s: Session) => Math.max(...s.sets.map((x) => x.weightKg ?? 0));

/** From when the pace allows `nextKg`. `history` is the last half year, newest first. */
function raiseFrom(goal: Goal | null, history: Session[], lastKg: number, nextKg: number): number {
  // Back to a weight already lifted, after a lighter day.
  if (history.some((s) => heaviest(s) >= nextKg)) return 0;
  if (goal && goal.pace !== "keep") return Date.parse(goal.startedAt) + timeFor(lastKg - goal.startKg, goal.pace, goal.startKg);
  // At most the steady pace over any half year, with room for one step also when that is more.
  const oldest = [...history].reverse();
  const i = oldest.findIndex((s) => heaviest(s) >= lastKg || nextKg <= heaviest(s) * (1 + PACES.steady / 2));
  return i <= 0 ? 0 : Date.parse(oldest[i - 1]!.startedAt) + WINDOW;
}

function dayText(t: number, now: number) {
  const year = t - now > WINDOW ? ({ year: "numeric" } as const) : {};
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...year });
}

/** The suggestion for a weighted exercise with the pace taken into account. */
export function followGoal(step: NextStep, goal: Goal | null, history: Session[], now = Date.now()): NextStep {
  const last = step.sessions[0]!;
  const lastKg = heaviest(last);
  const hold = (reason: string): NextStep => ({
    ...step,
    goal,
    kind: "same",
    weightKg: lastKg,
    goals: step.need.map((n, i) => Math.min(n.top, Math.max(n.low, last.sets[i]?.reps ?? 0))),
    change: null,
    reason,
  });
  if (goal?.pace === "keep") return step.kind === "up" || step.kind === "reps" ? hold(`Keeping your level at ${formatKg(lastKg)} kg.`) : { ...step, goal };
  if (goal && lastKg >= goal.kg && step.need.every((n, i) => (last.sets[i]?.reps ?? 0) >= n.low)) {
    return hold(`You reached your goal of ${formatKg(goal.kg)} kg. Enjoy it, or set a new one.`);
  }
  if (step.kind !== "up") return { ...step, goal };
  const nextKg = goal ? Math.min(step.weightKg!, goal.kg) : step.weightKg!;
  const from = raiseFrom(goal, history, lastKg, nextKg);
  if (from > now) return hold(goal ? `Right on plan for ${formatKg(goal.kg)} kg. Next raise from ${dayText(from, now)}.` : `A steady pace that lasts: next raise from ${dayText(from, now)}. Set a goal to choose your own.`);
  return { ...step, goal, weightKg: nextKg, change: `+${formatKg(nextKg - lastKg)} kg` };
}
