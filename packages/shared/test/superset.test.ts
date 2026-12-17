import { describe, expect, it } from "vitest";
import { isLinkedToNext, normalizeSupersets, routineExerciseSchema, supersetPositions, toggleSupersetLink, workoutExerciseSchema } from "../src";

describe("normalizeSupersets", () => {
  it("keeps contiguous runs of two or more and renumbers", () => {
    expect(normalizeSupersets([null, 7, 7, null, 3, 3, 3])).toEqual([null, 1, 1, null, 2, 2, 2]);
  });
  it("drops single-member and broken groups", () => {
    expect(normalizeSupersets([1, null, 1, 2])).toEqual([null, null, null, null]);
    expect(normalizeSupersets([undefined, 4, 4])).toEqual([null, 1, 1]);
  });
});

describe("toggleSupersetLink", () => {
  it("links two exercises into a new superset", () => {
    expect(toggleSupersetLink([null, null, null], 0)).toEqual([1, 1, null]);
  });
  it("extends an existing superset", () => {
    expect(toggleSupersetLink([1, 1, null], 1)).toEqual([1, 1, 1]);
  });
  it("splits a superset when unlinking in the middle", () => {
    expect(toggleSupersetLink([1, 1, 1, 1], 1)).toEqual([1, 1, 2, 2]);
    expect(toggleSupersetLink([1, 1, 1], 0)).toEqual([null, 1, 1]);
  });
  it("ignores the last exercise", () => {
    expect(toggleSupersetLink([null, null], 1)).toEqual([null, null]);
  });
  it("reports links", () => {
    expect(isLinkedToNext([1, 1, null], 0)).toBe(true);
    expect(isLinkedToNext([1, 1, null], 1)).toBe(false);
  });
});

describe("supersetPositions", () => {
  it("labels supersets with letters and marks first/last", () => {
    const p = supersetPositions([null, 5, 5, 5, 9, 9]);
    expect(p.map((x) => x.letter)).toEqual([null, "A", "A", "A", "B", "B"]);
    expect(p.map((x) => x.last)).toEqual([false, false, false, true, false, true]);
    expect(p.map((x) => x.first)).toEqual([false, true, false, false, true, false]);
  });
});

describe("sync schemas", () => {
  const base = {
    id: "0b8f7e2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b",
    userId: "u",
    exerciseId: "1b8f7e2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b",
    position: 0,
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
    deletedAt: null,
  };
  it("accepts rows from clients without the new fields", () => {
    const re = routineExerciseSchema.parse({ ...base, routineId: base.id, restSeconds: null });
    expect(re.notes).toBeNull();
    expect(re.supersetGroup).toBeNull();
    const we = workoutExerciseSchema.parse({ ...base, workoutId: base.id, notes: null });
    expect(we.supersetGroup).toBeNull();
  });
});
