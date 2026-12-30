import { AIMS, FOCUSES, GEAR, LEVELS, SPORTS, YOGA_AIMS, type Exercise, type Gear, type Sport, type TrainingProfile } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { NO_EQUIPMENT, type Place } from "./places";
import { buildWeek, dayChoices, sessionLine, shareDays } from "./training-week";

/** A library that has everything: what is tested is the week, not the list of exercises. */
const made = new Map<string, Exercise>();
const everything = {
  has: () => true,
  get: (slug: string) => {
    if (!made.has(slug)) made.set(slug, { id: slug, slug, name: slug, equipment: null, primaryMuscles: [], trackingType: "weight_reps" } as unknown as Exercise);
    return made.get(slug);
  },
} as unknown as ReadonlyMap<string, Exercise>;
const at = (gear: readonly Gear[]): Place => ({ ...NO_EQUIPMENT, id: "p", gear: [...gear], platesKg: [25, 20, 15, 10, 5, 2.5, 1.25] });
const gym = at(GEAR);
const profile = (sports: Sport[], over: Partial<TrainingProfile> = {}): TrainingProfile => ({
  sports, focus: "general", aim: "further", yogaAim: "mobility", levels: Object.fromEntries(sports.map((s) => [s, "intermediate"])), season: null, days: 4, routines: {}, ...over,
});
const week = (p: TrainingProfile, month = 0, place = gym) => buildWeek({ profile: p, place, bySlug: everything, bests: new Map(), month });
const names = (p: TrainingProfile, month?: number, place?: Place) => week(p, month, place).sessions.map((s) => s.name);

