import "fake-indexeddb/auto";
import type { BodyWeight } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addBodyWeight,
  bodyWeightChange,
  bodyWeightPoints,
  deleteBodyWeight,
  listBodyWeights,
  localDay,
  measuredAtFor,
  parseBodyWeight,
  updateBodyWeight,
} from "./body-weight";
import { LiftlogDB } from "./db";

const U = "u1";
let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`bw-${crypto.randomUUID()}`);
  await db.open();
});

const entry = (measuredAt: Date, weightKg: number, extra: Partial<BodyWeight> = {}): BodyWeight => ({
  id: crypto.randomUUID(),
  userId: U,
  measuredAt: measuredAt.toISOString(),
  weightKg,
  notes: null,
  createdAt: measuredAt.toISOString(),
  updatedAt: measuredAt.toISOString(),
  deletedAt: null,
  ...extra,
});

describe("parseBodyWeight", () => {
  it("accepts a decimal comma or point and rounds to 0.1 kg", () => {
    expect(parseBodyWeight("82,5")).toBe(82.5);
    expect(parseBodyWeight(" 82.46 ")).toBe(82.5);
    expect(parseBodyWeight("80")).toBe(80);
  });
  it("rejects empty, non-numbers and implausible weights", () => {
    expect(parseBodyWeight("")).toBeNull();
    expect(parseBodyWeight("abc")).toBeNull();
    expect(parseBodyWeight("8")).toBeNull();
    expect(parseBodyWeight("824")).toBeNull();
  });
});

describe("measuredAtFor", () => {
  it("keeps the current time for today and uses local noon for an earlier day", () => {
    const now = new Date(2026, 11, 19, 8, 30);
    expect(measuredAtFor(localDay(now), now)).toBe(now.toISOString());
    expect(measuredAtFor("2026-12-15", now)).toBe(new Date(2026, 11, 15, 12).toISOString());
  });
});

describe("body weight log", () => {
  it("adds, edits and soft-deletes entries, newest first", async () => {
    const a = await addBodyWeight(db, U, { weightKg: 83, measuredAt: new Date(2026, 11, 1, 7).toISOString(), notes: null });
    const b = await addBodyWeight(db, U, { weightKg: 82, measuredAt: new Date(2026, 11, 8, 7).toISOString(), notes: "After holiday" });
    await addBodyWeight(db, "someone-else", { weightKg: 60, measuredAt: new Date(2026, 11, 9).toISOString(), notes: null });
    expect((await listBodyWeights(db, U)).map((r) => r.id)).toEqual([b.id, a.id]);

    await updateBodyWeight(db, a.id, { weightKg: 83.5, measuredAt: a.measuredAt, notes: "Fixed typo" }, new Date(2026, 11, 10));
    await deleteBodyWeight(db, b.id, new Date(2026, 11, 10));
    const rows = await listBodyWeights(db, U);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ weightKg: 83.5, notes: "Fixed typo" });
    // Soft delete: the row is kept for sync.
    expect((await db.bodyWeights.get(b.id))?.deletedAt).not.toBeNull();
  });
});

describe("bodyWeightPoints", () => {
  const now = new Date(2026, 11, 19, 20);
  const entries = [
    entry(new Date(2026, 11, 19, 7), 81),
    entry(new Date(2026, 11, 19, 21), 99), // later than now: ignored
    entry(new Date(2026, 11, 18, 7), 82),
    entry(new Date(2026, 11, 18, 22), 83), // same day: averaged
    entry(new Date(2026, 11, 12, 7), 84), // 8 days ago: outside the week
    entry(new Date(2026, 11, 13, 7), 70, { deletedAt: "2026-12-14T00:00:00.000Z" }),
    entry(new Date(2025, 11, 1, 7), 90), // over a year ago
  ];

  it("averages per local day within the last 7 days", () => {
    expect(bodyWeightPoints(entries, "week", now).map((p) => p.value)).toEqual([82.5, 81]);
  });

  it("includes older entries in the month view", () => {
    expect(bodyWeightPoints(entries, "month", now).map((p) => p.value)).toEqual([84, 82.5, 81]);
  });

  it("averages per week in the year view", () => {
    // Dec 12–13 is one week (Mon 7th), Dec 18–19 the next (Mon 14th).
    const points = bodyWeightPoints(entries, "year", now);
    expect(points.map((p) => p.value)).toEqual([84, 82]);
    expect(new Date(points[1]!.date).getDay()).toBe(1);
  });

  it("reports the change across the shown points", () => {
    expect(bodyWeightChange(bodyWeightPoints(entries, "month", now))).toBe(-3);
    expect(bodyWeightChange([{ date: "x", value: 80 }])).toBeNull();
  });
});
