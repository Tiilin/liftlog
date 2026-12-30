import type { ReactNode } from "react";
import type { Aim, Focus, Level, Sport, TrainingProfile, YogaAim } from "@liftlog/shared";
import type { Season, YearPart } from "../data/season";
import { BikeIcon, DumbbellIcon, FlameIcon, PullUpIcon, RunIcon, SnowflakeIcon, SwimIcon, YogaIcon } from "../icons";

export const SPORT_TEXT: Record<Sport, { label: string; about: string; icon: ReactNode }> = {
  strength: { label: "Strength", about: "Barbells, dumbbells and machines", icon: <DumbbellIcon /> },
  crossfit: { label: "Functional fitness", about: "WODs against the clock", icon: <FlameIcon /> },
  calisthenics: { label: "Calisthenics", about: "Your own body as the weight", icon: <PullUpIcon /> },
  yoga: { label: "Yoga", about: "Poses held for time", icon: <YogaIcon /> },
  running: { label: "Running", about: "Road, trail or treadmill", icon: <RunIcon /> },
  cycling: { label: "Cycling", about: "Road or mountain bike", icon: <BikeIcon /> },
  swimming: { label: "Swimming", about: "Pool or open water", icon: <SwimIcon /> },
  skiing: { label: "Cross-country skiing", about: "Snow in winter, roller skis in summer", icon: <SnowflakeIcon /> },
};
export const FOCUS_TEXT: Record<Focus, { label: string; about: string }> = {
  general: { label: "All-round strength", about: "Strong and fit, the whole body" },
  stronger: { label: "Get stronger", about: "Heavier weights, fewer reps, longer rest" },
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
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
export const PART_TEXT: Record<YearPart, { label: string; about: string; bar: string }> = {
  season: { label: "Ski season", about: "Skiing on snow, and a little strength to keep what you have built.", bar: "bg-accent" },
  recovery: { label: "Recovery", about: "A calm month with short, easy sessions.", bar: "bg-good" },
  base: { label: "Base training", about: "Easy roller skiing, running and the most strength of the year.", bar: "bg-fg/25" },
  pre: { label: "Pre-season", about: "Roller skis and SkiErg, closer and closer to real skiing.", bar: "bg-accent/45" },
};
export const seasonText = (s: Season) => (s.from === s.to ? MONTH_NAMES[s.from]! : `${MONTH_NAMES[s.from]} to ${MONTH_NAMES[s.to]}`);

export const LEVEL_TEXT: Record<Level, string> = { beginner: "Beginner", intermediate: "Some", advanced: "A lot" };

export const sportName = (p: TrainingProfile, s: Sport) => (s !== "strength" || !p.focus ? SPORT_TEXT[s].label : p.focus === "general" || p.focus === "stronger" ? "Strength" : p.focus === "muscle" ? "Muscle building" : FOCUS_TEXT[p.focus].label);

/** "Powerlifting, running and yoga" */
export function profileTitle(p: TrainingProfile): string {
  const names = p.sports.map((s, i) => (i ? sportName(p, s).toLowerCase() : sportName(p, s)));
  return names.length < 2 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const SHORT = (m: number) => MONTH_NAMES[m]!.slice(0, 3);
/** "Cross-country skiing Dec–Mar, Cycling Apr–Nov" */
export function yearText(months: readonly Sport[]): string {
  const start = months.findIndex((s, m) => s !== months[(m + 11) % 12]);
  if (start < 0) return `${SPORT_TEXT[months[0]!].label} all year`;
  const runs: { sport: Sport; from: number; to: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const m = (start + i) % 12;
    const last = runs.at(-1);
    if (last && last.sport === months[m]) last.to = m;
    else runs.push({ sport: months[m]!, from: m, to: m });
  }
  return runs.map((r) => `${SPORT_TEXT[r.sport].label} ${SHORT(r.from)}${r.from === r.to ? "" : `–${SHORT(r.to)}`}`).join(", ");
}
