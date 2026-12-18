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
