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

/** What two training partners share, said before either of them agrees. */
export const PARTNER_SHARING =
  "You'll see each other's sets from last time, with weights and reps, and the total you lift together. Notes, RPE and body weight stay private.";
