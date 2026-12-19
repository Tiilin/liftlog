import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { calculatePlates, DEFAULT_BAR_KG, DEFAULT_PLATES_KG, getPlateSettings, PLATE_CHOICES_KG, plateLook, setBarKg, setPlatesKg } from "./plates";

const calc = (kg: number, bar = DEFAULT_BAR_KG, plates = DEFAULT_PLATES_KG) => calculatePlates(kg, bar, plates);

describe("calculatePlates", () => {
  it("loads plates per side, heaviest first", () => {
    expect(calc(100)).toEqual({ perSide: [25, 15], totalKg: 100, exact: true });
    expect(calc(142.5)).toEqual({ perSide: [25, 25, 10, 1.25], totalKg: 142.5, exact: true });
  });

  it("uses the fewest plates, even where taking the heaviest first would not", () => {
    // 20 per side: one 20, not 15 + 5.
    expect(calc(60)?.perSide).toEqual([20]);
    // Only 15s and 10s: 20 per side is 10 + 10 (heaviest-first would get stuck after a 15).
    expect(calculatePlates(60, 20, [15, 10])).toEqual({ perSide: [10, 10], totalKg: 60, exact: true });
  });

  it("falls back to the closest lower loadable weight", () => {
    expect(calc(101)).toEqual({ perSide: [25, 15], totalKg: 100, exact: false });
    expect(calc(23)).toEqual({ perSide: [1.25], totalKg: 22.5, exact: false });
    expect(calculatePlates(70, 20, [20])).toEqual({ perSide: [20], totalKg: 60, exact: false });
  });

  it("handles the empty bar and weights below it", () => {
    expect(calc(20)).toEqual({ perSide: [], totalKg: 20, exact: true });
    expect(calc(21)).toEqual({ perSide: [], totalKg: 20, exact: false });
    expect(calc(15)).toBeNull();
    expect(calculatePlates(15, 15, DEFAULT_PLATES_KG)?.exact).toBe(true);
  });

  it("works without plates", () => {
    expect(calculatePlates(60, 20, [])).toEqual({ perSide: [], totalKg: 20, exact: false });
  });
});

describe("plate settings", () => {
  let db: LiftlogDB;
  beforeEach(async () => {
    db = new LiftlogDB(`test-${crypto.randomUUID()}`);
    await db.open();
  });

  it("defaults to a 20 kg bar and standard plates, and stores changes locally", async () => {
    expect(await getPlateSettings(db)).toEqual({ barKg: 20, platesKg: DEFAULT_PLATES_KG });
    await setBarKg(db, 15);
    await setPlatesKg(db, [1.25, 20, 5]);
    expect(await getPlateSettings(db)).toEqual({ barKg: 15, platesKg: [20, 5, 1.25] });
    await setPlatesKg(db, []);
    expect((await getPlateSettings(db)).platesKg).toEqual([]);
  });
});

describe("plateLook", () => {
  it("has a look for every plate size offered, heavier plates no thinner or smaller", () => {
    const looks = PLATE_CHOICES_KG.map(plateLook);
    for (let i = 1; i < looks.length; i++) {
      expect(looks[i]!.thickness).toBeLessThan(looks[i - 1]!.thickness);
      expect(looks[i]!.height).toBeLessThanOrEqual(looks[i - 1]!.height);
    }
    expect(plateLook(25).color).not.toBe(plateLook(20).color);
  });

  it("falls back for an unknown size", () => {
    expect(plateLook(7).thickness).toBeGreaterThan(0);
  });
});
