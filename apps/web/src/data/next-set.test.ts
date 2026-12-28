import type { WorkoutSet } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { nextInLine } from "./next-set";

const row = (exerciseId: string, done: number, of: number, supersetGroup: number | null = null) => ({
  id: exerciseId, exerciseId, supersetGroup,
  sets: Array.from({ length: of }, (_, i) => ({ completedAt: i < done ? "x" : null }) as WorkoutSet),
});
const next = (rows: ReturnType<typeof row>[], after: string) => {
  const n = nextInLine(rows, after);
  return n && [n.row.exerciseId, n.index];
};

describe("nextInLine", () => {
  it("stays with the exercise until it is done, then takes the next one", () => {
    expect(next([row("a", 2, 3), row("b", 0, 3)], "a")).toEqual(["a", 2]);
    expect(next([row("a", 3, 3), row("b", 0, 3)], "a")).toEqual(["b", 0]);
  });
  it("goes back to what was skipped, and ends with nothing", () => {
    expect(next([row("a", 1, 3), row("b", 3, 3)], "b")).toEqual(["a", 1]);
    expect(next([row("a", 3, 3), row("b", 3, 3)], "b")).toBeNull();
  });
  it("starts the next round of a superset with its first exercise", () => {
    expect(next([row("a", 1, 3, 1), row("b", 1, 3, 1), row("c", 0, 3)], "b")).toEqual(["a", 1]);
    expect(next([row("a", 3, 3, 1), row("b", 3, 3, 1), row("c", 0, 3)], "b")).toEqual(["c", 0]);
  });
});
