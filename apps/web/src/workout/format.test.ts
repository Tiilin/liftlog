import { formatElapsed } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { formatDuration, formatWorkoutDuration, parseDecimal, parseDuration } from "./format";

describe("format", () => {
  it("parses Swedish decimal commas", () => {
    expect(parseDecimal("82,5")).toBe(82.5);
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("-3")).toBeNull();
  });
  it("parses and formats durations", () => {
    expect(parseDuration("1:30")).toBe(90);
    expect(parseDuration("45")).toBe(45);
    expect(formatDuration(90)).toBe("1:30");
    expect(formatDuration(45)).toBe("45");
  });
  it("formats elapsed time", () => {
    expect(formatElapsed(65_000)).toBe("1:05");
    expect(formatElapsed(3_725_000)).toBe("1:02:05");
  });
  it("formats workout length", () => {
    expect(formatWorkoutDuration(55 * 60000)).toBe("55 min");
    expect(formatWorkoutDuration(65 * 60000)).toBe("1 h 5 min");
  });
});
