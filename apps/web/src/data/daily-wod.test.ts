import { dayStreak } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { dailyById, dailyWod, isDaily } from "./daily-wod";
import { KNOWN_WODS } from "./wods";

const days = Array.from({ length: 1000 }, (_, i) => new Date(Date.UTC(2026, 11, 27 + i)).toISOString().slice(0, 10));
const daily = days.map((d) => dailyWod(d));

describe("the daily WOD", () => {
  it("stays the same all day and can be found again by its id", () => {
    for (const w of daily.filter((x) => isDaily(x.id))) expect(dailyById(w.id)).toEqual(w);
    expect(dailyWod("2026-12-28")).toEqual(dailyWod("2026-12-28"));
    expect(dailyById("daily-nonsense")).toBeUndefined();
  });

  it("is new every day, and goes through all the well-known ones", () => {
    daily.slice(1).forEach((w, i) => expect([w.name, w.moves]).not.toEqual([daily[i]!.name, daily[i]!.moves]));
    expect(new Set(daily.slice(0, 39).filter((w) => !isDaily(w.id)).map((w) => w.id)).size).toBe(KNOWN_WODS.length);
  });

  it("makes sensible ones: different moves, at most one with weights, EMOM turns that add up", () => {
    for (const w of daily.filter((x) => isDaily(x.id))) {
      expect(new Set(w.moves.map((m) => m.slug)).size).toBe(w.moves.length);
      expect(w.moves.filter((m) => m.kg !== null).length).toBeLessThanOrEqual(1);
      if (w.format === "emom") expect(w.minutes! % w.moves.length).toBe(0);
    }
  });

  it("gives something else for Another one", () => {
    for (const d of days.slice(0, 60)) expect(new Set([0, 1, 2, 3, 4, 5].map((n) => dailyWod(d, n).name)).size).toBe(6);
  });
});

describe("dayStreak", () => {
  it("counts WODs in a row, leaves today open, and forgives one rest day a week", () => {
    expect(dayStreak(["2026-12-25", "2026-12-26"], "2026-12-27")).toBe(2);
    expect(dayStreak(["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-27"], "2026-12-27")).toBe(3);
    expect(dayStreak(["2026-12-24", "2026-12-26", null, undefined], "2026-12-27")).toBe(2);
    expect(dayStreak(["2026-12-31", "2027-01-01"], "2027-01-01")).toBe(2);
    expect(dayStreak(["2026-12-25"], "2026-12-27")).toBe(1);
    expect(dayStreak(["2026-12-24"], "2026-12-27")).toBe(0);
    // Rest days on the 20th and the 24th: too close.
    expect(dayStreak(["2026-12-19", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-25", "2026-12-26"], "2026-12-26")).toBe(5);
    expect(dayStreak([], "2026-12-27")).toBe(0);
  });
});
