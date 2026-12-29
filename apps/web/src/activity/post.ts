import { bodyPartSets, BODY_PARTS, formatWodResult, isMuscleGroup, MUSCLE_GROUPS, wodFormatLine, type BodyPart, type Exercise, type FeedItem, type MuscleGroup, type Workout } from "@liftlog/shared";
import { ACTIVITIES, formatDistance, formatRate, rateLabel, type Activity } from "../data/activities";
import type { TrainedMuscles } from "../data/muscles";
import { localDayKey, type WorkoutFacts } from "../data/profile-stats";
import type { Place } from "../data/places";
import { muscleLabel } from "../data/social";
import { withPartners } from "../data/partners";
import { formatWorkoutDuration } from "../workout/format";
import type { Stat } from "./Stats";

/** What a workout looks like on a card, one's own or a friend's. */
export interface Post {
  id: string;
  /** The page it opens. */
  to: string;
  kind: Activity | "strength" | "wod" | "session";
  title: string;
  /** "Yesterday, 18:20 · with Sam" */
  when: string;
  /** Where, when it was given. */
  place?: Pick<Place, "name" | "kind"> | null;
  variant?: Workout["variant"];
  stats: Stat[];
  exercises: { name: string; sets?: number }[];
  muscles: TrainedMuscles | null;
  /** Personal records, by exercise. */
  records: number;
  /** Distance of the latest ones of the same kind, oldest first, this one last. */
  trend: Trend | null;
  /** The moves of a WOD, in words. */
  line?: string;
}
export interface Trend { activity: Activity; distances: number[] }

const PART_OF_DAY = ["Morning", "Afternoon", "Evening"] as const;
/** "mountain bike ride": the label as a noun. */
export const noun = (a: Activity) => (a.slug === "Mountain_Biking" ? "mountain bike ride" : a.label.toLowerCase());
/** "Evening run" */
export function activityTitle(activity: Activity, at: Date): string {
  const h = at.getHours();
  return `${PART_OF_DAY[h < 12 ? 0 : h < 17 ? 1 : 2]} ${noun(activity)}`;
}

const DAY = 86_400_000;
/** "Today", "Yesterday", "Sunday" within a week, else "Sun 14 Dec". */
export function dayLabel(day: string, now = new Date()): string {
  const d = new Date(`${day}T12:00:00`);
  const ago = Math.round((Date.parse(`${localDayKey(now)}T12:00:00`) - d.getTime()) / DAY);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}
