import { WOD_LEVELS } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { dailyWod } from "./daily-wod";
import { compareWods, KNOWN_WODS, wodVersion } from "./wods";
import { isLight, levelOf, levelsOf, versionLine, wodAt } from "./wod-levels";

const known = (id: string) => KNOWN_WODS.find((w) => w.id === id)!;
const all = [...KNOWN_WODS, ...Array.from({ length: 1000 }, (_, i) => dailyWod(new Date(Date.UTC(2026, 11, 27 + i)).toISOString().slice(0, 10)))];

describe("WOD levels", () => {
  it("makes weights, moves and long workouts easier", () => {
    const fran = wodAt(known("fran"), "beginner");
    expect([fran.scheme, fran.rounds, fran.moves.map((m) => [m.name, m.kg])]).toEqual([[15, 12, 9], 3, [["Thrusters", 20], ["Inverted rows", null]]]);
    expect(wodAt(known("fran"), "intermediate", true).moves.map((m) => m.kg)).toEqual([20, null]);
    expect(wodAt(known("murph"), "beginner").moves.map((m) => m.amount)).toEqual([800, 50, 100, 150, 800]);
    expect(wodVersion(wodAt(known("fran"), "rx"))).toBe(wodVersion(known("fran")));
  });

  it("knows its level again, with either weight, and never repeats a move or keeps an Rx weight", () => {
    for (const w of all) for (const l of WOD_LEVELS) for (const light of [false, true]) {
      const at = wodAt(w, l, light);
      expect(levelOf(at)).toBe(l);
      const moves = at.moves.filter((m) => m.unit === "reps").map((m) => m.slug);
      expect(new Set(moves).size, `${w.name} ${l}`).toBe(moves.length);
      at.moves.forEach((m, i) => m.kg !== null && l !== "rx" && expect(m.kg).toBeLessThan(w.moves[i]!.kg!));
      if (at.moves.some((m) => m.kg !== null)) expect(isLight(at)).toBe(light);
      expect(at.scheme?.length ?? at.rounds).toBe(at.rounds);
    }
  });

  it("has no levels where nothing would change, and leaves out one that is the same as Rx", () => {
    expect(levelsOf(known("grace"))).toEqual(["beginner", "intermediate", "rx"]);
    const counts = all.map((w) => levelsOf(w).length);
    expect(counts).toContain(1);
    expect(levelsOf(known("cindy")).at(-1)).toBe("rx");
  });

  it("names and ranks them: Rx, Intermediate, Beginner, changed by hand", () => {
    const grace = known("grace");
    const at = (w: typeof grace, seconds: number) => ({ ...w, result: { seconds, rounds: 0, reps: 0, parts: null, splits: [] } });
    const own = { ...grace, moves: grace.moves.map((m) => ({ ...m, kg: 37 })) };
    const rows = [at(own, 60), at(wodAt(grace, "beginner"), 90), at(wodAt(grace, "rx"), 400), at(wodAt(grace, "intermediate"), 100), at(wodAt(grace, "rx", true), 300)].sort(compareWods);
    expect(rows.map(versionLine)).toEqual(["Rx, 42.5 kg", "Rx, 60 kg", "Intermediate, 42.5 kg", "Beginner, 30 kg", "37 kg"]);
  });
});
