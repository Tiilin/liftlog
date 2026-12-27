import { formatDistance, formatRate, type Activity } from "../data/activities";
import { formatElapsed } from "../workout/format";

/** "8.2 km · 45:10 · 5:30 /km" */
export const describeResult = (activity: Activity, r: { distanceM: number | null; durationSeconds: number }) =>
  [r.distanceM && formatDistance(activity, r.distanceM), formatElapsed(r.durationSeconds * 1000), formatRate(activity, r.distanceM, r.durationSeconds)].filter(Boolean).join(" · ");
