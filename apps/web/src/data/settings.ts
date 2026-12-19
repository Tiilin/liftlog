import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";

const KEY = "settings.showRpe";

export function useShowRpe(): boolean {
  return useLiveQuery(async () => (await db.meta.get(KEY))?.value === "1", [], false);
}

export async function setShowRpe(on: boolean) {
  await db.meta.put({ key: KEY, value: on ? "1" : "0" });
}

const GOAL_KEY = "settings.weeklyGoal";
export const DEFAULT_WEEKLY_GOAL = 3;

/** Workouts per week that count toward the week streak. */
export function useWeeklyGoal(): number {
  return useLiveQuery(async () => Number((await db.meta.get(GOAL_KEY))?.value) || DEFAULT_WEEKLY_GOAL, [], DEFAULT_WEEKLY_GOAL);
}

const REWARDS_KEY = "settings.rewards";

/** "Beat last time" chips, live PR badges, their sounds and the finish summary. On by default. */
export function useRewards(): boolean {
  return useLiveQuery(async () => (await db.meta.get(REWARDS_KEY))?.value !== "0", [], true);
}

export async function setRewards(on: boolean) {
  await db.meta.put({ key: REWARDS_KEY, value: on ? "1" : "0" });
}

const REST_WARNING_KEY = "settings.restWarning";

/** Short beep when 10 seconds of rest are left. On by default. */
export function useRestWarning(): boolean {
  return useLiveQuery(async () => (await db.meta.get(REST_WARNING_KEY))?.value !== "0", [], true);
}

export async function setRestWarning(on: boolean) {
  await db.meta.put({ key: REST_WARNING_KEY, value: on ? "1" : "0" });
}

const PLATE_CALCULATOR_KEY = "settings.plateCalculator";

/** Plate button on barbell sets. On by default. */
export function usePlateCalculator(): boolean {
  return useLiveQuery(async () => (await db.meta.get(PLATE_CALCULATOR_KEY))?.value !== "0", [], true);
}

export async function setPlateCalculator(on: boolean) {
  await db.meta.put({ key: PLATE_CALCULATOR_KEY, value: on ? "1" : "0" });
}