export const whenLabel = (iso: string | Date) => {
  const d = new Date(iso);
  return `${dayLabel(localDayKey(d))}, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
};

export function activityStats(activity: Activity, distanceM: number | null, seconds: number | null): Stat[] {
  const rate = formatRate(activity, distanceM, seconds);
  return [
    ...(distanceM ? [["Distance", formatDistance(activity, distanceM)] satisfies Stat] : []),
    ...(rate ? [[activity.rate === "speed" ? "Speed" : rateLabel(activity), rate] satisfies Stat] : []),
    ...(seconds ? [["Time", formatWorkoutDuration(seconds * 1000)] satisfies Stat] : []),
  ];
}

/** Muscles of exercises known on this phone. Null when there are none to draw. */
export function musclesOf(exercises: readonly (Pick<Exercise, "primaryMuscles" | "secondaryMuscles" | "category"> | undefined)[]): TrainedMuscles | null {
  const pick = (key: "primaryMuscles" | "secondaryMuscles") => new Set(exercises.flatMap((e) => (e && e.category !== "cardio" ? e[key].filter(isMuscleGroup) : []))) as Set<MuscleGroup>;
  const primary = pick("primaryMuscles");
  const secondary = pick("secondaryMuscles");
  if (!primary.size) return null;
  return { primary: MUSCLE_GROUPS.filter((m) => primary.has(m)), secondary: MUSCLE_GROUPS.filter((m) => secondary.has(m) && !primary.has(m)) };
}

/** Share of the workout's sets per body part, largest first. */
export function muscleSplit(entries: Parameters<typeof bodyPartSets>[0]): { part: BodyPart; share: number }[] {
  const parts = bodyPartSets(entries);
  const all = BODY_PARTS.reduce((n, p) => n + parts[p].total, 0);
  return all ? BODY_PARTS.map((part) => ({ part, share: parts[part].total / all })).filter((p) => p.share > 0).sort((a, b) => b.share - a.share) : [];
}

const TREND = 8;
/** `facts` newest first, `f` one of them. Nothing to compare with less than three. */
export function trendOf(f: WorkoutFacts, facts: readonly WorkoutFacts[]): Trend | null {
  const { logged } = f;
  if (!logged?.set.distanceM) return null;
  const distances = facts.slice(facts.indexOf(f)).flatMap((x) => (x.logged?.activity.slug === logged.activity.slug && x.logged.set.distanceM ? [x.logged.set.distanceM] : [])).slice(0, TREND).reverse();
  return distances.length > 2 ? { activity: logged.activity, distances } : null;
}

export function ownPost(f: WorkoutFacts, facts: readonly WorkoutFacts[], routineName: string | null | undefined, place: Place | null): Post {
  const { workout, logged } = f;
  const session = workout.session;
  // A session with a WOD in it is shown as the session.
  const wod = session ? null : workout.wod;
  const did = session?.parts.filter((p) => p.state === "done") ?? [];
  const time: Stat = ["Time", formatWorkoutDuration(f.durationMin * 60_000)];
  const sets = f.exerciseSets.reduce((n, e) => n + e.sets, 0);
  return {
    id: workout.id,
    to: `/workouts/${workout.id}`,
    kind: logged?.activity ?? (session ? "session" : wod ? "wod" : "strength"),
    title: session?.name ?? wod?.name ?? (logged ? activityTitle(logged.activity, new Date(workout.startedAt)) : (routineName ?? muscleLabel(f))),
    when: [whenLabel(workout.startedAt), withPartners(workout)].filter(Boolean).join(" · "),
    place: logged ? null : place,
    variant: workout.variant,
    stats: logged
      ? activityStats(logged.activity, logged.set.distanceM, logged.set.durationSeconds)
      : wod?.result
        ? [["Result", formatWodResult(wod, wod.result)]]
        : [time, ...(f.volumeKg > 0 ? [["Volume", `${Math.round(f.volumeKg).toLocaleString()} kg`] satisfies Stat] : []), ...(session ? (workout.wod?.result ? [[workout.wod.name, formatWodResult(workout.wod, workout.wod.result)] satisfies Stat] : []) : [["Sets", String(sets)] satisfies Stat])],
    exercises: logged || wod ? [] : f.exerciseSets.map((e) => ({ name: e.exercise.name, sets: e.sets })),
    muscles: logged || wod ? null : musclesOf(f.exerciseSets.map((e) => e.exercise)),
    records: f.records.length,
    trend: trendOf(f, facts),
    line: session ? did.map((p) => p.name).join(" · ") : wod ? wodFormatLine(wod) : undefined,
  };
}

export type SharedWorkout = Extract<FeedItem, { kind: "workout" }>;

export function friendPost(w: SharedWorkout, exercises: readonly (Exercise | undefined)[]): Post {
  const activity = w.activity && ACTIVITIES.find((a) => a.slug === w.activity!.slug);
  const sets = w.exercises.reduce((n, e) => n + (e.sets ?? 0), 0);
  const at = w.time ? new Date(`${w.day}T${w.time}`) : null;
  return {
    id: w.id,
    to: `/friends/${w.userId}/activities/${w.id}`,
    kind: activity ?? "strength",
    title: activity && at && w.label === activity.label ? activityTitle(activity, at) : w.label,
    when: [at ? whenLabel(at) : dayLabel(w.day), w.trainedWith && `with ${w.trainedWith}`].filter(Boolean).join(" · "),
    place: w.place,
    stats: activity
      ? activityStats(activity, w.activity!.distanceM, w.activity!.seconds)
      : [["Time", formatWorkoutDuration(w.minutes * 60_000)], ["Exercises", String(w.exercises.length)], ...(sets ? [["Sets", String(sets)] satisfies Stat] : [])],
    exercises: activity ? [] : w.exercises,
    muscles: activity ? null : musclesOf(exercises),
    records: 0,
    trend: null,
  };
}

