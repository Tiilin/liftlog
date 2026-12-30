import type { Exercise, Sport, TrainingProfile } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { inLibrary } from "../data/own-exercises";
import { placeOr, usePlaces, type Place } from "../data/places";
import { weekStart, workoutFacts } from "../data/profile-stats";
import { recentBests } from "../data/programs";
import { sportOf, useTrainingProfile } from "../data/training-profile";
import type { YearPart } from "../data/season";
import { useToday } from "../data/today";
import { currentGoal, goalPlan, footing, isRace, mondayOf, weekOf, type GoalPlan, type GoalWeek } from "../data/goal-plan";
import { forMeet, liftPlanNow, liftWeekOf, type LiftPlan } from "../data/block-plan";
import { buildWeek, latelyOf, sportsNow, type Session, type TrainingWeek } from "../data/training-week";
import { useRoutineList, type ListedRoutine } from "../routines/useRoutineList";

export interface PlannedSession extends Session {
  /** The user's own routine for it, instead of the suggestion. */
  own: ListedRoutine | null;
  done: boolean;
}
export interface MyWeek {
  profile: TrainingProfile;
  /** What is trained for, and how the way there looks. `week` is null before the plan starts. */
  goal: { plan: GoalPlan; week: GoalWeek | null } | null;
  /** The block of heavy sets, or the way to a meet. */
  lift: LiftPlan | null;
  /** What comes first right now. */
  main: Sport;
  leftOut: Sport[];
  part: YearPart | null;
  month: number;
  sessions: PlannedSession[];
  /** The first one not done this week. */
  next: PlannedSession | null;
  /** Where they usually train, and all their places. */
  place: Place;
  places: Place[];
  noBack: boolean;
  library: Exercise[];
  routines: ListedRoutine[];
}

/** This week's sessions, ticked off by what has been done since Monday. Null without a training profile. */
export function useMyWeek(userId: string): MyWeek | null | undefined {
  const profile = useTrainingProfile(userId);
  const today = useToday();
  const month = Number(today.slice(5, 7)) - 1;
  const places = usePlaces(userId);
  const routines = useRoutineList(userId);
  const data = useLiveQuery(async () => {
    const rows = await db.exercises.filter((e) => inLibrary(e, userId)).toArray();
    const since = weekStart(new Date(`${today}T12:00:00`)).getTime();
    const every = await workoutFacts(db, userId);
    const facts = every.filter((f) => Date.parse(f.workout.startedAt) >= since);
    return { every, all: rows, bySlug: new Map(rows.map((e) => [e.slug, e])), bests: await recentBests(db, userId, rows.map((e) => e.id)), facts };
  }, [userId, today]);
  if (profile === null) return null;
  if (!profile || !places || !routines || !data) return undefined;

  const place = placeOr(places, profile.placeId);
  const lift = liftPlanNow(profile, today);
  // One day to train for at a time.
  const goal = lift?.meet ? null : currentGoal(profile, today);
  const answers = lift?.meet && lift.week && liftWeekOf(lift.weeks, today) ? forMeet(profile) : profile;
  const plan = goal && goalPlan(goal, today, footing(data.every, goal.sport, mondayOf(today)));
  const goalWeek = plan && weekOf(plan, today);
  const week: TrainingWeek = buildWeek({ profile: answers, lift: lift?.week ? { week: lift.week, meet: lift.meet } : null, place, places, bySlug: data.bySlug, bests: data.bests, lately: latelyOf(data.every, mondayOf(today)), month, goal: goal && goalWeek && { goal, week: goalWeek } });
  const left = new Map<Sport, number>();
  const wasRace = (f: (typeof data.facts)[number]) => goal !== null && isRace(goal, f);
  const raced = goalWeek?.phase === "race" && (!!goal!.result || data.facts.some(wasRace));
  for (const s of data.facts.filter((f) => goalWeek?.phase !== "race" || !wasRace(f)).map(sportOf)) if (s) left.set(s, (left.get(s) ?? 0) + 1);
  const sessions = week.sessions.map((s): PlannedSession => {
    if (s.plan.kind === "meet") return { ...s, done: !!s.plan.meet.done, own: null };
    if (s.race) return { ...s, done: raced, own: null };
    const n = left.get(s.as ?? s.sport) ?? 0;
    left.set(s.as ?? s.sport, n - 1);
    return { ...s, done: n > 0, own: routines.own.find((r) => r.full.routine.id === profile.routines[s.key]) ?? null };
  });
  // What was planned before the day is no longer of use on it.
  const onTheDay = goalWeek?.phase === "race" && today >= goal!.date;
  const meetDay = lift?.week?.phase === "meet" && today >= lift.meet!.date;
  return { profile, lift, goal: plan && { plan, week: goalWeek ?? null }, main: sportsNow(answers, month, goal && goalWeek && { goal, week: goalWeek })[0]!, leftOut: goalWeek?.phase === "race" ? [] : week.leftOut, part: week.part, month, sessions, next: (meetDay ? sessions.find((s) => s.plan.kind === "meet" && !s.done) : onTheDay ? sessions.find((s) => s.race && !s.done) : sessions.find((s) => !s.done)) ?? null, place, places, noBack: week.noBack, library: data.all, routines: routines.own };
}
export const sessionTitle = (s: PlannedSession) => s.own?.full.routine.name ?? s.name;
