import { z } from "zod";
import type { Exercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { ACTIVITIES, type Activity } from "./activities";
import { db as appDb, type LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";
import type { WorkoutFacts } from "./profile-stats";
import type { ProgramGoal } from "./programs";
import { partOf, SKI_SEASON, type Season } from "./season";
import { wodLevel } from "./wod-levels";

/**
 * What the user trains and how: a few answers that decide what the app suggests and what it shows
 * first. It never hides anything, and every question can be answered again.
 */

export const SPORTS = ["strength", "crossfit", "calisthenics", "yoga", "running", "cycling", "swimming", "skiing"] as const;
export type Sport = (typeof SPORTS)[number];
export const FOCUSES = ["general", "muscle", "powerlifting", "olympic"] as const;
export type Focus = (typeof FOCUSES)[number];
export const AIMS = ["start", "further", "faster"] as const;
export type Aim = (typeof AIMS)[number];
export const YOGA_AIMS = ["mobility", "strength", "calm"] as const;
export type YogaAim = (typeof YOGA_AIMS)[number];
export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];

const profileSchema = z.object({
  /** The main one first. */
  sports: z.array(z.enum(SPORTS)).min(1),
  focus: z.enum(FOCUSES).nullable(),
  aim: z.enum(AIMS).nullable(),
  yogaAim: z.enum(YOGA_AIMS).nullable(),
  levels: z.partialRecord(z.enum(SPORTS), z.enum(LEVELS)),
  /** The first and last month on snow, for skiers. */
  season: z.object({ from: z.number().int().min(0).max(11), to: z.number().int().min(0).max(11) }).nullable().default(null),
  days: z.number().int().min(2).max(6),
  /** The user's own routine for a session of the week, by the session's key. */
  routines: z.record(z.string(), z.string()),
});
export type TrainingProfile = z.infer<typeof profileSchema>;

const stored = localSetting<TrainingProfile, null>("training.profile", null, json(profileSchema));
const hidden = localSetting<string, null>("training.offerHidden", null, { encode: String, decode: (raw) => raw });

/** Undefined while loading, null when the questions haven't been answered. */
export const useTrainingProfile = (): TrainingProfile | null | undefined => useLiveQuery(() => stored.get(appDb), []);
export const useOfferHidden = (): boolean | undefined => useLiveQuery(async () => (await hidden.get(appDb)) !== null, []);
export const hideOffer = () => hidden.set("1");

export async function saveTrainingProfile(profile: TrainingProfile, db: LiftlogDB = appDb): Promise<void> {
  await stored.set(profile, db);
  // The WODs already have levels of their own, so they start at the right one.
  const level = profile.levels.crossfit;
  if (profile.sports.includes("crossfit") && level) await wodLevel.set(level === "advanced" ? "rx" : level, db);
}
export const clearTrainingProfile = async (db: LiftlogDB = appDb) => {
  await stored.clear(db);
  await hidden.clear(db);
};

const ENDURANCE = ["running", "cycling", "swimming", "skiing"] as const;
export type EnduranceSport = (typeof ENDURANCE)[number];
export const isEndurance = (s: Sport): s is EnduranceSport => (ENDURANCE as readonly Sport[]).includes(s);

/** The activities that count as a sport, the usual one first. */
const SPORT_ACTIVITIES: Record<EnduranceSport, Activity["slug"][]> = {
  running: ["Running_Outdoor", "Trail_Running_Walking"],
  cycling: ["Bicycling", "Mountain_Biking"],
  swimming: ["Swimming_Pool", "Swimming_Open_Water"],
  skiing: ["Cross_Country_Skiing", "Roller_Skiing", "SkiErg"],
};
export const activitiesOf = (sport: EnduranceSport): Activity[] => SPORT_ACTIVITIES[sport].map((slug) => ACTIVITIES.find((a) => a.slug === slug)!);
export const seasonOf = (p: Pick<TrainingProfile, "season">): Season => p.season ?? SKI_SEASON;
export const mainActivity = (p: TrainingProfile | null | undefined, month?: number): Activity | null => {
  const main = p?.sports[0];
  if (!main || !isEndurance(main)) return null;
  // Roller skis for as long as there is no snow.
  const offSnow = main === "skiing" && month !== undefined && partOf(seasonOf(p), month) !== "season";
  return activitiesOf(main)[offSnow ? 1 : 0]!;
};

/** The sport a finished workout counts as; null for a walk, which isn't one of them. */
export function sportOf(f: Pick<WorkoutFacts, "workout" | "logged" | "exerciseSets">): Sport | null {
  if (f.workout.wod) return "crossfit";
  const slug = f.logged?.activity.slug;
  if (slug) return ENDURANCE.find((s) => SPORT_ACTIVITIES[s].includes(slug)) ?? null;
  const total = f.exerciseSets.reduce((n, e) => n + e.sets, 0);
  const share = (is: (e: Exercise) => boolean | undefined) => f.exerciseSets.filter((e) => is(e.exercise)).reduce((n, e) => n + e.sets, 0) / (total || 1);
  if (share((e) => e.category === "yoga") > 0.5) return "yoga";
  if (share((e) => e.calisthenics) > 0.5) return "calisthenics";
  return "strength";
}

const GOAL_OF: Record<Focus, ProgramGoal> = { general: "fitness", muscle: "muscle", powerlifting: "strength", olympic: "strength" };
export const goalOf = (focus: Focus | null): ProgramGoal => GOAL_OF[focus ?? "general"];

/** The library chips that fit the profile, in its order. */
export const chipsFor = (p: TrainingProfile | null | undefined): string[] => [...new Set((p?.sports ?? []).map((s) => (isEndurance(s) ? "cardio" : s)))];
