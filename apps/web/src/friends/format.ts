import { localDayKey, weekStart } from "../data/profile-stats";

/** "today", "yesterday", "Monday" (this week), or "12 Dec". */
export function relativeDay(day: string, now = new Date()): string {
  const today = localDayKey(now);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (day === today) return "today";
  if (day === localDayKey(y)) return "yesterday";
  const d = new Date(`${day}T12:00:00`);
  if (d >= weekStart(now)) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export const currentWeekKey = (now = new Date()) => localDayKey(weekStart(now));

/** "5 exercises, 14 sets" */
export const formatAmount = (n: { exercises: number; sets: number }) => `${n.exercises} ${n.exercises === 1 ? "exercise" : "exercises"}, ${n.sets} ${n.sets === 1 ? "set" : "sets"}`;

/** "2 workouts to go" */
export const toGo = (left: number) => `${left} ${left === 1 ? "workout" : "workouts"} to go`;
