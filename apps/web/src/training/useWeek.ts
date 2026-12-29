import { DEFAULT_PLATES_KG } from "../data/plates";
import { GEAR, type Sport, type TrainingProfile } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { inLibrary } from "../data/own-exercises";
import { NO_EQUIPMENT, usePlaces, type Place } from "../data/places";
import { weekStart, workoutFacts } from "../data/profile-stats";
import { recentBests } from "../data/programs";
import { sportOf, useTrainingProfile } from "../data/training-profile";
import type { YearPart } from "../data/season";
import { useToday } from "../data/today";
import { buildWeek, type Session, type TrainingWeek } from "../data/training-week";
import { useRoutineList, type ListedRoutine } from "../routines/useRoutineList";

/** Until the user has said where they train: a gym with everything. */
const ANY_GYM: Place = { ...NO_EQUIPMENT, id: "any", name: "Gym", kind: "gym", gear: [...GEAR], platesKg: DEFAULT_PLATES_KG };

export interface PlannedSession extends Session {
  /** The user's own routine for it, instead of the suggestion. */
  own: ListedRoutine | null;
  done: boolean;
}
export interface MyWeek {
  profile: TrainingProfile;
  leftOut: Sport[];
  part: YearPart | null;
  month: number;
  sessions: PlannedSession[];
  /** The first one not done this week. */
  next: PlannedSession | null;
  place: Place;
  routines: ListedRoutine[];
}

/** This week's sessions, ticked off by what has been done since Monday. Null without a training profile. */
export function useMyWeek(userId: string): MyWeek | null | undefined {
  const profile = useTrainingProfile(userId);
  const month = Number(useToday().slice(5, 7)) - 1;
  const places = usePlaces(userId);
  const routines = useRoutineList(userId);
  const data = useLiveQuery(async () => {
    const rows = await db.exercises.filter((e) => inLibrary(e, userId)).toArray();
    const since = weekStart(new Date()).getTime();
    const facts = (await workoutFacts(db, userId)).filter((f) => Date.parse(f.workout.startedAt) >= since);
    return { bySlug: new Map(rows.map((e) => [e.slug, e])), bests: await recentBests(db, userId, rows.map((e) => e.id)), done: facts.map(sportOf) };
  }, [userId]);
  if (profile === null) return null;
  if (!profile || !places || !routines || !data) return undefined;

  const place = places[0] ?? ANY_GYM;
  const week: TrainingWeek = buildWeek({ profile, place, bySlug: data.bySlug, bests: data.bests, month });
  const left = new Map<Sport, number>();
  for (const s of data.done) if (s) left.set(s, (left.get(s) ?? 0) + 1);
  const sessions = week.sessions.map((s): PlannedSession => {
    const n = left.get(s.as ?? s.sport) ?? 0;
    left.set(s.as ?? s.sport, n - 1);
    return { ...s, done: n > 0, own: routines.own.find((r) => r.full.routine.id === profile.routines[s.key]) ?? null };
  });
  return { profile, leftOut: week.leftOut, part: week.part, month, sessions, next: sessions.find((s) => !s.done) ?? null, place, routines: routines.own };
}
export const sessionTitle = (s: PlannedSession) => s.own?.full.routine.name ?? s.name;
