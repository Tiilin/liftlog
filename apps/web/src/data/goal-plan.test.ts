import { GEAR, LEVELS, type Exercise, type GoalSport, type RaceGoal, type TrainingProfile } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { addDays, askAbout, currentGoal, DISTANCES, goalPlan, kinder, mondayOf, startFrom, weekOf } from "./goal-plan";
import { goalPace, goalSessions } from "./goal-week";
import { NO_EQUIPMENT } from "./places";
import { buildWeek, sportsNow } from "./training-week";

const TODAY = "2026-12-30";
const goal = (sport: GoalSport, distanceM: number, date: string, over: Partial<RaceGoal> = {}): RaceGoal => ({ id: "00000000-0000-4000-8000-000000000001", sport, distanceM, name: "", date, targetSeconds: null, createdOn: TODAY, startM: 8000, ...over });
const half = goal("running", 21098, "2027-05-22");

describe("goalPlan", () => {
  it("builds up to a half marathon and ends on the day", () => {
    const p = goalPlan(half, TODAY);
    expect(p.enough).toBe(true);
    expect(p.peakM).toBe(18000);
    expect(p.weeks.map((w) => w.phase).filter((x, i, a) => x !== a[i - 1])).toEqual(["build", "close", "ease", "race", "after"]);
    expect(weekOf(p, "2027-05-22")).toMatchObject({ phase: "race", longM: 21098 });
  });
  it("knows when there is nothing to build up", () => {
    expect(goalPlan(half, TODAY).steady).toBe(false);
    expect(goalPlan({ ...half, startM: 24000 }, TODAY).steady).toBe(true);
  });
  it("has nothing longer in a week than the long session for someone who starts from a little", () => {
    const p = goalPlan({ ...half, startM: 3000 }, TODAY);
    for (const w of p.weeks.filter((x) => x.phase === "build" || x.phase === "close")) {
      const all = goalSessions(half, w, "beginner", 3).map((x) => x.minutes!);
      expect(Math.max(...all)).toBe(all.at(-1));
    }
  });
  it("cuts the training about in half before the day, with the fast parts left", () => {
    for (const [m, startM] of [[21098, 12000], [42195, 20000]] as const) for (const level of LEVELS) for (const n of [3, 4, 5]) {
      const g = goal("running", m, "2027-08-21", { startM, targetSeconds: 7200 });
      const minutes = (w: ReturnType<typeof goalPlan>["weeks"][number]) => goalSessions(g, w, level, n).reduce((x, s) => x + s.minutes!, 0);
      const p = goalPlan(g, TODAY);
      const top = Math.max(...p.weeks.filter((w) => w.phase === "close").map(minutes));
      const last = minutes(p.weeks.filter((w) => w.phase === "ease").at(-1)!);
      expect(last / top).toBeGreaterThan(0.38);
      expect(last / top).toBeLessThan(0.62);
      expect(goalSessions(g, p.weeks.find((w) => w.phase === "ease")!, level, n)[0]!.name).toBe("Race pace");
    }
  });
  it("counts what was told as the start for a month", () => {
    const g = { ...half, startM: 12000 };
    expect(weekOf(goalPlan(g, "2027-01-12", 0), "2027-01-12")!.longM).toBeGreaterThan(11000);
    expect(weekOf(goalPlan(g, "2027-02-16", 0), "2027-02-16")!.longM).toBeLessThan(4000);
  });
  it("never lets a run grow more than 10 % past the longest before it", () => {
    for (const d of DISTANCES.running) for (let w = 2; w < 40; w++) {
      const startM = startFrom("running", 0);
      const p = goalPlan(goal("running", d.m, addDays(TODAY, w * 7), { startM }), TODAY);
      let best = startM;
      for (const x of p.weeks.filter((x) => x.phase === "build" || x.phase === "close")) {
        // Shown in steps of 500 m.
        expect(x.longM).toBeLessThanOrEqual(best * 1.1 + 500);
        best = Math.max(best, x.longM);
      }
    }
  });
  it("makes a plan for every distance, sport and date, race week and all", () => {
    for (const sport of Object.keys(DISTANCES) as GoalSport[]) for (const d of DISTANCES[sport]) for (let days = 0; days < 420; days += 5) {
      const g = goal(sport, d.m, addDays(TODAY, days), { startM: startFrom(sport, 0) });
      const p = goalPlan(g, TODAY);
      expect(p.weeks.filter((w) => w.phase === "race")).toHaveLength(1);
      expect(p.weeks.every((w) => w.longM > 0 && Number.isFinite(w.longM))).toBe(true);
      expect(weekOf(p, g.date)?.phase).toBe("race");
    }
  });
  it("says when a day is too close, and what would work", () => {
    const vasa = goal("skiing", 90000, "2027-03-07", { startM: startFrom("skiing", 0) });
    expect(goalPlan(vasa, TODAY).enough).toBe(false);
    const k = kinder(vasa, TODAY);
    expect(k.later! > vasa.date).toBe(true);
    expect(goalPlan({ ...vasa, date: k.later! }, TODAY).enough).toBe(true);
    expect(k.shorter === null || k.shorter.m < 90000).toBe(true);
  });
  it("waits with a day far away", () => {
    const p = goalPlan(goal("running", 10000, "2027-12-05"), TODAY);
    expect(p.startsOn > TODAY).toBe(true);
    expect(weekOf(p, TODAY)).toBeNull();
  });
  it("starts again from where you are after missed weeks", () => {
    const later = "2027-03-10";
    const kept = weekOf(goalPlan(half, later, 12500), later)!;
    const missed = weekOf(goalPlan(half, later, 5000), later)!;
    expect(missed.longM).toBeLessThanOrEqual(5500);
    expect(kept.longM).toBeGreaterThan(missed.longM);
  });
});

