import type { ReactNode } from "react";
import type { Aim, Focus, Level, Sport, TrainingProfile, YogaAim } from "../data/training-profile";
import { BikeIcon, DumbbellIcon, FlameIcon, PullUpIcon, RunIcon, SnowflakeIcon, SwimIcon, YogaIcon } from "../icons";

export const SPORT_TEXT: Record<Sport, { label: string; about: string; icon: ReactNode }> = {
  strength: { label: "Strength", about: "Barbells, dumbbells and machines", icon: <DumbbellIcon /> },
  crossfit: { label: "CrossFit", about: "WODs against the clock", icon: <FlameIcon /> },
  calisthenics: { label: "Calisthenics", about: "Your own body as the weight", icon: <PullUpIcon /> },
  yoga: { label: "Yoga", about: "Poses held for time", icon: <YogaIcon /> },
  running: { label: "Running", about: "Road, trail or treadmill", icon: <RunIcon /> },
  cycling: { label: "Cycling", about: "Road or mountain bike", icon: <BikeIcon /> },
  swimming: { label: "Swimming", about: "Pool or open water", icon: <SwimIcon /> },
  skiing: { label: "Cross-country skiing", about: "On snow or roller skis", icon: <SnowflakeIcon /> },
};
export const FOCUS_TEXT: Record<Focus, { label: string; about: string }> = {
  general: { label: "All-round strength", about: "Strong and fit, the whole body" },
  muscle: { label: "Build muscle", about: "Bodybuilding: more sets, medium weights" },
  powerlifting: { label: "Powerlifting", about: "Squat, bench press and deadlift" },
  olympic: { label: "Olympic weightlifting", about: "Snatch, and clean and jerk" },
};
export const AIM_TEXT: Record<Aim, { label: string; about: string }> = {
  start: { label: "Get into the habit", about: "Easy sessions you can keep up" },
  further: { label: "Go further", about: "Build up to longer distances" },
  faster: { label: "Get faster", about: "Intervals and a better pace" },
};
export const YOGA_TEXT: Record<YogaAim, { label: string; about: string }> = {
  mobility: { label: "Get more mobile", about: "Hips, hamstrings, back and shoulders" },
  strength: { label: "Get stronger", about: "Standing poses, balance and core" },
  calm: { label: "Unwind", about: "Slow and gentle" },
};
export const LEVEL_TEXT: Record<Level, string> = { beginner: "Beginner", intermediate: "Some", advanced: "A lot" };

export const sportName = (p: TrainingProfile, s: Sport) => (s !== "strength" || !p.focus ? SPORT_TEXT[s].label : p.focus === "general" ? "Strength" : p.focus === "muscle" ? "Muscle building" : FOCUS_TEXT[p.focus].label);

/** "Powerlifting, running and yoga" */
export function profileTitle(p: TrainingProfile): string {
  const names = p.sports.map((s, i) => (i && s !== "crossfit" ? sportName(p, s).toLowerCase() : sportName(p, s)));
  return names.length < 2 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
