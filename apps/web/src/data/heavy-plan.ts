import { estimatedOneRepMax, type TargetSet, type WorkoutSet } from "@liftlog/shared";

/**
 * One heavy set, then back-off sets whose weight follows it (issue #263). The heavy set is planned by
 * effort: how many reps should be left. That works as well as a percentage of the max, and needs no
 * tested max. The rules and what they build on are shown to the user from plan-evidence.ts.
 */
export interface HeavyPlan {
  /** Reps of the heavy set, and how many should be left after it. */
  reps: number;
  left: number;
  warmups: boolean;
  back: { sets: number; reps: number; share: number };
}

/** Lighter back-off sets after a single, which is closer to the max than three or five reps are. */
export const DEFAULT_HEAVY: Record<1 | 3 | 5, HeavyPlan> = {
  1: { reps: 1, left: 1, warmups: true, back: { sets: 3, reps: 3, share: 0.8 } },
  3: { reps: 3, left: 2, warmups: true, back: { sets: 3, reps: 3, share: 0.9 } },
  5: { reps: 5, left: 2, warmups: true, back: { sets: 2, reps: 5, share: 0.9 } },
};
const RAMP: readonly (readonly [share: number, reps: number])[] = [[0.4, 5], [0.55, 4], [0.7, 2], [0.85, 1]];

const set = (more: Partial<TargetSet>): TargetSet => ({ setType: "normal", reps: null, repsMax: null, weightKg: null, durationSeconds: null, distanceM: null, ...more });
export function heavySets({ reps, left, warmups, back }: HeavyPlan): TargetSet[] {
  return [
    ...(warmups ? RAMP.map(([share, n]) => set({ setType: "warmup", reps: n, share })) : []),
    set({ reps, left }),
    ...Array.from({ length: back.sets }, () => set({ reps: back.reps, share: back.share })),
  ];
}
export const isHeavyPlan = (list: readonly TargetSet[]): boolean => list.some((s) => s.left != null);

export function heavyPlanOf(list: readonly TargetSet[]): HeavyPlan | null {
  const top = list.find((s) => s.left != null);
  if (!top) return null;
  const back = list.filter((s) => s.share != null && s.setType !== "warmup");
  return { reps: top.reps ?? 1, left: top.left!, warmups: list.some((s) => s.setType === "warmup"), back: { sets: back.length, reps: back[0]?.reps ?? 3, share: back[0]?.share ?? 0.8 } };
}

export function heavyWords(list: readonly TargetSet[]): { value: string; unit: string }[] {
  const p = heavyPlanOf(list)!;
  const warmups = list.filter((s) => s.setType === "warmup").length;
  return [
    { value: `1 × ${p.reps}`, unit: "heavy" },
    ...(p.back.sets ? [{ value: `${p.back.sets} × ${p.back.reps}`, unit: "back-off" }] : []),
    ...(warmups ? [{ value: `+${warmups}`, unit: "warm-up" }] : []),
  ];
}

/* ---- Effort ---- */

/** RPE 8 is the same as two reps left. */
export const rpeOf = (left: number) => 10 - left;
type Lifted = Pick<WorkoutSet, "weightKg" | "reps" | "rpe">;
/** Epley, counting the reps that were left. */
export const maxFrom = (s: Lifted): number | null => (s.rpe == null ? estimatedOneRepMax(s.weightKg, s.reps) : estimatedOneRepMax(s.weightKg, (s.reps ?? 0) + (10 - s.rpe)));

/**
 * How much the back-off sets move, in per cent, when the heavy set was harder or easier than planned. People are
 * about one rep off when they judge what is left, so a difference of one changes nothing. From there it is 4 % a
 * rep. When the planned reps weren't reached there is no doubt, and every rep counts.
 */
export function adjustment(plan: HeavyPlan, top: Lifted): number {
  if (top.rpe == null) return 0;
  const left = 10 - top.rpe, reps = top.reps ?? plan.reps;
  const diff = reps + left - (plan.reps + plan.left);
  const off = left === 0 && reps < plan.reps ? diff : Math.sign(diff) * Math.max(0, Math.abs(diff) - 1);
  return off === 0 ? 0 : Math.max(-12, Math.min(8, off * 4));
}

/* ---- Weights ---- */

export type Weights = readonly number[] | null;
/** The closest weight there is, never lighter than an empty bar. */
export function loadable(kg: number, weights: Weights): number {
  if (weights?.length) return weights.reduce((a, b) => (Math.abs(b - kg) < Math.abs(a - kg) ? b : a));
  return Math.max(20, Math.round(kg / 2.5) * 2.5);
}

/** What the heavy set was done with last, for the same number of reps, and the best estimated max lately. */
export interface Basis {
  last: Lifted | null;
  best: number | null;
  step: number;
  weights: Weights;
}
export interface HeavySuggestion { kg: number; why: string }
export function suggestHeavy(plan: HeavyPlan, { last, best, step, weights }: Basis): HeavySuggestion | null {
  // The light week and the last heavy day before a meet: meant to be easier than last time, so not a step up from it.
  const lighter = plan.back.sets < 2 && plan.left > DEFAULT_HEAVY[plan.reps as 1 | 3 | 5]?.left;
  if (lighter && best) return { kg: loadable(best / (1 + (plan.reps + plan.left) / 30), weights), why: "Lighter on purpose this week." };
  if (last?.weightKg && last.rpe != null) {
    const spare = (last.reps ?? 0) + (10 - last.rpe) - (plan.reps + plan.left);
    if (spare === 0 || spare === 1) return { kg: loadable(last.weightKg + step, weights), why: "Last time went as planned, so a little more." };
    if (spare === -1) return { kg: last.weightKg, why: "Last time was a bit harder than planned, so the same again." };
    return { kg: loadable(maxFrom(last)! / (1 + (plan.reps + plan.left) / 30), weights), why: spare > 0 ? "Last time was easier than planned." : "Last time was much harder than planned, so a bit lighter." };
  }
  if (!best) return null;
  return { kg: loadable(best / (1 + (plan.reps + plan.left) / 30), weights), why: "Worked out from your best sets of the last three months." };
}

/** What each empty set stands for. `kg` is the suggested heavy weight, used until the set has one of its own. */
export function heavyFill(list: readonly TargetSet[], sets: readonly WorkoutSet[], kg: number | null, weights: Weights): WorkoutSet[] {
  const plan = heavyPlanOf(list)!;
  const top = sets.find((s) => s.setType !== "warmup");
  const topKg = top?.weightKg ?? kg;
  const change = top?.completedAt ? 1 + adjustment(plan, top) / 100 : 1;
  const warm = list.filter((s) => s.setType === "warmup");
  const rest = list.filter((s) => s.setType !== "warmup" && s.share != null);
  let w = 0, b = 0;
  return sets.map((s) => {
    if (s === top) return { ...s, weightKg: topKg, reps: plan.reps };
    const from = s.setType === "warmup" ? warm[Math.min(w++, warm.length - 1)] : rest[Math.min(b++, rest.length - 1)];
    if (!from || topKg === null) return { ...s, weightKg: null, reps: from?.reps ?? null };
    return { ...s, weightKg: loadable(topKg * from.share! * (s.setType === "warmup" ? 1 : change), weights), reps: from.reps };
  });
}