describe("the week on the way to a goal", () => {
  const e = { get: (slug: string) => ({ id: slug, slug, name: slug, equipment: null, primaryMuscles: [], trackingType: "weight_reps" }) as unknown as Exercise, has: () => true } as unknown as ReadonlyMap<string, Exercise>;
  const profile: TrainingProfile = { sports: ["strength", "running", "skiing"], focus: "general", aim: "further", yogaAim: null, levels: { running: "intermediate" }, season: null, days: 5, routines: {}, goals: [half] };
  const at = (day: string, days = 5) => {
    const p = goalPlan(half, day, 18000);
    return buildWeek({ profile: { ...profile, days }, place: { ...NO_EQUIPMENT, id: "p", gear: [...GEAR], platesKg: [20] }, bySlug: e, bests: new Map(), month: 3, goal: { goal: half, week: weekOf(p, day)! } }).sessions;
  };
  it("puts the goal's sport first and the long one last", () => {
    for (const days of [2, 3, 4, 5, 6]) {
      const s = at("2027-04-14", days);
      expect(s).toHaveLength(days);
      expect(s.at(-1)!.name).toBe("Long run");
      expect(new Set(s.map((x) => x.key)).size).toBe(days);
    }
    expect(at("2027-04-14").some((s) => s.sport === "strength")).toBe(true);
  });
  it("has the day itself on its weekday, with little before it", () => {
    const s = at("2027-05-18");
    expect(s.map((x) => [x.weekday, !!x.race])).toEqual([[0, false], [2, false], [4, false], [5, true]]);
  });
  it("uses the month's sport when nothing is trained for", () => {
    const mainByMonth = Array.from({ length: 12 }, (_, m) => (m < 3 ? "skiing" as const : "running" as const));
    expect(sportsNow({ ...profile, mainByMonth }, 1)[0]).toBe("skiing");
    expect(sportsNow({ ...profile, mainByMonth }, 6)[0]).toBe("running");
  });
  it("knows which goal it is about, before and after", () => {
    expect(currentGoal(profile, TODAY)?.id).toBe(half.id);
    expect(askAbout(profile, "2027-05-23")?.id).toBe(half.id);
    expect(currentGoal({ goals: [{ ...half, result: { seconds: 7000 } }] }, "2027-05-26")?.id).toBe(half.id);
    expect(currentGoal({ goals: [{ ...half, result: { seconds: 7000 } }] }, "2027-06-02")).toBeNull();
    expect(mondayOf("2027-05-22")).toBe("2027-05-17");
    expect(goalPace({ ...half, targetSeconds: 7200 })).toBe("5:41 /km");
  });
});