describe("buildWeek", () => {
  it("fills every week it is asked for, at the gym and with nothing at home", () => {
    const picks = SPORTS.flatMap((a, i) => [[a], ...SPORTS.slice(i + 1).flatMap((b) => [[a, b], [b, a]])]) as Sport[][];
    picks.push([...SPORTS], ["skiing", "strength", "running"], ["strength", "yoga", "running", "crossfit"]);
    const months = (sports: Sport[]) => (sports.includes("skiing") ? [0, 3, 6, 9] : [0]);
    let n = 0;
    for (const sports of picks) for (const days of dayChoices(sports)) for (const [i, level] of LEVELS.entries()) for (const focus of sports.includes("strength") ? FOCUSES : [null]) for (const place of [gym, NO_EQUIPMENT]) for (const month of months(sports)) {
      const p = profile(sports, { days, focus, aim: AIMS[i]!, yogaAim: YOGA_AIMS[i]!, levels: Object.fromEntries(sports.map((s) => [s, level])) });
      const { sessions, part } = week(p, month, place);
      const where = `${sports} ${days} ${level} ${focus} ${place.id} ${month}`;
      const total = part === "recovery" && sports[0] === "skiing" ? Math.max(2, days - 1) : days;
      if (sessions.length !== total) throw new Error(`${where}: ${sessions.length} sessions`);
      if (new Set(sessions.map((s) => s.key)).size !== total || new Set(sessions.map((s) => s.weekday)).size !== total) throw new Error(`${where}: a key or a day twice`);
      for (const s of sessions) {
        const { plan } = s;
        if (!s.name || !sessionLine(s)) throw new Error(`${where}: nothing to say about ${s.key}`);
        if (plan.kind === "activity" && (!plan.activity || !plan.steps.length || !s.minutes)) throw new Error(`${where}: ${s.name} is empty`);
        if (plan.kind !== "routine") continue;
        const ids = plan.entries.map((e) => e.exercise.id);
        if (ids.length < 3 || new Set(ids).size !== ids.length || plan.entries.some((e) => !e.list.length)) throw new Error(`${where} ${s.name}: ${ids}`);
      }
      n++;
    }
    expect(n).toBeGreaterThan(2000);
  });

  it("does a day somewhere else, with a swap that only counts there", () => {
    for (const focus of ["general", "powerlifting"] as const) {
      const home = { ...at(["dumbbells"]), id: "home" };
      const make = (over: Partial<TrainingProfile>) => buildWeek({ profile: profile(["strength"], { focus, ...over }), place: gym, places: [gym, home], bySlug: everything, bests: new Map(), month: 0 }).sessions;
      const plan = (s: ReturnType<typeof make>[number]) => (s.plan.kind === "routine" ? s.plan : null)!;
      const [first] = make({});
      const row = plan(first!).entries[0]!.swap!;
      const swaps = { [row.key]: "Something_Else" };
      expect(plan(make({ swaps })[0]!).entries.map((e) => e.exercise.slug)).toEqual(["Something_Else", ...plan(first!).entries.slice(1).map((e) => e.exercise.slug)]);
      const moved = make({ swaps, elsewhere: { [first!.key]: "home" } });
      expect(moved.map((s) => plan(s).place.id)).toEqual(["home", "p", "p", "p"]);
      expect(plan(moved[0]!).entries.length).toBeGreaterThan(2);
      expect(plan(moved[0]!).entries.map((e) => e.exercise.slug)).not.toContain("Something_Else");
      // A place that is gone falls back to the usual one.
      expect(plan(make({ elsewhere: { [first!.key]: "none-such" } })[0]!).place.id).toBe("p");
    }
  });

  it("gives the main sport the most days and says what didn't fit", () => {
    expect([...shareDays(["running", "strength"], 5)]).toEqual([["running", 3], ["strength", 2]]);
    expect([...shareDays(["strength"], 5)]).toEqual([["strength", 5]]);
    const w = week(profile(["yoga", "running", "strength"], { days: 2 }));
    expect(w.sessions.map((s) => s.sport)).toEqual(["yoga", "running"]);
    expect(w.leftOut).toEqual(["strength"]);
  });

  it("follows the ski season through the year", () => {
    const skier = profile(["skiing"], { days: 5, aim: "faster" });
    const slugs = (month: number) => week(skier, month).sessions.map((s) => (s.plan.kind === "activity" ? s.plan.activity.slug : s.plan.kind));
    expect(new Set(slugs(0))).toEqual(new Set(["Cross_Country_Skiing", "routine"]));
    expect(week(skier, 3)).toMatchObject({ part: "recovery" });
    expect(slugs(3)).toHaveLength(4);
    expect(week(skier, 6)).toMatchObject({ part: "base" });
    expect(slugs(6)).toContain("Roller_Skiing");
    expect(slugs(6)).toContain("Running_Outdoor");
    expect(slugs(6)).not.toContain("Cross_Country_Skiing");
    expect(slugs(9)).toContain("SkiErg");
    // The other hemisphere, or a glacier.
    expect(week({ ...skier, season: { from: 5, to: 8 } }, 6).part).toBe("season");
    expect(week(profile(["running"]), 6).part).toBeNull();
  });

  it("lets the long session grow from what was done, and never by more than 10 %", () => {
    const long = (sport: Sport, aim: "further" | "faster", lately?: { minutes: number; meters: number }) =>
      buildWeek({ profile: profile([sport], { aim, days: 3 }), place: gym, bySlug: everything, bests: new Map(), month: 0, lately: lately && new Map([[sport, lately]]) }).sessions;
    const last = (...of: Parameters<typeof long>) => long(...of).at(-1)!.minutes!;
    expect(last("running", "further")).toBe(60);
    // Far less than the level says.
    expect(last("running", "faster", { minutes: 30, meters: 5000 })).toBe(33);
    expect(Math.max(...long("running", "further", { minutes: 20, meters: 3000 }).filter((s) => s.name.startsWith("Easy") || s.name.startsWith("Long")).map((s) => s.minutes!))).toBe(22);
    expect(last("running", "faster", { minutes: 120, meters: 20000 })).toBe(60);
    for (const sport of ["running", "cycling", "skiing"] as const) {
      let m = 25;
      for (let i = 0; i < 40; i++) {
        const next = last(sport, "further", { minutes: m, meters: m * 170 });
        expect(next).toBeLessThanOrEqual(m * 1.1);
        expect(next).toBeGreaterThanOrEqual(Math.min(m, 150));
        m = next;
      }
      expect(m).toBeGreaterThanOrEqual(140);
    }
    const swum = (meters: number) => {
      const s = long("swimming", "further", { minutes: 30, meters }).at(-1)!.plan;
      const [times, piece] = (s.kind === "activity" ? s.steps[1]!.amount : "").split(" × ").map((x) => parseInt(x));
      return times! * piece! + 150;
    };
    for (let m = 700, i = 0; i < 40; i++) {
      const next = swum(m);
      expect(next).toBeLessThanOrEqual(m * 1.1);
      if (m < 3500) expect(next).toBeGreaterThan(m);
      m = next;
    }
  });

  it("plans ten sets a week or more for the big muscles when the goal is muscle", () => {
    for (const days of [2, 3, 4, 5]) {
      const per = new Map<string, number>();
      const of = { squat: ["Barbell_Squat", "Leg_Press", "Dumbbell_Lunges", "Split_Squat_with_Dumbbells"], chest: ["Barbell_Bench_Press_-_Medium_Grip", "Incline_Dumbbell_Press", "Dumbbell_Bench_Press"], back: ["Bent_Over_Barbell_Row", "Seated_Cable_Rows", "Wide-Grip_Lat_Pulldown", "Pullups"], hams: ["Romanian_Deadlift", "Barbell_Deadlift", "Lying_Leg_Curls", "Seated_Leg_Curl"] };
      for (const s of week(profile(["strength"], { focus: "muscle", days })).sessions) if (s.plan.kind === "routine") for (const e of s.plan.entries) {
        expect(e.list.length).toBeLessThanOrEqual(5);
        for (const [name, slugs] of Object.entries(of)) if (slugs.includes(e.exercise.slug)) per.set(name, (per.get(name) ?? 0) + e.list.length);
      }
      expect([days, ...Object.keys(of).filter((k) => (per.get(k) ?? 0) < 10)]).toEqual([days]);
    }
  });

  it("only lifts for skiing when there are no strength days already", () => {
    const strong = week(profile(["skiing", "strength"], { days: 5 }), 6).sessions.filter((s) => s.sport === "skiing");
    expect(strong.map((s) => s.plan.kind)).not.toContain("routine");
    expect(names(profile(["skiing"], { days: 5 }), 6)).toContain("Ski strength");
  });

  it("plans the competition lifts where there is a rack, else what can be done", () => {
    const lifter = profile(["strength"], { focus: "powerlifting", days: 3 });
    expect(names(lifter)).toEqual(["Squat day", "Bench day", "Deadlift day"]);
    // The bench on more than one day, however short the week.
    for (const days of [2, 3, 4, 5]) expect(week(profile(["strength"], { focus: "powerlifting", days })).sessions.filter((s) => s.plan.kind === "routine" && s.plan.entries.some((e) => e.exercise.slug.startsWith("Barbell_Bench_Press"))).length).toBeGreaterThan(1);
    expect(names(lifter, 0, NO_EQUIPMENT)).not.toContain("Squat day");
  });
});
