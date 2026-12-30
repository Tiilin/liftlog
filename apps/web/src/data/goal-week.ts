import type { GoalSport, Level, RaceGoal } from "@liftlog/shared";
import type { GoalWeek } from "./goal-plan";
import { DISTANCES } from "./goal-plan";

/** The sessions of a week on the way to a goal (issue #219). The long one follows `goalPlan()`. */
export interface GoalSession {
  name: string;
  about: string;
  minutes: number | null;
  steps: { amount: string; text: string }[];
  /** The day itself. */
  race?: true;
}

const NOUN: Record<GoalSport, string> = { running: "run", cycling: "ride", swimming: "swim", skiing: "ski" };
/** Minutes per kilometre at an easy pace. */
const EASY: Record<GoalSport, Record<Level, number>> = {
  running: { beginner: 7.2, intermediate: 6.2, advanced: 5.4 },
  cycling: { beginner: 3.2, intermediate: 2.7, advanced: 2.3 },
  swimming: { beginner: 30, intermediate: 24, advanced: 20 },
  skiing: { beginner: 6, intermediate: 4.6, advanced: 3.7 },
};
/** Long enough to need food on the way. */
const FUEL_MIN = 90;

const five = (n: number) => Math.max(10, Math.round(n / 5) * 5);
export const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${Math.round(m / 100) / 10} km`);
export const goalDistance = (g: Pick<RaceGoal, "sport" | "distanceM">) => DISTANCES[g.sport].find((d) => d.m === g.distanceM)?.label ?? km(g.distanceM);
export const goalName = (g: Pick<RaceGoal, "sport" | "distanceM" | "name">) => g.name.trim() || goalDistance(g);

/** "5:41 /km", "18.4 km/h" or "2:05 /100 m": what the time wanted comes to. */
export function goalPace(g: Pick<RaceGoal, "sport" | "distanceM" | "targetSeconds">): string | null {
  if (!g.targetSeconds) return null;
  if (g.sport === "cycling" || g.sport === "skiing") return `${(g.distanceM / 1000 / (g.targetSeconds / 3600)).toFixed(1)} km/h`;
  const per = g.sport === "swimming" ? 100 : 1000;
  const s = Math.round((g.targetSeconds * per) / g.distanceM);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} /${per === 100 ? "100 m" : "km"}`;
}

/** `n` sessions, the long one last. */
export function goalSessions(goal: RaceGoal, week: GoalWeek, level: Level, n: number): GoalSession[] {
  const { sport } = goal;
  const noun = NOUN[sport];
  const l = level === "beginner" ? 0 : level === "intermediate" ? 1 : 2;
  const pace = goalPace(goal);
  /** Less, but as fast as before: that is what works in the last weeks. */
  const easing = week.phase === "ease";
  const few = (n: number) => (easing ? Math.ceil(n / 2) : n);
  const light = week.easy || week.phase === "ease" || week.phase === "race" || week.phase === "after";
  const talk = "Easy enough to talk in whole sentences";

  const slower = sport === "cycling" ? 1.6 : sport === "skiing" ? 1.25 : 1;
  const longMin = five((week.longM / 1000) * EASY[sport][level]);
  const easy = (share = 1): GoalSession => {
    // They grow with the long one: the distance of the whole week matters as much as the longest.
    const m = five(Math.min(75 * slower, Math.max([25, 35, 45][l]! * share * slower, week.phase === "race" ? 0 : longMin * 0.4)));
    return { name: `Easy ${noun}`, about: "Builds your base without wearing you out", minutes: m, steps: [{ amount: `${m} min`, text: talk }] };
  };
  const around = (name: string, about: string, amount: string, text: string, minutes: number): GoalSession => ({
    name, about, minutes: five(15 + minutes), steps: [{ amount: "10 min", text: "Warm up, easy" }, { amount, text }, { amount: "5 min", text: "Cool down, easy" }],
  });
  const quality = (): GoalSession => {
    if (light && !easing) return around("Short and brisk", "Keeps the speed without tiring you", "4 ×", "1 min brisk, then 2 min easy", 12);
    if (week.phase === "close" || easing) {
      const [times, min] = ([[3, 6], [3, 10], [4, 10]] as const)[l]!;
      return around("Race pace", "Get to know the pace of the day", `${few(times)} × ${min} min`, `${pace ? `At ${pace}` : "As fast as you want to go on the day"}, then 2 min easy`, few(times) * (min + 2));
    }
    if (goal.targetSeconds) {
      const [times, fast, rest] = ([[6, 1, 2], [8, 2, 2], [5, 4, 2]] as const)[l]!;
      return around("Intervals", "Short and fast, with easy minutes in between", `${times} ×`, `${fast} min fast, then ${rest} min easy`, times * (fast + rest));
    }
    const m = [15, 20, 30][l]!;
    return around(`Steady ${noun}`, "A pace you could hold for about an hour", `${m} min`, "Steady, a few words at a time", m);
  };
  const long = (): GoalSession => {
    const m = longMin;
    const steps = [{ amount: km(week.longM), text: `${talk}, all the way` }];
    if (sport === "running" && level === "beginner") steps.push({ amount: "Now and then", text: "Walk a minute if you need to, it counts just as much" });
    if (m >= FUEL_MIN && sport !== "swimming") steps.push({ amount: "On the way", text: week.phase === "close" ? "Eat and drink what you plan to have on the day" : "Bring something to eat and drink" });
    return { name: `Long ${noun}`, about: `${km(week.longM)}. ${light ? "Shorter than usual, to get your strength back" : "The most important one of the week"}`, minutes: m, steps };
  };

  if (week.phase === "after") return Array.from({ length: n }, () => ({ ...easy(0.7), about: "Only if it feels good. Rest is just as right" }));
  if (week.phase === "race") {
    const wake = around("Wake-up session", "Short, a day or two before", "4 ×", `30 s at ${pace ? "race pace" : "a brisk pace"}, then 2 min easy`, 10);
    const race: GoalSession = {
      name: goalName(goal), about: pace ? `Your day. ${pace} gets you there in time` : "Your day. Getting to the finish is the goal", minutes: null, race: true,
      steps: [
        { amount: "First third", text: "Slower than you feel like. Everyone starts too fast" },
        { amount: "Middle", text: `Find your rhythm${sport === "swimming" ? "" : ", eat and drink before you need to"}` },
        { amount: "The end", text: "Give what is left, and enjoy the finish" },
      ],
    };
    return [...Array.from({ length: Math.max(0, n - 2) }, () => easy(0.6)), ...(n > 1 ? [wake] : []), race];
  }
  if (n <= 1) return [long()];
  // Whoever starts from a little has nothing longer than the long one, and nothing hard yet.
  const within = (s: GoalSession): GoalSession => (s.minutes! <= longMin ? s : { ...easy(), minutes: longMin, steps: [{ amount: `${longMin} min`, text: talk }] });
  if (n === 2) return [within(week.easy ? easy(0.8) : quality()), long()];
  return [within(quality()), ...Array.from({ length: n - 2 }, () => within(easy(easing ? 0.5 : light ? 0.8 : 1))), long()];
}
