import { describe, expect, it } from "vitest";
import { LONGEST_SEASON, nextPart, partOf, seasonMonths, SKI_SEASON } from "./season";

const year = (from: number, to: number) => Array.from({ length: 12 }, (_, m) => partOf({ from, to }, m));

describe("the training year", () => {
  it("goes season, recovery, base and pre-season around a winter", () => {
    expect(year(SKI_SEASON.from, SKI_SEASON.to)).toEqual(["season", "season", "season", "recovery", "base", "base", "base", "base", "pre", "pre", "pre", "season"]);
  });

  it("has every part for every season that can be picked", () => {
    for (let from = 0; from < 12; from++)
      for (let to = 0; to < 12; to++) {
        if (seasonMonths({ from, to }) > LONGEST_SEASON) continue;
        const parts = year(from, to);
        expect(parts.filter((p) => p === "season")).toHaveLength(seasonMonths({ from, to }));
        expect(parts.filter((p) => p === "recovery")).toHaveLength(1);
        expect(parts.filter((p) => p === "pre")).toHaveLength(3);
      }
  });

  it("says what comes next, across the new year too", () => {
    expect(nextPart(SKI_SEASON, 11)).toEqual({ part: "recovery", month: 3 });
    expect(nextPart(SKI_SEASON, 10)).toEqual({ part: "season", month: 11 });
  });
});
